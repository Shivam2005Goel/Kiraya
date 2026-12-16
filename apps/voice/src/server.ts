import { normalizePhone, parseLinkWebhook, type WebhookEvent } from "@kiraya/shared";
import { verifyRazorpaySignature } from "./payments.ts";
import Fastify, { type FastifyInstance, type FastifyServerOptions } from "fastify";
import formbody from "@fastify/formbody";
import websocket from "@fastify/websocket";
import type { ReplyFn, ToolKit } from "./agent.ts";
import { buildGreeting, buildIntro, buildSystemPrompt, openingLang, type CallContext } from "./call-context.ts";
import type { UnsignedCallVerifier } from "./call-verify.ts";
import { runServiceChecks, type ServiceCheck } from "./health.ts";
import { RelaySession, type CallStore, type RelaySessionDeps } from "./relay-session.ts";
import { WELCOME_GREETING_EN, type ReplyLang } from "./relay-config.ts";
import { buildRelayTwiml, dialLandlordTwiml, HANGUP_TWIML, isValidTwilioRequest, publicUrl, sayTwiml } from "./twilio.ts";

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
  /** Voicemail, transfer and incoming calls (phase 14). Those routes are left out if omitted. */
  handling?: CallHandling;
}

/** specs/14-call-handling.md */
export interface CallHandling {
  /** Kiraya's Twilio number (caller ID for transfers). */
  twilioNumber: string;
  /** Transfers are off without it. */
  landlordPhone?: string;
  /** Marks the call Voicemail; false if it isn't one of ours or already ended. */
  markVoicemail(callSid: string): Promise<boolean>;
  hangup(callSid: string): Promise<void>;
  /** Active, non-demo tenant with this number. */
  findTenant(phone: string): Promise<{ id: string } | null>;
  /** Creates the interaction for an incoming call; null if it couldn't. */
  createInbound(tenantId: string, callSid: string): Promise<string | null>;
  interactionLanguage(interactionId: string): Promise<string | null>;
  transferMissed(interactionId: string): Promise<void>;
  /** Runs when a call is connected (starts recording incoming calls). */
  onConnected?(interactionId: string, callSid: string): Promise<void>;
  /** Stops a recording and deletes it after the call, when the tenant objects (specs/17-call-guardrails.md). */
  recording?: RelaySessionDeps["recording"];
  /** Unsigned incoming-call webhooks (trial accounts) are accepted only if Twilio's API confirms the call. */
  verifyUnsignedInbound?(params: Record<string, string>): Promise<boolean>;
}

const MACHINE = /^(machine_|fax)/;
const UNKNOWN_CALLER = [
  { lang: "en-IN" as const, text: "Hello. This number only sends rent reminders on behalf of your landlord. Please contact your landlord directly. Thank you." },
  { lang: "hi-IN" as const, text: "नमस्ते। यह number सिर्फ आपके मकान मालिक की तरफ से rent reminders के लिए है। कृपया अपने मकान मालिक से सीधे बात करें। धन्यवाद।" },
];
const TRANSFER_MISSED = {
  "en-IN": "Sorry, the landlord couldn't pick up right now. They'll call you back. Thank you.",
  "hi-IN": "माफ़ कीजिए, मकान मालिक अभी phone नहीं उठा पाए। वो आपको वापस call करेंगे। धन्यवाद।",
};

export interface ServerOptions {
  logger?: FastifyServerOptions["logger"];
  /** Service checks for /health/services. Omit to disable the route (production). */
  serviceChecks?: Record<string, ServiceCheck>;
  /** Twilio call routes (/relay, /twilio/call-status). Omit to leave them out. */
  calls?: CallRoutesOptions;
  /** WhatsApp webhooks (/twilio/whatsapp, /twilio/message-status). Omit to leave them out. */
  whatsapp?: WhatsAppRouteOptions;
  /** Razorpay webhook (/razorpay/webhook). Omit to leave it out. */
  razorpay?: RazorpayRouteOptions;
}

export interface RazorpayRouteOptions {
  webhookSecret: string;
  apply(event: WebhookEvent): Promise<void>;
}

export interface WhatsAppRouteOptions {
  authToken: string;
  publicVoiceUrl: string;
  handle(params: Record<string, string>): Promise<void>;
  applyStatus(params: Record<string, string>): Promise<void>;
}

export async function buildServer({ logger = false, serviceChecks, calls, whatsapp, razorpay }: ServerOptions = {}) {
  const app = Fastify({ logger });

  // specs/15-hardening-deployment.md: log the error, never send its details (table names, codes) to the caller.
  app.setErrorHandler((error: { statusCode?: number; message?: string }, request, reply) => {
    const status = error.statusCode && error.statusCode >= 400 && error.statusCode < 500 ? error.statusCode : 500;
    if (status === 500) request.log.error(`unhandled error on ${request.method} ${request.url.split("?")[0]}: ${error.message ?? "unknown"}`);
    return reply.code(status).send({ error: status === 500 ? "Internal error" : "Bad request" });
  });

  await app.register(formbody); // Twilio webhooks post form-encoded bodies
  await app.register(websocket); // Conversation Relay

  app.get("/health", async () => ({ ok: true }));

  if (serviceChecks) {
    app.get("/health/services", async () => runServiceChecks(serviceChecks));
  }

  if (calls) registerCallRoutes(app, calls);
  if (whatsapp) registerWhatsAppRoutes(app, whatsapp);
  if (razorpay) await app.register(async (scope) => registerRazorpayRoute(scope, razorpay));

  return app;
}

// specs/11-payments.md
function registerRazorpayRoute(scope: FastifyInstance, opts: RazorpayRouteOptions) {
  // The signature covers the exact bytes Razorpay sent, so this route reads JSON as text.
  scope.addContentTypeParser("application/json", { parseAs: "string" }, (_req, body, done) => done(null, body));
  scope.post("/razorpay/webhook", async (request, reply) => {
    const raw = typeof request.body === "string" ? request.body : "";
    const signature = request.headers["x-razorpay-signature"];
    if (!verifyRazorpaySignature(opts.webhookSecret, raw, typeof signature === "string" ? signature : undefined)) return reply.code(400).send();
    let event: WebhookEvent | null;
    try {
      event = parseLinkWebhook(JSON.parse(raw));
    } catch {
      return reply.code(400).send();
    }
    if (event) {
      try {
        await opts.apply(event);
      } catch {
        request.log.error("razorpay: applying event failed");
        return reply.code(500).send(); // Razorpay retries
      }
    }
    return reply.code(200).send({ ok: true });
  });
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

// specs/14-call-handling.md
function registerCallHandling(
  app: FastifyInstance,
  opts: CallRoutesOptions,
  h: CallHandling,
  helpers: {
    authorized: (request: { headers: Record<string, unknown>; url: string; body?: Record<string, string>; query: { interactionId?: string }; log: { warn(m: string): void } }, connected?: boolean) => Promise<boolean>;
    withId: (path: string, interactionId: string) => string;
    relayTwiml: (interactionId: string, log: { warn(m: string): void }) => Promise<string>;
  },
) {
  const signed = (path: string, params: Record<string, string>, signature: unknown) =>
    isValidTwilioRequest(opts.authToken, typeof signature === "string" ? signature : undefined, publicUrl(opts.publicVoiceUrl, path), params);

  // Async answering-machine result: hang up on voicemail without leaving a message.
  app.post<{ Body: Record<string, string> }>("/twilio/amd", async (request, reply) => {
    const params = request.body ?? {};
    if (!signed("/twilio/amd", params, request.headers["x-twilio-signature"])) return reply.code(403).send();
    if (params.CallSid && MACHINE.test(params.AnsweredBy ?? "") && (await h.markVoicemail(params.CallSid))) {
      request.log.info(`amd: call ${params.CallSid} reached ${params.AnsweredBy}; hanging up`);
      await h.hangup(params.CallSid).catch(() => request.log.warn(`amd: couldn't hang up call ${params.CallSid}`));
    }
    return reply.code(204).send();
  });

  // The relay session ended: put the call through to the landlord if the agent asked to, otherwise hang up.
  app.post<{ Body: Record<string, string>; Querystring: { interactionId?: string } }>("/twilio/relay-end", async (request, reply) => {
    if (!(await helpers.authorized(request, true))) return reply.code(403).send();
    reply.type("text/xml");
    const id = request.query.interactionId;
    let reason: unknown;
    try {
      reason = (JSON.parse(request.body?.HandoffData ?? "{}") as { reason?: unknown }).reason;
    } catch {
      reason = undefined;
    }
    if (reason !== "transfer" || !h.landlordPhone || !id || !UUID.test(id)) return HANGUP_TWIML;
    request.log.info(`relay-end: putting interaction ${id} through to the landlord`);
    return dialLandlordTwiml({ landlordPhone: h.landlordPhone, callerId: h.twilioNumber, actionUrl: helpers.withId("/twilio/dial-end", id) });
  });

  // The transfer finished. If the landlord didn't answer, say so and tell the landlord to call back.
  app.post<{ Body: Record<string, string>; Querystring: { interactionId?: string } }>("/twilio/dial-end", async (request, reply) => {
    if (!(await helpers.authorized(request, true))) return reply.code(403).send();
    reply.type("text/xml");
    const id = request.query.interactionId;
    if (request.body?.DialCallStatus === "completed" || !id || !UUID.test(id)) return HANGUP_TWIML;
    await h.transferMissed(id);
    const lang: ReplyLang = (await h.interactionLanguage(id)) === "en" ? "en-IN" : "hi-IN";
    return sayTwiml([{ lang, text: TRANSFER_MISSED[lang] }]);
  });

  // A call to Kiraya's number: a known tenant gets the agent, anyone else a short message.
  app.post<{ Body: Record<string, string> }>("/twilio/incoming", async (request, reply) => {
    const params = request.body ?? {};
    const signature = request.headers["x-twilio-signature"];
    const ok =
      typeof signature === "string" ? signed("/twilio/incoming", params, signature) : Boolean(h.verifyUnsignedInbound && (await h.verifyUnsignedInbound(params)));
    if (!ok) return reply.code(403).send();
    reply.type("text/xml");
    const phone = normalizePhone(params.From ?? "");
    const tenant = phone ? await h.findTenant(phone) : null;
    if (!tenant || !params.CallSid) return sayTwiml(UNKNOWN_CALLER);
    const id = await h.createInbound(tenant.id, params.CallSid);
    if (!id) return HANGUP_TWIML;
    request.log.info(`incoming: tenant call ${params.CallSid} (interaction ${id})`);
    return helpers.relayTwiml(id, request.log);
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

  type CallRequest = { headers: Record<string, unknown>; url: string; body?: Record<string, string>; query: { interactionId?: string }; log: { warn(m: string): void } };
  /** Signed: the signature covers the full URL, query string included. Unsigned (Twilio trial accounts): only for a live call we placed, confirmed with Twilio's API. */
  const authorized = async (request: CallRequest, connected = false): Promise<boolean> => {
    const signature = request.headers["x-twilio-signature"];
    const body = request.body ?? {};
    if (typeof signature === "string") return isValidTwilioRequest(opts.authToken, signature, publicUrl(opts.publicVoiceUrl, request.url), body);
    const interactionId = request.query.interactionId;
    const ok =
      opts.verifyUnsignedCall !== undefined &&
      typeof interactionId === "string" &&
      typeof body.CallSid === "string" &&
      (await opts.verifyUnsignedCall(interactionId, body.CallSid, typeof body.AccountSid === "string" ? body.AccountSid : "", connected));
    if (!ok) request.log.warn(`${request.url.split("?")[0]}: rejected unsigned request that doesn't match a live call`);
    return ok;
  };
  const withId = (path: string, interactionId: string) => {
    const url = new URL(publicUrl(opts.publicVoiceUrl, path));
    url.searchParams.set("interactionId", interactionId);
    return url.toString();
  };
  const relayTwiml = async (interactionId: string, log: { warn(m: string): void }) => {
    let greeting = WELCOME_GREETING_EN;
    let ttsLanguage: ReplyLang = "en-IN";
    try {
      const ctx = await opts.callContext?.(interactionId);
      if (ctx) {
        greeting = buildGreeting(ctx);
        ttsLanguage = openingLang(ctx);
      }
    } catch {
      log.warn(`twiml: couldn't load tenant context for interaction ${interactionId}; using the basic greeting`);
    }
    const actionUrl = opts.handling ? withId("/twilio/relay-end", interactionId) : undefined;
    return buildRelayTwiml({ wsUrl: relayUrls[0]!, interactionId, greeting, ttsLanguage, actionUrl });
  };

  // Twilio fetches this when the tenant answers; it connects the call to the relay WebSocket.
  app.post<{ Body: Record<string, string>; Querystring: { interactionId?: string } }>("/twilio/twiml", async (request, reply) => {
    if (!(await authorized(request))) return reply.code(403).send();
    const interactionId = request.query.interactionId;
    reply.type("text/xml");
    if (!interactionId || !UUID.test(interactionId)) return HANGUP_TWIML;
    return relayTwiml(interactionId, request.log);
  });

  if (opts.handling) registerCallHandling(app, opts, opts.handling, { authorized, withId, relayTwiml });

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
            ? { system: buildSystemPrompt(ctx), lang: openingLang(ctx), language: ctx.language, greeting: buildGreeting(ctx), intro: (lang: ReplyLang, recorded: boolean) => buildIntro(ctx, lang, recorded), tools: opts.callTools?.(id, ctx) }
            : null;
        },
        // Unsigned connection: setup must match a live call we placed (checked with Twilio's API).
        verifyUnsigned: typeof request.headers["x-twilio-signature"] === "string" ? undefined : opts.verifyUnsignedCall,
        onConnected: opts.handling?.onConnected,
        recording: opts.handling?.recording,
      });
      socket.on("message", (data: Buffer) => void session.receive(data.toString()));
      socket.on("close", () => void session.closeSession());
    },
  );
}
