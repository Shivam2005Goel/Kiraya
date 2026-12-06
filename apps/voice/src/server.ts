import Fastify, { type FastifyInstance, type FastifyServerOptions } from "fastify";
import formbody from "@fastify/formbody";
import websocket from "@fastify/websocket";
import type { ReplyFn } from "./agent.ts";
import { runServiceChecks, type ServiceCheck } from "./health.ts";
import { RelaySession, type CallStore } from "./relay-session.ts";
import { isValidTwilioRequest, publicUrl } from "./twilio.ts";

export interface CallRoutesOptions {
  authToken: string;
  /** Public base URL Twilio uses (PUBLIC_VOICE_URL); signatures are checked against it. */
  publicVoiceUrl: string;
  reply: ReplyFn;
  store: CallStore & { applyTwilioStatus(callSid: string, twilioStatus: string): Promise<void> };
  maxCallMs?: number;
}

export interface ServerOptions {
  logger?: FastifyServerOptions["logger"];
  /** Service checks for /health/services. Omit to disable the route (production). */
  serviceChecks?: Record<string, ServiceCheck>;
  /** Twilio call routes (/relay, /twilio/call-status). Omit to leave them out. */
  calls?: CallRoutesOptions;
}

export async function buildServer({ logger = false, serviceChecks, calls }: ServerOptions = {}) {
  const app = Fastify({ logger });

  await app.register(formbody); // Twilio webhooks post form-encoded bodies
  await app.register(websocket); // Conversation Relay

  app.get("/health", async () => ({ ok: true }));

  if (serviceChecks) {
    app.get("/health/services", async () => runServiceChecks(serviceChecks));
  }

  if (calls) registerCallRoutes(app, calls);

  return app;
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

  app.get(
    "/relay",
    {
      websocket: true,
      // Reject the upgrade unless Twilio signed it.
      preValidation: async (request, reply) => {
        const signature = request.headers["x-twilio-signature"];
        const sig = typeof signature === "string" ? signature : undefined;
        if (!relayUrls.some((url) => isValidTwilioRequest(opts.authToken, sig, url))) {
          request.log.warn("relay: rejected WebSocket without a valid Twilio signature");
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
      });
      socket.on("message", (data: Buffer) => void session.receive(data.toString()));
      socket.on("close", () => void session.closeSession());
    },
  );
}
