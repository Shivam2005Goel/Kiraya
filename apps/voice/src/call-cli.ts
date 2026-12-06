// npm run call -- <tenant-id>: places a test call to a tenant. specs/05-voice-call.md
import { EnvError, parseEnv, voiceEnvSchema } from "@kiraya/shared";
import { startCall } from "./calls.ts";
import { createServiceClient } from "./db.ts";
import { createTwilioClient } from "./twilio.ts";

const tenantId = process.argv[2];
if (!tenantId || !/^[0-9a-f-]{36}$/i.test(tenantId)) {
  console.error("Usage: npm run call -- <tenant-id>   (the ID from the tenant page URL)");
  process.exit(1);
}

let env;
try {
  env = parseEnv(voiceEnvSchema);
} catch (err) {
  if (err instanceof EnvError) {
    console.error(err.message);
    process.exit(1);
  }
  throw err;
}

const result = await startCall({ db: createServiceClient(env), twilio: createTwilioClient(env), env }, tenantId);
if (!result.ok) {
  console.error(`Not calling: ${result.reason}`);
  process.exit(1);
}
console.log(`Calling. Interaction ${result.interactionId}, Twilio call ${result.callSid}.`);
console.log("Keep `npm run tunnel` and `npm run dev` running until the call ends.");
