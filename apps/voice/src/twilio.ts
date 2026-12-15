import twilio from "twilio";
import type { VoiceEnv } from "@kiraya/shared";
import { RELAY_CONFIG, SAY_VOICES, VOICES, type ReplyLang } from "./relay-config.ts";

export type TwilioClient = ReturnType<typeof twilio>;

export function createTwilioClient(env: Pick<VoiceEnv, "TWILIO_ACCOUNT_SID" | "TWILIO_AUTH_TOKEN">): TwilioClient {
  return twilio(env.TWILIO_ACCOUNT_SID, env.TWILIO_AUTH_TOKEN);
}

/** Public URL Twilio used for a request on `path` (the URL it signed). */
export function publicUrl(base: string, path: string, scheme?: "wss"): string {
  const url = new URL(path, base.endsWith("/") ? base : `${base}/`);
  if (scheme) url.protocol = "wss:";
  return url.toString();
}

/** URL Twilio fetches the call's TwiML from when the tenant answers. */
export function twimlUrl(base: string, interactionId: string): string {
  const url = new URL(publicUrl(base, "/twilio/twiml"));
  url.searchParams.set("interactionId", interactionId);
  return url.toString();
}

/** TwiML that ends the call politely; used when the TwiML request doesn't match a call. */
export const HANGUP_TWIML = `<?xml version="1.0" encoding="UTF-8"?><Response><Hangup/></Response>`;

/** True if `signature` is Twilio's X-Twilio-Signature for this URL and form params. */
export function isValidTwilioRequest(authToken: string, signature: string | undefined, url: string, params: Record<string, unknown> = {}): boolean {
  if (!signature) return false;
  return twilio.validateRequest(authToken, signature, url, params);
}

const xmlEscape = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");

/** TwiML that connects the answered call to our Conversation Relay WebSocket. The call opens in `ttsLanguage`; both voices are declared so replies can switch. */
export function buildRelayTwiml({
  wsUrl,
  interactionId,
  greeting,
  ttsLanguage = "en-IN",
  actionUrl,
}: {
  wsUrl: string;
  interactionId: string;
  greeting: string;
  ttsLanguage?: ReplyLang;
  /** Twilio requests this when the relay session ends (transfer to the landlord; specs/14-call-handling.md). */
  actionUrl?: string;
}): string {
  const attrs = (o: Record<string, string>) =>
    Object.entries(o)
      .map(([k, v]) => `${k}="${xmlEscape(v)}"`)
      .join(" ");
  const languages = Object.entries(VOICES).map(([code, v]) => `<Language ${attrs({ code, ...v })}/>`);
  return (
    `<?xml version="1.0" encoding="UTF-8"?><Response><Connect${actionUrl ? ` ${attrs({ action: actionUrl })}` : ""}>` +
    `<ConversationRelay ${attrs({ url: wsUrl, welcomeGreeting: greeting, ttsLanguage, ...VOICES[ttsLanguage], ...RELAY_CONFIG })}>` +
    languages.join("") +
    `<Parameter name="interactionId" value="${xmlEscape(interactionId)}"/>` +
    `</ConversationRelay></Connect></Response>`
  );
}

/** TwiML that speaks one line in the given language, then hangs up. */
export function sayTwiml(lines: { lang: ReplyLang; text: string }[]): string {
  const says = lines.map(({ lang, text }) => `<Say language="${lang}" voice="${SAY_VOICES[lang]}">${xmlEscape(text)}</Say>`);
  return `<?xml version="1.0" encoding="UTF-8"?><Response>${says.join("")}<Hangup/></Response>`;
}

/** TwiML that puts the call through to the landlord (specs/14-call-handling.md). */
export function dialLandlordTwiml({ landlordPhone, callerId, actionUrl }: { landlordPhone: string; callerId: string; actionUrl: string }): string {
  return `<?xml version="1.0" encoding="UTF-8"?><Response><Dial timeout="25" callerId="${xmlEscape(callerId)}" action="${xmlEscape(actionUrl)}"><Number>${xmlEscape(landlordPhone)}</Number></Dial></Response>`;
}
