# 08: Multilingual

**Status:** Approved
**Depends on:** [05-voice-call.md](05-voice-call.md), [06-tenant-context.md](06-tenant-context.md), [07-agent-tools.md](07-agent-tools.md)

## Goal

Hindi and Hinglish calls sound like a normal Indian phone call. The agent hears Hindi, English and a mix of both. It speaks Hindi with a real Hindi voice, follows the tenant if they switch language, and remembers what each tenant prefers.

## Scope

- Listening: Deepgram `nova-3` with automatic language detection (`multi`) for every call.
- Speaking: a Hindi voice (`hi-IN`) and an Indian-English voice (`en-IN`), both declared in the TwiML. Each reply is spoken in the right one.
- Hindi written in Devanagari (CLAUDE.md), with the usual English words (rent, UPI, balance) left in Roman letters.
- Following the tenant when they switch language mid-call.
- Saving the tenant's language when a call shows they prefer a different one.
- Greeting, fillers, slow line, fallback and goodbye in Devanagari for Hindi and Hinglish tenants.

## Out of scope

| Item | Phase |
| --- | --- |
| Transcript and recording (the language of each turn will be stored then) | 9 |
| WhatsApp messages in Hindi | 10 |
| Languages other than Hindi and English | not planned |

## Decisions

| Decision | Reason |
| --- | --- |
| **Listening: `transcriptionProvider="Deepgram"`, `speechModel="nova-3-general"`, `transcriptionLanguage="multi"`** | Twilio documents `multi` as Deepgram classifying the language "per utterance". Each `prompt` message then carries `lang` (`hi` or `en`). Hinglish speakers switch inside sentences, and a fixed `hi-IN` or `en-IN` would mishear half of it. |
| **Speaking: Google `hi-IN-Chirp3-HD-Aoede` for Hindi and `en-IN-Chirp3-HD-Aoede` for English**, declared as two `<Language>` elements | Twilio lists both as female, so Kiran keeps the same voice in both languages. **See open question 1:** Twilio's docs say `multi` needs ElevenLabs voices. |
| **The tenant's saved language sets the opening:** `hi` and `hinglish` start in Hindi (`ttsLanguage="hi-IN"`), `en` starts in English. | The greeting is spoken before the tenant says anything. |
| **Code picks the language of each reply, not the model.** The reply follows the `lang` of the tenant's last utterance. Code sends `lang` (`hi-IN` or `en-IN`) on the reply's first text token, which Twilio documents for speaking one reply in another language. The model gets a one-line note with each tenant turn ("Tenant spoke Hindi; reply in Hindi"). | Deterministic. A Hindi sentence is never read by the English voice, or the other way round. A single English word ("okay") in a Hindi call doesn't flip the call. It switches after **two utterances in a row** in the other language, **or at once for a full sentence** (4+ words, `SWITCH_NOW_WORDS`). |
| **Hindi replies are written in Devanagari**, keeping common English words in Roman letters ("आपका December का rent ₹7,000 बाकी है"). Hinglish tenants get the same, with more English words. Amounts stay as `₹7,000`. | CLAUDE.md requires Devanagari. This is how Hindi speakers text. The Hindi voice reads Devanagari natively, and English words are likely fine (see open question 2). |
| **Names:** the model is given the stored name and the Devanagari spelling worked out in code for common Indian names (`रवि`). If no spelling is known, it's left in Roman letters. | Stops the model misspelling a name, which the voice would then mispronounce. Needs no new dependency: a small list, plus Roman letters as the fallback. |
| **Fixed lines in Devanagari** (`SPOKEN_LINES.hi`): "जी, एक सेकंड।", "हम्म, अच्छा।", "माफ़ कीजिए, लाइन थोड़ी slow है। क्या आप दोबारा बोलेंगे?", and the fallback and goodbye. `hinglish` uses the same lines. | They're spoken by the Hindi voice. |
| **The gender rule moves to Devanagari examples:** "आप दे पाएंगे", never "पाएंगी" or "दोगे". | Same rule as phase 6, now in the script the model writes. |
| **`maxOutputTokens` goes from 120 to 200** (for every reply; the prompt still keeps replies to 1–2 sentences) | Devanagari uses more tokens per word, and 120 could cut a two-sentence reply short. No Hindi reply was cut short in the simulated calls. The limit doesn't affect time to the first word. |
| **Saved preference:** at the end of a call with at least 3 tenant utterances, code updates the tenant's language if most of them were in the other language: mostly English sets `en`; mostly Hindi sets `hinglish` (or keeps `hi`). The change is logged, and the landlord can change it back on the edit page. Approved on 2026-12-08. | CLAUDE.md: "Remember each tenant's preference." Three utterances keep a single short answer from flipping it. |
| **Recognition hints:** `hints="rent,kiraya,UPI,Paytm,PhonePe,GPay,advance,balance"` | Twilio supports hints for the listening language. These are the words a rent call depends on. |
| **No database change.** `tenants.language` (`hi`, `en`, `hinglish`) and `interactions.language` already exist. `interactions.language` is set to the language most of the call was in. | Phase 2 planned for this. |

## Details

### TwiML (per call)

```xml
<ConversationRelay url="wss://…/relay" ttsLanguage="hi-IN" transcriptionLanguage="multi"
    transcriptionProvider="Deepgram" speechModel="nova-3-general"
    interruptible="any" welcomeGreeting="हेलो, क्या मेरी बात रवि जी से हो रही है?" hints="rent,kiraya,UPI,…">
  <Language code="hi-IN" ttsProvider="Google" voice="hi-IN-Chirp3-HD-Aoede" />
  <Language code="en-IN" ttsProvider="Google" voice="en-IN-Chirp3-HD-Aoede" />
  <Parameter name="interactionId" value="…" />
</ConversationRelay>
```

### Code (`apps/voice/src`)

| File | Change |
| --- | --- |
| `relay-config.ts` | `VOICES` per language, `SPOKEN_LINES` keyed by `hi-IN` and `en-IN`, hints, `SWITCH_AFTER_UTTERANCES = 2`, `SWITCH_NOW_WORDS = 4` |
| `twilio.ts` | `buildRelayTwiml` adds the `<Language>` elements and the per-call `ttsLanguage` |
| `call-context.ts` | Hindi greeting, `hindiName` (a small list of common names; unknown names stay in Roman letters), `openingLang`, `REPLY_NOTE`, `languageOutcome`, and a prompt with Hindi and English examples side by side |
| `relay-session.ts` | Reads `lang` on `prompt`, tracks the reply language, puts `lang` on the first token, uses that language's fixed lines, counts utterances per language, and saves the preference at the end |
| `call-store.ts` | `finish` also saves `interactions.language`, and the tenant's language if it changed |

## Acceptance criteria

- [ ] A Hindi or Hinglish tenant hears a Hindi greeting in the Hindi voice. An English tenant hears English.
- [ ] Hindi replies are in Devanagari and spoken by the Hindi voice. Amounts and dates are correct.
- [ ] When the tenant switches to English for two turns, the agent replies in English with the English voice, and switches back the same way.
- [ ] A tenant saved as `hi` who speaks only English for a whole call is saved as `en` afterwards.
- [ ] No feminine or singular forms for the tenant in Hindi replies.
- [ ] Phase 6 and 7 behaviour (identity check, disclosure, tools) works in Hindi.
- [ ] A Hindi or Hinglish call sounds natural on a real phone (landlord's judgement).
- [ ] `npm run lint`, `npm run test` and `npm run build` pass.

## Verification

1. `npm run test`:
   - the TwiML includes both `<Language>` elements and the right `ttsLanguage`
   - the language switch after two utterances and not after one
   - `lang` on the first token only
   - the preference rule: three-utterance minimum, majority, `hi` kept
   - Devanagari greeting and lines
2. **Simulated calls** (real Gemini and real Supabase, as in phases 6 and 7), with `lang` set on each simulated tenant turn:
   - Hindi tenant
   - Hinglish tenant
   - an English tenant who switches to Hindi
   - a Hindi tenant who switches to English

   Checks:
   - the reply's script matches its `lang`
   - amounts and dates are correct
   - no gender slips in Devanagari
   - replies aren't cut short at the token limit
   - tools still work
3. **Real phone call** once Conversation Relay is available: listen to the Hindi voice on Devanagari with English words, the switch, and Deepgram's Hindi and Hinglish accuracy. **This is the real acceptance test for this phase, and it can't be done on the trial account.**

## Open questions

1. **Does `multi` listening work with Google voices?** Twilio's docs say `code="multi"` needs ElevenLabs for speaking. We set `multi` only for listening (`transcriptionLanguage`) and use Google for speaking, which may be allowed, but it isn't documented. Only a real call can tell. If Twilio refuses:
   - **(a) Recommended:** listen in the tenant's saved language (`hi-IN` or `en-IN`, Deepgram nova-3) without auto-detection. Then switch listening with Twilio's `language` message when the model reports that the tenant changed language. Keeps the female Google voices; switching is less automatic.
   - **(b)** Use ElevenLabs voices with full `multi`. Automatic in both directions, but the voices' gender isn't documented, which was the phase 6 problem.
2. **How the Google Hindi voice reads English words inside Devanagari, and amounts like ₹7,000.** This isn't documented. If it sounds wrong, the fallback is to write those words in Devanagari too ("रेंट").
3. ~~Automatic saving of the tenant's language~~: approved on 2026-12-08.

## Changelog

- 2026-12-08: Drafted. Twilio facts checked against its Conversation Relay docs: `<Language>`, `transcriptionLanguage="multi"`, the `prompt` `lang` field, `lang` on text tokens, the `language` message, and the hi-IN and en-IN Chirp3-HD voice list.
- 2026-12-08: Approved, including fallback (a) for open question 1 and automatic saving of the tenant's language.
- 2026-12-15: Changed after the first real calls; this replaces the older details above. **Language:** Devanagari in the transcript counts as Hindi (mixed Hinglish often came with no usable `lang`); replies switch after two sentences in a row of 3+ words (`SENTENCE_WORDS`) or at once when the tenant asks for a language by name; one misheard sentence no longer flips the call. **Identity:** an answer that makes no sense is asked again, not taken as a yes. **Voice:** one female Indian ElevenLabs voice through Twilio for both languages (`EaBs7G1VibMrNAuz2Na7`), with `elevenlabsTextNormalization="on"`; Twilio documents ElevenLabs as required with `multi`. **Speed:** `speechTimeout="700"`; the filler comes after 0.6 s and is sent with `last: true`, because Twilio held it back otherwise. Waits measured on the recordings were 2.4-5.3 s on call 1 and 2.8-5.0 s on call 2 (before the filler fix). **Then, at the landlord's request:** listening moved to Deepgram Flux (`speechModel="flux"`, `eotThreshold="0.7"`, `speechTimeout="1000"`) and the voice to ElevenLabs v4 Turbo (`-v4_turbo`). On call 3 the wait to the first sound was 1.4-1.8 s and every tenant turn was transcribed; replies that use a tool still took 2.7-5.8 s to reach the actual answer. An independent Twilio test of Flux lost some Japanese utterances, so watch for missing turns. Gemini 2.5 Flash-Lite was tried and rejected: 20 requests a day on the free tier, it spoke the reply-language note aloud, and it gave the amount without a clear identity.
- 2026-12-08: Built. `multi` listening, both Google Aoede voices declared in the TwiML, the call opening in the tenant's language, reply language chosen by code and tagged on each reply's first token, Devanagari prompt, greeting and fixed lines, Devanagari spellings of common names, and the saved-language update in `call-store.ts`. Simulated calls on demo tenants (Hindi, Hinglish, English→Hindi, Hindi→English) over three runs: Hindi replies in Devanagari with English words kept in Roman, names spelled correctly (मनोज, स्नेहा, गोयल), correct amounts, promises and claims saved, no gendered forms, and the saved language updated as specified. Changes from testing: a full sentence in the other language switches at once (a tenant asking "can we talk in English?" got a Hindi reply under the two-in-a-row rule), and the prompt now insists on "AI assistant" (one reply said only "assistant"). Gemini's free tier still took 1–17 s per reply, so some turns hit the 10 s limit. The real acceptance test (how it sounds, Deepgram's Hindi accuracy, and open question 1) waits on Conversation Relay.
