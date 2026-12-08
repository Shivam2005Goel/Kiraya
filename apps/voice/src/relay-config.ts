// Conversation Relay settings for English calls. specs/05-voice-call.md
// Phase 8 adds Hindi/Hinglish and switches the speech model to `multi`.

export const RELAY_CONFIG = {
  language: "en-IN",
  transcriptionProvider: "Deepgram",
  speechModel: "nova-3-general",
  ttsProvider: "Google",
  voice: "en-IN-Chirp3-HD-Aoede", // Google's generative Indian-English voice, female (Twilio TTS voice list)
  interruptible: "any",
  welcomeGreetingInterruptible: "any",
} as const;

/** Spoken as soon as the call connects, so the AI disclosure comes first. */
export const WELCOME_GREETING_EN =
  "Hello, this is your landlord's AI assistant calling from Kiraya about your rent. Is this a good time to talk?";

/** Spoken when a reply can't be generated, so the line never goes silent. */
export const FALLBACK_LINE_EN = "Sorry, I couldn't catch that. Your landlord will get back to you.";

/** The server ends the call after this long. */
export const MAX_CALL_MS = 5 * 60 * 1000;

/** Calls are allowed from 9:00 AM up to (not including) 8:00 PM IST. */
export const CALL_WINDOW_IST = { startMinutes: 9 * 60, endMinutes: 20 * 60 } as const;

/** Who the agent says it is (specs/06-tenant-context.md). Hindi verb forms follow `gender`, which matches the voice. */
export const PERSONA = { name: "Kiran", gender: "female" } as const;

/** If no word has arrived after this long, a short filler is spoken so the line isn't silent. */
export const FILLER_AFTER_MS = 1500;
/** If still no word after this long, the reply is dropped and the tenant is asked to repeat. */
export const REPLY_TIMEOUT_MS = 10_000;

/** Per-language lines spoken by code, not the model. `hi` uses the Hinglish lines until phase 8. */
export const SPOKEN_LINES = {
  en: { fillers: ["One moment.", "Hmm, okay.", "Sure, just a second."], slow: "Sorry, the line is a bit slow. Could you say that again?", fallback: FALLBACK_LINE_EN, goodbye: "Thank you, have a good day." },
  hinglish: { fillers: ["Ji, ek second.", "Hmm, achha.", "Ji, bas ek second."], slow: "Maaf kijiye, line thodi slow hai. Kya aap dobara bolenge?", fallback: "Maaf kijiye, main samajh nahi paayi. Landlord aapse baat kar lenge.", goodbye: "Dhanyavaad, aapka din shubh ho." },
} as const;
/** After end_call, Twilio's `end` waits for the goodbye to be spoken: a rough speaking time, capped. */
export const END_DELAY_MS = { base: 1000, perChar: 70, max: 6000 };
/** Tool calls allowed in one call. */
export const MAX_TOOL_CALLS = 8;

export type SpokenLines = (typeof SPOKEN_LINES)[keyof typeof SPOKEN_LINES];
