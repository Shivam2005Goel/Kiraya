import twilio from "twilio";
import type { VoiceEnv } from "@kiraya/shared";
import { RELAY_CONFIG } from "./relay-config.ts";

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

/** TwiML that connects the answered call to our Conversation Relay WebSocket. */
export function buildRelayTwiml({ wsUrl, interactionId, greeting }: { wsUrl: string; interactionId: string; greeting: string }): string {
  const attrs: Record<string, string> = { url: wsUrl, welcomeGreeting: greeting, ...RELAY_CONFIG };
  const attrText = Object.entries(attrs)
    .map(([k, v]) => `${k}="${xmlEscape(v)}"`)
    .join(" ");
  return (
    `<?xml version="1.0" encoding="UTF-8"?><Response><Connect><ConversationRelay ${attrText}>` +
    `<Parameter name="interactionId" value="${xmlEscape(interactionId)}"/>` +
    `</ConversationRelay></Connect></Response>`
  );
}
