# 05: Voice call (English)

**Status:** Approved
**Depends on:** [01-setup.md](01-setup.md), [02-database.md](02-database.md)

## Goal

Kiraya can phone a tenant and hold a natural English conversation: it hears the tenant through Twilio Conversation Relay, replies with streamed Gemini text spoken by a Twilio voice, and stops talking the moment the tenant talks over it.

## Scope

- Starting an outbound call to a tenant, with safety checks.
- The Conversation Relay WebSocket: setup, prompts, interruptions, end.
- Streamed Gemini replies, sent to Twilio token by token.
- Call status kept on the `interactions` row.

## Out of scope

| Item | Phase |
| --- | --- |
| Tenant name, dues and full disclosure in the prompt | 6 |
| Agent tools (promise, payment claim, issue, end call) | 7 |
| Hindi, Hinglish, language switching | 8 |
| Transcript, recording, summary, call history | 9 |
| "Call now" button in the dashboard, scheduled calls | 9 / 12 |
| Voicemail detection, transfer, inbound calls | 14 |

## Decisions

| Decision | Reason |
| --- | --- |
| **Calls start from a developer command,** `npm run call -- <tenant-id>` | Enough to test on a real phone. A dashboard button needs dashboard-to-voice-server auth; it comes later. |
| **Every call passes safety checks first** (`checkCallAllowed`): tenant exists, not archived, not paused, 9:00 AM–8:00 PM IST, no other call to them `queued` or `in_progress` | Calling hours and opt-out are core principles; the scheduler (phase 12) reuses the same check. No override flag. |
| **TwiML is fetched from `POST /twilio/twiml?interactionId=…`** (signed), and passes `<Parameter name="interactionId">` to the relay | Twilio trial accounts reject inline `twiml`, `method` and `statusCallbackMethod` on `calls.create` (found in live testing), so only `url`, `statusCallback` and `statusCallbackEvent` are sent. The WebSocket learns which call it is from `setup`. |
| **Deepgram `nova-3-general`, `en-IN`; Google voice `en-IN-Chirp3-HD-Aoede`** (female, generative; was ElevenLabs `mCQMfsqGDT6IDkEKR20a` until phase 6) | Twilio-provided listening and speaking. Phase 8 moved listening to `multi` and added the Hindi voice (see 08-multilingual.md). Settings live in `apps/voice/src/relay-config.ts`. |
| **The welcome greeting says it is the landlord's AI assistant** | Disclosure from the first second, before the model says anything. |
| **Google Gemini `GEMINI_MODEL` (default `gemini-3.5-flash-lite`), thinking `minimal`, max 300 tokens, streamed over the REST API with `fetch` (no SDK)** | Replaced Claude at the landlord's request. Flash Lite measured 0.4–1.1 s to first word (3.5 Flash: 1.0–2.4 s). Plain `fetch` avoids a dependency and cancels natively on interrupt. |
| **If Gemini blocks the reply (`promptFeedback.blockReason` or a safety finish reason), returns nothing, or errors, one fixed polite line is spoken** | The call never goes silent or says something made up. |
| **Interrupt = abort the stream and keep only what was heard** (`utteranceUntilInterrupt`) | The model's memory matches what the tenant actually heard. A new prompt during a reply also aborts it. |
| **5-minute cap,** then the server ends the call | A call can't run away (cost, tenant's time). |
| **Every Twilio request is signature-checked** (`X-Twilio-Signature`, auth token, public URL), including the WebSocket handshake | Only Twilio can drive calls or change call records. |
| **`setup` must match a `queued` call row whose `twilio_sid` is this call's SID** (or not saved yet, when the tenant answers before the SID write lands; it is saved then) | A leaked or replayed interaction ID can't attach to another call, and a claimed call can't be claimed again. |
| **Logs carry only interaction ID and call SID** | No phone numbers or speech in logs (DPDP). |

## Details

### Starting a call (`apps/voice/src/calls.ts`, CLI `apps/voice/src/call-cli.ts`)

1. Load the tenant and any active call. Run `checkCallAllowed`; on failure print the reason and exit without dialing.
2. Insert `interactions` (`channel = call`, `direction = outbound`, `status = queued`, `language = en`, `rent_cycle_id` = the tenant's current-month cycle if any).
3. `calls.create({ to, from: TWILIO_PHONE_NUMBER, url: <PUBLIC_VOICE_URL>/twilio/twiml?interactionId=…, statusCallback: <PUBLIC_VOICE_URL>/twilio/call-status, statusCallbackEvent: [initiated, ringing, answered, completed] })`.
4. Save `twilio_sid`. If Twilio rejects the call, mark the row `failed` and print Twilio's error code.
5. When the tenant answers, Twilio posts to `/twilio/twiml`; after the signature check (over the full URL, query string included) it returns the Conversation Relay TwiML, or `<Hangup/>` if the interaction ID is malformed.

### Conversation (`/relay` WebSocket)

| Twilio sends | Kiraya does |
| --- | --- |
| `setup` | Checks the interaction (queued, matching call SID), sets `in_progress` and `started_at`, starts the 5-minute timer. Otherwise closes the socket. |
| `prompt` | Aborts any reply in progress, adds the tenant's words to the history, streams a reply: `{type:"text", token, last:false}` per delta, then `{type:"text", token:"", last:true}`. |
| `interrupt` | Aborts the reply; the assistant's last turn becomes `utteranceUntilInterrupt` (dropped if empty). |
| `dtmf` | Ignored. |
| `error` | Logged (description only). |
| Socket closes | Aborts any reply, clears the timer, sets `completed` (if still `in_progress`) and `ended_at`. |

### Call status (`POST /twilio/call-status`)

| Twilio `CallStatus` | `interactions.status` |
| --- | --- |
| `completed` | `completed` (and `ended_at`) |
| `no-answer` | `no_answer` |
| `busy` | `busy` |
| `failed`, `canceled` | `failed` |
| `initiated`, `ringing`, `in-progress` | unchanged |

### System prompt (phase 5)

A polite assistant calling on the landlord's behalf about rent. Speaks English in 1–2 short sentences, no lists, markdown or emoji. Never invents amounts, dates or names; says the landlord will follow up. Never threatens. If asked to stop, says a polite goodbye.

## Acceptance criteria

- [ ] A real call to a verified phone plays the greeting and holds a natural English conversation.
- [ ] Replies start in about a second.
- [ ] Talking over the agent stops it, and it answers the new question.
- [ ] The `interactions` row goes `queued` → `in_progress` → `completed`.
- [ ] Calls outside 9 AM–8 PM IST, or to a paused or archived tenant, are refused before dialing.
- [ ] Requests without a valid Twilio signature are rejected.
- [ ] `npm run lint`, `npm run test` and `npm run build` pass.

## Verification

1. `npm run test`: calling-hours and tenant checks, TwiML escaping, the relay session (streaming, interrupt, abort on new prompt, fallback line, 5-minute cap, bad setup), signature checks and status mapping.
2. With keys: `npm run tunnel`, `npm run dev`, then `npm run call -- <tenant-id>` to your own verified number; talk for 1–2 minutes, interrupt it, hang up, and check the row in Supabase.

## Open questions

None.

## Changelog

- 2026-12-06: Written and approved.
- 2026-12-06: Built. Tests cover calling hours and tenant checks, TwiML, status mapping, the relay session (streaming, interrupts, abort on a new prompt, fallback line, time cap, bad setup), and signature checks on the webhook and the WebSocket. Waiting on keys for the real-phone acceptance call.
- 2026-12-06: Switched the agent from Claude to Google Gemini (`gemini-3.5-flash-lite`, minimal thinking) over plain `fetch`; removed `@anthropic-ai/sdk`. Env: `GEMINI_API_KEY`, `GEMINI_MODEL` replace `ANTHROPIC_*`. Live check through the real relay session: AI disclosure, no invented amounts, polite goodbye, 0.5–1.1 s to first word. ngrok static domain verified end to end.
- 2026-12-06: Live testing. Trial accounts reject inline TwiML, so calls now use a signed `/twilio/twiml` URL. End-to-end run through ngrok with real Supabase and Gemini, with a script signing requests as Twilio: 14/14 checks (signed and unsigned TwiML and WebSocket, setup → in_progress, AI disclosure, no invented amounts, interrupt, goodbye, hang-up → completed, status callbacks, mismatched call SID refused); 0.7–1.0 s to first word through the tunnel. Call command refusals checked live (unknown tenant, paused tenant, Twilio rejection). Still needed: a Twilio trial number and a verified recipient for the real phone call.
- 2026-12-07: Trial accounts fetch the TwiML (and may open the relay WebSocket) without an `X-Twilio-Signature`. Unsigned requests are now accepted only for a queued call Kiraya placed, with a matching call SID, that Twilio's API confirms is live on our account (`src/call-verify.ts`); signed requests are still checked as before. Real calls reached the TwiML step, but Twilio never opened the relay WebSocket: Conversation Relay isn't available on this free trial account. **Real-phone acceptance is on hold** until Conversation Relay is enabled (account upgrade or the AI features addendum); everything up to that point is verified.
- 2026-12-08: Phase 6 changed the voice to Google `en-IN-Chirp3-HD-Aoede` (`ttsProvider` Google) and added a slow-reply filler, a 10 s reply timeout and a one-time retry on HTTP 429. Calls now also refuse tenants whose month is Needs check. See [06-tenant-context.md](06-tenant-context.md).
- 2026-12-16: Long pauses on real calls traced to Gemini: on our free-tier key each model took 4-15 s to start at random times, while the network took under 0.1 s. Calls now ask `GEMINI_MODEL` and `gemini-3.1-flash-lite` at once and use whichever starts first (`SECOND_MODEL`). The voice server logs how long each reply took to start. `gemini-3-flash-preview` and `gemini-2.5-flash-lite` were steadier but have small free daily limits.
