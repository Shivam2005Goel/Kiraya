import type { TwilioClient } from "./twilio.ts";

// Stopping and deleting a call's recording when the tenant objects. specs/17-call-guardrails.md

/** Twilio can't delete a recording that is still being made, so keep trying for a while after the call. */
const RETRY_MS = [5_000, 15_000, 60_000, 300_000];

/** Stops recording now. Deleting happens after the call either way. */
export async function stopRecording(twilio: TwilioClient, callSid: string): Promise<void> {
  await twilio.calls(callSid).recordings("Twilio.CURRENT").update({ status: "stopped" });
}

/**
 * Deletes every recording of the call. False if any is left after all tries.
 * shortcut: the retries live in memory; a server restart in those minutes leaves the recording until the 90-day cleanup.
 */
export async function deleteRecordings(twilio: TwilioClient, callSid: string, retryMs: number[] = RETRY_MS): Promise<boolean> {
  for (const wait of [...retryMs, null]) {
    try {
      // Read the call first: until it has ended, "no recordings" isn't final.
      const ended = ["completed", "failed", "canceled", "busy", "no-answer"].includes((await twilio.calls(callSid).fetch()).status);
      for (const r of await twilio.recordings.list({ callSid, limit: 20 })) await twilio.recordings(r.sid).remove();
      if (ended && !(await twilio.recordings.list({ callSid, limit: 1 })).length) return true;
    } catch {
      // still recording or processing, or Twilio is unreachable: try again
    }
    if (wait !== null) await new Promise((resolve) => setTimeout(resolve, wait));
  }
  return false;
}
