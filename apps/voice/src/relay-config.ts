import { ASSISTANT_NAME } from "@kiraya/shared";

// Conversation Relay settings. specs/05-voice-call.md, specs/08-multilingual.md

/** Listening: Deepgram classifies each utterance as Hindi or English (`multi`); `prompt.lang` says which. */
export const RELAY_CONFIG = {
  transcriptionLanguage: "multi",
  transcriptionProvider: "Deepgram",
  /** Flux decides when the tenant has finished from what they say, not only from silence. */
  speechModel: "flux",
  /** How sure Flux must be that they have finished (0.5-0.9, default 0.8); lower is faster. */
  eotThreshold: "0.7",
  interruptible: "any",
  welcomeGreetingInterruptible: "any",
  /** With Flux, the longest silence in milliseconds before the turn ends anyway (600-5000). A turn split by a pause is fine: the reply restarts. */
  speechTimeout: "1000",
  /** Reads "₹2,399" and dates as words. */
  elevenlabsTextNormalization: "on",
  hints: "rent,kiraya,UPI,Paytm,PhonePe,GPay,advance,balance",
} as const;

/** Speaking: "Monika Sogam - Natural Conversations", a female Indian ElevenLabs voice (through Twilio) that speaks both
 * languages. Twilio requires ElevenLabs with `multi`. */
const VOICE = { ttsProvider: "ElevenLabs", voice: "EaBs7G1VibMrNAuz2Na7-v4_turbo" } as const;
export const VOICES = { "hi-IN": VOICE, "en-IN": VOICE } as const;
/** `<Say>` lines outside the conversation (voicemail, transfer). */
export const SAY_VOICES = { "hi-IN": "Google.hi-IN-Chirp3-HD-Aoede", "en-IN": "Google.en-IN-Chirp3-HD-Aoede" } as const;
export type ReplyLang = keyof typeof VOICES;

/** The call switches reply language after this many sentences in a row in the other language (one can be misheard)... */
export const SWITCH_AFTER_SENTENCES = 2;
/** ...where a sentence has at least this many words, so "okay" and "yes" never count. Asking for a language switches at once. */
export const SENTENCE_WORDS = 3;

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
export const PERSONA = { name: ASSISTANT_NAME, gender: "female" } as const;

/** If no word has arrived after this long, a short filler is spoken so the line isn't silent. */
export const FILLER_AFTER_MS = 600;
/** If still no word after this long, the reply is dropped and the tenant is asked to repeat. */
export const REPLY_TIMEOUT_MS = 10_000;

/** Lines spoken by code, not the model, in the reply language. */
export const SPOKEN_LINES = {
  "en-IN": {
    // The last one must stay neutral: it comes before refusals.
    fillers: ["Hmm, okay.", "Right.", "Hmm."],
    slow: "Sorry, the line is a bit slow. Could you say that again?",
    fallback: FALLBACK_LINE_EN,
    goodbye: "Thank you, have a good day.",
    recordingOff: "Of course. The audio recording of this call will be deleted, and only written notes kept. Is it okay to continue?",
  },
  "hi-IN": {
    fillers: ["हम्म, अच्छा।", "अच्छा।", "हम्म।"],
    slow: "माफ़ कीजिए, लाइन थोड़ी slow है। क्या आप दोबारा बोलेंगे?",
    fallback: "माफ़ कीजिए, मैं समझ नहीं पाई। मकान मालिक आपसे बात कर लेंगे।",
    goodbye: "धन्यवाद, आपका दिन शुभ हो।",
    recordingOff: "जी, ठीक है। इस call की audio recording delete कर दी जाएगी, सिर्फ़ लिखे हुए notes रहेंगे। क्या हम बात जारी रखें?",
  },
} as const satisfies Record<ReplyLang, unknown>;
/** After end_call, Twilio's `end` waits for the goodbye to be spoken: a rough speaking time, capped. */
export const END_DELAY_MS = { base: 1000, perChar: 70, max: 6000 };
/** How often code repeats an introduction the tenant keeps talking over. */
export const MAX_INTRO_REPEATS = 3;
/** Tool calls allowed in one call. */
export const MAX_TOOL_CALLS = 8;

export type SpokenLines = (typeof SPOKEN_LINES)[ReplyLang];
