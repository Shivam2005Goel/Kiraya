# 05: Voice call (English)

**Status:** Approved
**Depends on:** [01-setup.md](01-setup.md), [02-database.md](02-database.md)

## Goal

Kiraya can phone a tenant and hold a natural English conversation: it hears the tenant through Twilio Conversation Relay, replies with streamed Claude text spoken by a Twilio voice, and stops talking the moment the tenant talks over it.

## Scope

- Starting an outbound call to a tenant, with safety checks.
- The Conversation Relay WebSocket: setup, prompts, interruptions, end.
- Streamed Claude replies, sent to Twilio token by token.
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
| **Inline TwiML** on `calls.create`, with `<Parameter name="interactionId">` | No TwiML webhook to host or sign; the WebSocket learns which call it is from `setup`. |
| **Deepgram `nova-3-general`, `en-IN`; ElevenLabs voice `mCQMfsqGDT6IDkEKR20a`** (Twilio's default Indian-English voice) | Twilio-provided listening and speaking. Phase 8 moves to `multi` and Hindi voices. Settings live in `apps/voice/src/relay-config.ts`. |
| **The welcome greeting says it is the landlord's AI assistant** | Disclosure from the first second, before the model says anything. |
| **Model `ANTHROPIC_MODEL` (default `claude-sonnet-5-5`), thinking off (`between_tools`), effort `low`, max 300 tokens, streamed** | Lowest time to first word; replies are 1–2 short sentences. |
| **Server-side refusal fallback** (`fallbacks: "default"`); if the reply still fails or errors, one fixed polite line is spoken | The call never goes silent or says something made up. |
| **Interrupt = abort the stream and keep only what was heard** (`utteranceUntilInterrupt`) | The model's memory matches what the tenant actually heard. A new prompt during a reply also aborts it. |
| **5-minute cap,** then the server ends the call | A call can't run away (cost, tenant's time). |
| **Every Twilio request is signature-checked** (`X-Twilio-Signature`, auth token, public URL), including the WebSocket handshake | Only Twilio can drive calls or change call records. |
| **`setup` must match a `queued` call row whose `twilio_sid` is this call's SID** (or not saved yet, when the tenant answers before the SID write lands; it is saved then) | A leaked or replayed interaction ID can't attach to another call, and a claimed call can't be claimed again. |
| **Logs carry only interaction ID and call SID** | No phone numbers or speech in logs (DPDP). |

## Details

### Starting a call (`apps/voice/src/calls.ts`, CLI `apps/voice/src/call-cli.ts`)

1. Load the tenant and any active call. Run `checkCallAllowed`; on failure print the reason and exit without dialing.
2. Insert `interactions` (`channel = call`, `direction = outbound`, `status = queued`, `language = en`, `rent_cycle_id` = the tenant's current-month cycle if any).
3. `calls.create({ to, from: TWILIO_PHONE_NUMBER, twiml, statusCallback: <PUBLIC_VOICE_URL>/twilio/call-status, statusCallbackEvent: [initiated, ringing, answered, completed] })`.
4. Save `twilio_sid`. If Twilio rejects the call, mark the row `failed`.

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
- 2026-12-06: Built. Tests cover calling hours and tenant checks, TwiML, status mapping, the relay session (streaming, interrupts, abort on a new prompt, fallback line, time cap, bad setup), and signature checks on the webhook and the WebSocket. Waiting on Twilio, Anthropic, Supabase and ngrok keys for the real-phone acceptance call.
