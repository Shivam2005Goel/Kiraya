import Fastify, { type FastifyInstance, type FastifyServerOptions } from "fastify";
import formbody from "@fastify/formbody";
import websocket from "@fastify/websocket";
import type { ReplyFn, ToolKit } from "./agent.ts";
import { buildGreeting, buildSystemPrompt, openingLang, type CallContext } from "./call-context.ts";
import type { UnsignedCallVerifier } from "./call-verify.ts";
import { runServiceChecks, type ServiceCheck } from "./health.ts";
import { RelaySession, type CallStore, type RelaySessionDeps } from "./relay-session.ts";
import { WELCOME_GREETING_EN, type ReplyLang } from "./relay-config.ts";
import { buildRelayTwiml, HANGUP_TWIML, isValidTwilioRequest, publicUrl } from "./twilio.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface CallRoutesOptions {
  authToken: string;
  /** Public base URL Twilio uses (PUBLIC_VOICE_URL); signatures are checked against it. */
  publicVoiceUrl: string;
  reply: ReplyFn;
  store: CallStore & { applyTwilioStatus(callSid: string, twilioStatus: string): Promise<void> };
  /**
   * Checks an unsigned TwiML or relay request against our call records and Twilio's API.
   * Twilio trial accounts send these unsigned. Omit to require signatures everywhere.
   */
  verifyUnsignedCall?: UnsignedCallVerifier;
  maxCallMs?: number;
  /** Tenant facts for the greeting and the prompt (specs/06-tenant-context.md). Phase 5 wording if omitted. */
  callContext?: (interactionId: string) => Promise<CallContext | null>;
  /** Writes a call's summary after it ends (phase 9). */
  summarize?: RelaySessionDeps["summarize"];
  /** The agent's tools for this call (phase 7). No tools if omitted. */
  callTools?: (interactionId: string, ctx: CallContext) => ToolKit;
}

export interface ServerOptions {
  logger?: FastifyServerOptions["logger"];
  /** Service checks for /health/services. Omit to disable the route (production). */
  serviceChecks?: Record<string, ServiceCheck>;
  /** Twilio call routes (/relay, /twilio/call-status). Omit to leave them out. */
  calls?: CallRoutesOptions;
  /** WhatsApp webhooks (/twilio/whatsapp, /twilio/message-status). Omit to leave them out. */
  whatsapp?: WhatsAppRouteOptions;
}

export interface WhatsAppRouteOptions {
  authToken: string;
  publicVoiceUrl: string;
  handle(params: Record<string, string>): Promise<void>;
  applyStatus(params: Record<string, string>): Promise<void>;
}

export async function buildServer({ logger = false, serviceChecks, calls, whatsapp }: ServerOptions = {}) {
  const app = Fastify({ logger });

  await app.register(formbody); // Twilio webhooks post form-encoded bodies
  await app.register(websocket); // Conversation Relay

  app.get("/health", async () => ({ ok: true }));

  if (serviceChecks) {
    app.get("/health/services", async () => runServiceChecks(serviceChecks));
  }

  if (calls) registerCallRoutes(app, calls);
  if (whatsapp) registerWhatsAppRoutes(app, whatsapp);

  return app;
}

// specs/10-whatsapp.md
function registerWhatsAppRoutes(app: FastifyInstance, opts: WhatsAppRouteOptions) {
  const signed = (path: string, params: Record<string, string>, signature: unknown) =>
    isValidTwilioRequest(opts.authToken, typeof signature === "string" ? signature : undefined, publicUrl(opts.publicVoiceUrl, path), params);

  app.post<{ Body: Record<string, string> }>("/twilio/whatsapp", async (request, reply) => {
    const params = request.body ?? {};
    if (!signed("/twilio/whatsapp", params, request.headers["x-twilio-signature"])) return reply.code(403).send();
    // Answer Twilio at once; the AI replies through the REST API when it's ready.
    void opts.handle(params).catch(() => request.log.warn("whatsapp: handler failed"));
    return reply.type("text/xml").send("<Response/>");
  });

  app.post<{ Body: Record<string, string> }>("/twilio/message-status", async (request, reply) => {
    const params = request.body ?? {};
    if (!signed("/twilio/message-status", params, request.headers["x-twilio-signature"])) return reply.code(403).send();
    await opts.applyStatus(params);
    return reply.code(204).send();
  });
}

// specs/05-voice-call.md
function registerCallRoutes(app: FastifyInstance, opts: CallRoutesOptions) {
  const statusUrl = publicUrl(opts.publicVoiceUrl, "/twilio/call-status");
  const relayUrls = [publicUrl(opts.publicVoiceUrl, "/relay", "wss"), publicUrl(opts.publicVoiceUrl, "/relay")];

  app.post<{ Body: Record<string, string> }>("/twilio/call-status", async (request, reply) => {
    const signature = request.headers["x-twilio-signature"];
    const params = request.body ?? {};
    if (!isValidTwilioRequest(opts.authToken, typeof signature === "string" ? signature : undefined, statusUrl, params)) {
      return reply.code(403).send();
    }
    if (typeof params.CallSid === "string" && typeof params.CallStatus === "string") {
      await opts.store.applyTwilioStatus(params.CallSid, params.CallStatus);
    }
    return reply.code(204).send();
  });

  // Twilio fetches this when the tenant answers; it connects the call to the relay WebSocket.
  app.post<{ Body: Record<string, string>; Querystring: { interactionId?: string } }>("/twilio/twiml", async (request, reply) => {
    const signature = request.headers["x-twilio-signature"];
    const interactionId = request.query.interactionId;
    const body = request.body ?? {};
    if (typeof signature === "string") {
      // Signed: the signature covers the full URL, query string included.
      if (!isValidTwilioRequest(opts.authToken, signature, publicUrl(opts.publicVoiceUrl, request.url), body)) return reply.code(403).send();
    } else {
      // Unsigned (Twilio trial accounts): only for a live call we placed, confirmed with Twilio's API.
      const verified =
        opts.verifyUnsignedCall !== undefined &&
        typeof interactionId === "string" &&
        typeof body.CallSid === "string" &&
        (await opts.verifyUnsignedCall(interactionId, body.CallSid, typeof body.AccountSid === "string" ? body.AccountSid : ""));
      if (!verified) {
        request.log.warn("twiml: rejected unsigned request that doesn't match a live call");
        return reply.code(403).send();
      }
      request.log.info(`twiml: unsigned request verified with Twilio for call ${body.CallSid}`);
    }
    reply.type("text/xml");
    if (!interactionId || !UUID.test(interactionId)) return HANGUP_TWIML;
    let greeting = WELCOME_GREETING_EN;
    let ttsLanguage: ReplyLang = "en-IN";
    try {
      const ctx = await opts.callContext?.(interactionId);
      if (ctx) {
        greeting = buildGreeting(ctx);
        ttsLanguage = openingLang(ctx);
      }
    } catch {
      request.log.warn(`twiml: couldn't load tenant context for interaction ${interactionId}; using the basic greeting`);
    }
    return buildRelayTwiml({ wsUrl: relayUrls[0]!, interactionId, greeting, ttsLanguage });
  });

  app.get(
    "/relay",
    {
      websocket: true,
      // A signature, if present, must be valid. Unsigned upgrades (trial accounts) are allowed only when
      // unsigned verification is configured; the session then checks the call with Twilio at setup.
      preValidation: async (request, reply) => {
        const signature = request.headers["x-twilio-signature"];
        if (typeof signature === "string") {
          if (!relayUrls.some((url) => isValidTwilioRequest(opts.authToken, signature, url))) {
            request.log.warn("relay: rejected WebSocket with an invalid Twilio signature");
            return reply.code(403).send();
          }
          return;
        }
        if (!opts.verifyUnsignedCall) {
          request.log.warn("relay: rejected WebSocket without a Twilio signature");
          return reply.code(403).send();
        }
      },
    },
    (socket, request) => {
      const session = new RelaySession({
        reply: opts.reply,
        store: opts.store,
        send: (msg) => {
          if (socket.readyState === socket.OPEN) socket.send(JSON.stringify(msg));
        },
        close: () => socket.close(1008, "unknown call"),
        log: (msg) => request.log.info(msg),
        maxCallMs: opts.maxCallMs,
        summarize: opts.summarize,
        callPrompt: async (id) => {
          const ctx = await opts.callContext?.(id);
          return ctx
            ? { system: buildSystemPrompt(ctx), lang: openingLang(ctx), language: ctx.language, greeting: buildGreeting(ctx), tools: opts.callTools?.(id, ctx) }
            : null;
        },
        // Unsigned connection: setup must match a live call we placed (checked with Twilio's API).
        verifyUnsigned: typeof request.headers["x-twilio-signature"] === "string" ? undefined : opts.verifyUnsignedCall,
      });
      socket.on("message", (data: Buffer) => void session.receive(data.toString()));
      socket.on("close", () => void session.closeSession());
    },
  );
}
