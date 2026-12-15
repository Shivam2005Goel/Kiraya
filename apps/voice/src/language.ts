import type { ReplyLang } from "./relay-config.ts";

// Which language the tenant is speaking. specs/08-multilingual.md

/** Deepgram writes Hindi in Devanagari, so the script decides; mixed Hinglish often arrives with no usable `lang`. */
export function heardLang(lang: string | undefined, text: string): ReplyLang | undefined {
  if (/[ऀ-ॿ]/.test(text) || lang?.startsWith("hi")) return "hi-IN";
  return lang?.startsWith("en") ? "en-IN" : undefined;
}

/** The language the tenant asked for by name ("English में बताइए", "I don't know Hindi"), if any. */
export function askedLang(text: string): ReplyLang | undefined {
  const english = /\benglish\b|इंग्लिश|अंग्रे/i.test(text);
  const hindi = /\bhindi\b|हिंदी|हिन्दी/i.test(text);
  if (english === hindi) return undefined;
  const negated = /\b(not|no|don'?t|can'?t|nahi|nahin)\b|नहीं/i.test(text);
  return english !== negated ? "en-IN" : "hi-IN";
}
