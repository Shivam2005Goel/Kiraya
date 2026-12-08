// Conversation Relay settings. specs/05-voice-call.md, specs/08-multilingual.md

/** Listening: Deepgram classifies each utterance as Hindi or English (`multi`); `prompt.lang` says which. */
export const RELAY_CONFIG = {
  transcriptionLanguage: "multi",
  transcriptionProvider: "Deepgram",
  speechModel: "nova-3-general",
  interruptible: "any",
  welcomeGreetingInterruptible: "any",
  hints: "rent,kiraya,UPI,Paytm,PhonePe,GPay,advance,balance",
} as const;

/** Speaking: one female Google voice per language, so Kiran sounds the same in both (Twilio TTS voice list). */
export const VOICES = {
  "hi-IN": { ttsProvider: "Google", voice: "hi-IN-Chirp3-HD-Aoede" },
  "en-IN": { ttsProvider: "Google", voice: "en-IN-Chirp3-HD-Aoede" },
} as const;
export type ReplyLang = keyof typeof VOICES;

/** The call switches reply language after this many tenant utterances in a row in the other language... */
export const SWITCH_AFTER_UTTERANCES = 2;
/** ...or at once for a full sentence of at least this many words (a lone "okay" doesn't count). */
export const SWITCH_NOW_WORDS = 4;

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

/** Lines spoken by code, not the model, in the reply language. */
export const SPOKEN_LINES = {
  "en-IN": {
    fillers: ["One moment.", "Hmm, okay.", "Sure, just a second."],
    slow: "Sorry, the line is a bit slow. Could you say that again?",
    fallback: FALLBACK_LINE_EN,
    goodbye: "Thank you, have a good day.",
  },
  "hi-IN": {
    fillers: ["जी, एक सेकंड।", "हम्म, अच्छा।", "जी, बस एक सेकंड।"],
    slow: "माफ़ कीजिए, लाइन थोड़ी slow है। क्या आप दोबारा बोलेंगे?",
    fallback: "माफ़ कीजिए, मैं समझ नहीं पाई। मकान मालिक आपसे बात कर लेंगे।",
    goodbye: "धन्यवाद, आपका दिन शुभ हो।",
  },
} as const satisfies Record<ReplyLang, unknown>;
/** After end_call, Twilio's `end` waits for the goodbye to be spoken: a rough speaking time, capped. */
export const END_DELAY_MS = { base: 1000, perChar: 70, max: 6000 };
/** Tool calls allowed in one call. */
export const MAX_TOOL_CALLS = 8;

export type SpokenLines = (typeof SPOKEN_LINES)[ReplyLang];
