import type { Db } from "./db.ts";
import type { TwilioClient } from "./twilio.ts";

// specs/05-voice-call.md: on trial accounts Twilio fetches the call's TwiML (and may open the relay
// WebSocket) without an X-Twilio-Signature. Such a request is accepted only if it belongs to a call that
// Kiraya placed itself and Twilio's API confirms that call is live on our account.

/** True if the unsigned request is for a live call Kiraya placed (or answered). `accountSid` is checked when given.
 * `connected`: the call is already past setup (transfer callbacks, specs/14-call-handling.md), so any status is fine. */
export type UnsignedCallVerifier = (interactionId: string, callSid: string, accountSid?: string, connected?: boolean) => Promise<boolean>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CALL_SID = /^CA[0-9a-f]{32}$/i;
const LIVE = new Set(["ringing", "in-progress"]);

export function createUnsignedCallVerifier({ db, twilio, accountSid }: { db: Db; twilio: TwilioClient; accountSid: string }): UnsignedCallVerifier {
  return async (interactionId, callSid, requestAccountSid, connected = false) => {
    if (requestAccountSid !== undefined && requestAccountSid !== accountSid) return false;
    if (!UUID.test(interactionId) || !CALL_SID.test(callSid)) return false;

    // 1. A call row we created, saved with exactly this call SID (and still waiting to connect, unless `connected`).
    const { data: row } = await db.from("interactions").select("channel, status, twilio_sid").eq("id", interactionId).maybeSingle();
    if (!row || row.channel !== "call" || (!connected && row.status !== "queued") || row.twilio_sid !== callSid) return false;

    // 2. Twilio confirms the call exists on our account and is live right now.
    try {
      const call = await twilio.calls(callSid).fetch();
      return call.accountSid === accountSid && LIVE.has(call.status);
    } catch {
      return false;
    }
  };
}
