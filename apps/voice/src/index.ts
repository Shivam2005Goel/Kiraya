import Anthropic from "@anthropic-ai/sdk";
import { EnvError, parseEnv, voiceEnvSchema } from "@kiraya/shared";
import { createReplyFn } from "./agent.ts";
import { createCallStore } from "./call-store.ts";
import { createServiceClient } from "./db.ts";
import { buildServiceChecks } from "./health.ts";
import { buildServer } from "./server.ts";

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

const anthropic = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });

const app = await buildServer({
  logger: { level: env.NODE_ENV === "production" ? "info" : "debug" },
  serviceChecks: env.NODE_ENV === "production" ? undefined : buildServiceChecks(env),
  calls: {
    authToken: env.TWILIO_AUTH_TOKEN,
    publicVoiceUrl: env.PUBLIC_VOICE_URL,
    reply: createReplyFn(anthropic, env.ANTHROPIC_MODEL, (msg) => app.log.warn(msg)),
    store: createCallStore(createServiceClient(env)),
  },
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
