import { EnvError, parseEnv, voiceEnvSchema } from "@kiraya/shared";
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

const app = await buildServer({
  logger: { level: env.NODE_ENV === "production" ? "info" : "debug" },
  serviceChecks: env.NODE_ENV === "production" ? undefined : buildServiceChecks(env),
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
