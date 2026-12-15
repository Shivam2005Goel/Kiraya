// Sending SMS through Twilio's REST API with fetch (no SDK, so the dashboard can use it too). specs/16-sms.md

export interface SmsCreds {
  accountSid: string;
  authToken: string;
  from: string; // "+14155550123"
  fetchFn?: typeof fetch;
}

export type SendResult = { ok: true; sid: string } | { ok: false; code: number | null; reason: string };

/** Plain reason for a Twilio messaging error code, for the landlord. */
export function smsErrorReason(code: number | null): string {
  switch (code) {
    case 21211:
    case 21614:
    case 30005:
    case 30006:
      return "Not delivered: not a working mobile number";
    case 21408:
      return "Not sent: SMS to this country is off in Twilio (Messaging, Geo permissions)";
    case 21610:
      return "Not sent: this number has blocked messages from Kiraya";
    case 30003:
      return "Not delivered: the phone is off or out of range";
    case 30007:
      return "Not delivered: blocked by the mobile network as spam";
    default:
      return code ? `Not delivered (Twilio error ${code})` : "Not delivered";
  }
}

/** Keeps a text in the cheap SMS alphabet: "₹" or a long dash alone would cut each part from 160 to 70 characters. */
export const plainSms = (text: string) => text.replace(/₹\s*/g, "Rs ").replace(/[–—]/g, "-");

export async function sendSms(creds: SmsCreds, msg: { to: string; body: string; statusCallback?: string }): Promise<SendResult> {
  const form = new URLSearchParams({ From: creds.from, To: msg.to, Body: msg.body });
  if (msg.statusCallback) form.set("StatusCallback", msg.statusCallback);
  try {
    const res = await (creds.fetchFn ?? fetch)(`https://api.twilio.com/2010-04-01/Accounts/${creds.accountSid}/Messages.json`, {
      method: "POST",
      headers: { authorization: `Basic ${btoa(`${creds.accountSid}:${creds.authToken}`)}`, "content-type": "application/x-www-form-urlencoded" },
      body: form,
    });
    const data = (await res.json().catch(() => ({}))) as { sid?: string; code?: number };
    if (res.ok && data.sid) return { ok: true, sid: data.sid };
    const code = typeof data.code === "number" ? data.code : null;
    return { ok: false, code, reason: smsErrorReason(code) };
  } catch {
    return { ok: false, code: null, reason: "Not sent: couldn't reach Twilio" };
  }
}
