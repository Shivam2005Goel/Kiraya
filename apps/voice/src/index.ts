import { ensurePaymentLink, EnvError, istToday, parseEnv, sendSms, voiceEnvSchema } from "@kiraya/shared";
import { createReplyFn, SECOND_MODEL } from "./agent.ts";
import { loadCallContext, loadTenantContext, promisesUsedUp } from "./call-context.ts";
import { createCallStore } from "./call-store.ts";
import { createUnsignedCallVerifier } from "./call-verify.ts";
import { createServiceClient } from "./db.ts";
import { buildServiceChecks } from "./health.ts";
import { buildServer } from "./server.ts";
import { summarizeCall } from "./summary.ts";
import { deleteRecordings, stopRecording } from "./recording.ts";
import { createToolKit } from "./tools.ts";
import { createTwilioClient, publicUrl } from "./twilio.ts";
import { createWhatsAppHandler } from "./whatsapp.ts";
import { createWhatsAppStore } from "./whatsapp-store.ts";
import { applyLinkEvent, createLinkSender, createPaymentStore, linkStoreFor } from "./payments.ts";
import { startCall } from "./calls.ts";
import { cleanupRecordings, createSchedulerStore, inCallingHours, runScheduler } from "./scheduler.ts";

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

// specs/15-hardening-deployment.md: a stray rejection is logged instead of crashing every live call.
process.on("unhandledRejection", (reason) => console.error(`[voice] unhandled rejection: ${reason instanceof Error ? reason.message : "unknown"}`));

const db = createServiceClient(env);
const twilioClient = createTwilioClient(env);
const store = createCallStore(db);
const reply = createReplyFn({ apiKey: env.GEMINI_API_KEY, model: env.GEMINI_MODEL, secondModel: SECOND_MODEL, log: (msg) => console.warn(`[voice] ${msg}`) });
const whatsappStore = createWhatsAppStore(db);
const sendText = (to: string, body: string) =>
  sendSms(
    { accountSid: env.TWILIO_ACCOUNT_SID, authToken: env.TWILIO_AUTH_TOKEN, from: env.TWILIO_PHONE_NUMBER },
    { to, body, statusCallback: publicUrl(env.PUBLIC_VOICE_URL, "/twilio/message-status") },
  );
// Payments (specs/11-payments.md) stay off until the Razorpay keys are set.
const razorpay = env.RAZORPAY_KEY_ID && env.RAZORPAY_KEY_SECRET ? { keyId: env.RAZORPAY_KEY_ID, keySecret: env.RAZORPAY_KEY_SECRET } : null;
if (!razorpay || !env.RAZORPAY_WEBHOOK_SECRET) console.warn("[voice] Razorpay keys not set: payment links and the payment webhook are off");
const sendLink = createLinkSender({ db, razorpay, send: sendText, saveOutbound: whatsappStore.saveOutbound });
const linkFor = (tenantId: string) => (razorpay ? () => sendLink(tenantId) : undefined);
// Messages go out by SMS (specs/16-sms.md). The WhatsApp reply agent stays for a later return to WhatsApp; nothing reaches it
// unless Twilio's WhatsApp webhook is set. Its applyStatus also records SMS delivery.
const whatsapp = createWhatsAppHandler({
  store: whatsappStore,
  loadContext: (tenantId) => loadTenantContext(db, tenantId),
  reply,
  tools: (scope) => createToolKit(db, scope, undefined, "whatsapp", linkFor(scope.tenantId)),
  send: sendText,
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
    callTools: (interactionId, ctx) =>
      createToolKit(db, { tenantId: ctx.tenantId, cycleId: ctx.current?.cycleId ?? null, interactionId, noMorePromises: promisesUsedUp(ctx) }, undefined, "call", linkFor(ctx.tenantId), Boolean(env.LANDLORD_PHONE)),
    verifyUnsignedCall: createUnsignedCallVerifier({ db, twilio: twilioClient, accountSid: env.TWILIO_ACCOUNT_SID }),
    // specs/14-call-handling.md
    handling: {
      twilioNumber: env.TWILIO_PHONE_NUMBER,
      landlordPhone: env.LANDLORD_PHONE,
      markVoicemail: store.markVoicemail,
      hangup: async (callSid) => void (await twilioClient.calls(callSid).update({ status: "completed" })),
      findTenant: store.findTenant,
      createInbound: store.createInbound,
      interactionLanguage: store.interactionLanguage,
      transferMissed: store.transferMissed,
      onConnected: async (interactionId, callSid) => {
        // Outbound calls record from the start (record: true); incoming ones start recording here.
        const { data } = await db.from("interactions").select("direction").eq("id", interactionId).maybeSingle();
        if (data?.direction === "inbound") await twilioClient.calls(callSid).recordings.create();
      },
      recording: {
        stop: (callSid) => stopRecording(twilioClient, callSid),
        remove: async (interactionId, callSid) => {
          if (await deleteRecordings(twilioClient, callSid)) return console.info(`[voice] recording deleted for interaction ${interactionId} (tenant objected)`);
          console.error(`[voice] recording NOT deleted for interaction ${interactionId}`);
          await store.recordingNotDeleted(interactionId);
        },
      },
      verifyUnsignedInbound: async (params) => {
        if (params.AccountSid !== env.TWILIO_ACCOUNT_SID || !/^CA[0-9a-f]{32}$/i.test(params.CallSid ?? "")) return false;
        try {
          const call = await twilioClient.calls(params.CallSid!).fetch();
          return call.accountSid === env.TWILIO_ACCOUNT_SID && call.direction === "inbound" && call.to === env.TWILIO_PHONE_NUMBER && call.from === params.From && ["ringing", "in-progress"].includes(call.status);
        } catch {
          return false;
        }
      },
    },
  },
  whatsapp: { authToken: env.TWILIO_AUTH_TOKEN, publicVoiceUrl: env.PUBLIC_VOICE_URL, ...whatsapp },
  razorpay: env.RAZORPAY_WEBHOOK_SECRET
    ? {
        webhookSecret: env.RAZORPAY_WEBHOOK_SECRET,
        apply: (event) => applyLinkEvent({ store: createPaymentStore(db, whatsappStore.saveOutbound), send: sendText, log: (msg) => console.info(`[voice] ${msg}`) }, event),
      }
    : undefined,
});

// The reminder ladder (specs/12-scheduler.md). Off in development unless SCHEDULER=on.
if ((env.SCHEDULER ?? (env.NODE_ENV === "production" ? "on" : "off")) === "on") {
  const schedulerStore = createSchedulerStore(db);
  let running = false;
  let cleanedOn = "";
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      const now = new Date();
      const done = await runScheduler(
        {
          store: schedulerStore,
          send: sendText,
          saveOutbound: whatsappStore.saveOutbound,
          linkFor: async (cycle) => {
            if (!razorpay) return null;
            const link = await ensurePaymentLink(razorpay, linkStoreFor(db), cycle, now);
            return link.ok ? link.url : null;
          },
          startCall: (tenantId) => startCall({ db, twilio: twilioClient, env }, tenantId),
          log: (msg) => app.log.info(msg),
        },
        now,
      );
      if (done.messages || done.calls) app.log.info(`scheduler: ${done.messages} reminders, ${done.calls} calls`);
      if (inCallingHours(now) && cleanedOn !== istToday(now)) {
        cleanedOn = istToday(now);
        const removed = await cleanupRecordings(twilioClient, now);
        if (removed) app.log.info(`scheduler: deleted ${removed} recordings older than 90 days`);
      }
    } catch (err) {
      app.log.error(`scheduler: run failed: ${err instanceof Error ? err.message : "unknown"}`);
    } finally {
      running = false;
    }
  };
  setInterval(() => void tick(), 10 * 60_000).unref();
  setTimeout(() => void tick(), 30_000).unref();
  app.log.info("scheduler: on (every 10 minutes, 9 AM to 8 PM IST)");
}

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
