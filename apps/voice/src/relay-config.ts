// Conversation Relay settings for English calls. specs/05-voice-call.md
// Phase 8 adds Hindi/Hinglish and switches the speech model to `multi`.

export const RELAY_CONFIG = {
  language: "en-IN",
  transcriptionProvider: "Deepgram",
  speechModel: "nova-3-general",
  ttsProvider: "ElevenLabs",
  voice: "mCQMfsqGDT6IDkEKR20a", // Twilio's default Indian-English ElevenLabs voice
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
