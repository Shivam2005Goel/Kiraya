import { EnvError, parseEnv, sendWhatsApp, voiceEnvSchema } from "@kiraya/shared";
import { createReplyFn } from "./agent.ts";
import { loadCallContext, loadTenantContext } from "./call-context.ts";
import { createCallStore } from "./call-store.ts";
import { createUnsignedCallVerifier } from "./call-verify.ts";
import { createServiceClient } from "./db.ts";
import { buildServiceChecks } from "./health.ts";
import { buildServer } from "./server.ts";
import { summarizeCall } from "./summary.ts";
import { createToolKit } from "./tools.ts";
import { createTwilioClient, publicUrl } from "./twilio.ts";
import { createWhatsAppHandler } from "./whatsapp.ts";
import { createWhatsAppStore } from "./whatsapp-store.ts";

let env;
try {
  env = parseEnv(voiceEnvSchema);
} catch (err) {
  if (err instanceof EnvError) {
    console.error(`[voice] ${err.message}`);
    process.exit(1);
  }
  throw err;
}

const db = createServiceClient(env);
const store = createCallStore(db);
const reply = createReplyFn({ apiKey: env.GEMINI_API_KEY, model: env.GEMINI_MODEL, log: (msg) => console.warn(`[voice] ${msg}`) });
const whatsapp = createWhatsAppHandler({
  store: createWhatsAppStore(db),
  loadContext: (tenantId) => loadTenantContext(db, tenantId),
  reply,
  tools: (scope) => createToolKit(db, scope, undefined, "whatsapp"),
  send: (to, body) =>
    sendWhatsApp(
      { accountSid: env.TWILIO_ACCOUNT_SID, authToken: env.TWILIO_AUTH_TOKEN, from: env.TWILIO_WHATSAPP_FROM },
      { to, body, statusCallback: publicUrl(env.PUBLIC_VOICE_URL, "/twilio/message-status") },
    ),
  log: (msg) => console.info(`[voice] ${msg}`),
});

const app = await buildServer({
  logger: { level: env.NODE_ENV === "production" ? "info" : "debug" },
  serviceChecks: env.NODE_ENV === "production" ? undefined : buildServiceChecks(env),
  calls: {
    authToken: env.TWILIO_AUTH_TOKEN,
    publicVoiceUrl: env.PUBLIC_VOICE_URL,
    reply,
    store,
    callContext: (interactionId) => loadCallContext(db, interactionId),
    summarize: async (interactionId, transcript) => {
      const summary = await summarizeCall({ apiKey: env.GEMINI_API_KEY, model: env.GEMINI_MODEL }, transcript);
      if (summary) await store.saveSummary(interactionId, summary);
    },
    callTools: (interactionId, ctx) => createToolKit(db, { tenantId: ctx.tenantId, cycleId: ctx.current?.cycleId ?? null, interactionId }),
    verifyUnsignedCall: createUnsignedCallVerifier({ db, twilio: createTwilioClient(env), accountSid: env.TWILIO_ACCOUNT_SID }),
  },
  whatsapp: { authToken: env.TWILIO_AUTH_TOKEN, publicVoiceUrl: env.PUBLIC_VOICE_URL, ...whatsapp },
});

try {
  await app.listen({ port: env.PORT, host: env.HOST });
} catch (err) {
  app.log.error(err);
  process.exit(1);
}

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    void app.close().then(() => process.exit(0));
  });
}
