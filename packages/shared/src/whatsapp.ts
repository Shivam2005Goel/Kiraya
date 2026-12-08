// Sending WhatsApp messages through Twilio's REST API with fetch (no SDK, so the dashboard can use it too).
// specs/10-whatsapp.md

export interface WhatsAppCreds {
  accountSid: string;
  authToken: string;
  from: string; // "whatsapp:+14155238886"
  fetchFn?: typeof fetch;
}

export type SendResult = { ok: true; sid: string } | { ok: false; code: number | null; reason: string };

/** Plain reason for a Twilio messaging error code, for the landlord. */
export function whatsappErrorReason(code: number | null): string {
  switch (code) {
    case 63015:
      return "Not delivered: this number hasn't joined the WhatsApp Sandbox";
    case 63016:
      return "Not delivered: the tenant hasn't messaged in the last 24 hours";
    case 63003:
    case 21211:
      return "Not delivered: not a valid WhatsApp number";
    case 63024:
      return "Not delivered: the number can't receive WhatsApp messages";
    default:
      return code ? `Not delivered (Twilio error ${code})` : "Not delivered";
  }
}

export async function sendWhatsApp(creds: WhatsAppCreds, msg: { to: string; body: string; statusCallback?: string }): Promise<SendResult> {
  const form = new URLSearchParams({ From: creds.from, To: `whatsapp:${msg.to}`, Body: msg.body });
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
    return { ok: false, code, reason: whatsappErrorReason(code) };
  } catch {
    return { ok: false, code: null, reason: "Not sent: couldn't reach Twilio" };
  }
}
