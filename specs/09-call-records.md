# 09: Call records

**Status:** Approved
**Depends on:** [02-database.md](02-database.md), [05-voice-call.md](05-voice-call.md), [07-agent-tools.md](07-agent-tools.md), [08-multilingual.md](08-multilingual.md)

## Goal

Every call can be reviewed on the tenant page: what was said, what came of it, a short summary, and the recording. The landlord can trust what the AI did without having been on the call.

## Scope

- Save the transcript of every connected call.
- Record the call through Twilio and keep the recording's SID.
- After the call, write a short English summary with Gemini.
- Show each call's outcome from the database rows it created (promise, payment claim, issue, contact paused).
- Tenant page: a **Calls** list, plus a call detail page with the transcript, outcome and an audio player.
- A dashboard route that streams a recording to the signed-in landlord only.

## Out of scope

| Item | Phase |
| --- | --- |
| WhatsApp message history | 10 |
| Automatic deletion of old recordings (a daily job) | 12 |
| Alerts when a call creates a dispute or claim; live updates of the call list | 13 |
| Voicemail detection | 14 |
| Search across calls, exports | not planned |

## Decisions

| Decision | Reason |
| --- | --- |
| **The transcript comes from the session's own history, not from Twilio.** It's saved to `interactions.transcript` as `[{role: "tenant" \| "agent" \| "tool", text, lang?, at}]` when the call ends. Tool calls are listed with a short result ("Promise saved: ₹7,000 by Friday 11 December"). The agent's turns are what the tenant actually heard (trimmed on interrupt, phase 5). | We already have every turn, in order, with the language. No extra Twilio product or cost. Matches the column described in phase 2. |
| **The outcome isn't decided by the AI.** It's read from the rows linked to the call by `interaction_id`: promises, issues (claim, dispute, repair, complaint, other), and the "contact paused" issue. | The database is the truth. The summary is a convenience; the outcome chips are the record. |
| **Summary: one Gemini call after the call ends,** non-streaming, in English, 1–3 sentences, about only what was said. It's given the transcript and the saved outcomes, and told not to add amounts or dates beyond them. It's saved to `interactions.summary`. If it fails (after the usual single 429/503 retry), the summary stays empty and the page shows the transcript. | The landlord reads in English. Short and grounded. A missing summary loses nothing because the transcript is there. |
| **The summary calls the tenant "the tenant", never he or she.** | Simulated summaries guessed a gender from the conversation. Same rule as the call itself. |
| **The summary is written by the voice server when the WebSocket closes,** after `finish`. It's best-effort: if the server restarts mid-way, that call has no summary. | Simple. No queue needed at this scale. |
| **Recording: `record: true` on `calls.create`.** No recording webhook: the first time a recording is played, the dashboard looks it up at Twilio by the call's SID (`Recordings.json?CallSid=`) and saves `recording_sid`. | Twilio-only (CLAUDE.md). The recording stays at Twilio; we store only the SID. Changed while building: this is less code than a webhook route, and it avoids the trial account's unsigned webhooks. |
| **The AI says the call is recorded,** in its intro line: "यह call record हो रही है।" / "This call is recorded." Approved on 2026-12-08. | DPDP: tenants should be told their voice is being recorded. It costs one short sentence. |
| **Playback: dashboard route `GET /api/recordings/[interactionId]`.** It checks the landlord is signed in, reads the interaction through RLS, fetches the MP3 from Twilio with the account credentials, and streams it back, passing `Range` through so seeking works. It's never cached publicly, and there is no Twilio URL in the browser. | Phase 2 rule: "the audio is fetched through the server, never a public URL." |
| **The dashboard gets `TWILIO_ACCOUNT_SID` and `TWILIO_AUTH_TOKEN` as server-only env vars** (not `NEXT_PUBLIC_`). | Needed to fetch recordings. It's the same account, so nothing new to sign up for. The voice server could proxy instead, but that would need a new dashboard-to-voice auth scheme, which is more code than it saves. |
| **Recordings are kept 90 days, then deleted** at Twilio (job in phase 12). Transcripts and summaries stay. Approved on 2026-12-08. | Less personal data kept (DPDP). The transcript covers most review needs. Twilio storage is cheap but not free. |
| **The opening language is saved when the call is created** (the tenant's language, not always `en` as now). `finish` overwrites it with the language most of the call was in (phase 8). | Fixes a phase 5 leftover, so calls that never connect show the right language too. |
| **Rent status needs no new code.** Tools already update it through the phase 2 triggers (phase 7), and the call page shows the status the call led to via its outcome rows. | Keeps one source of status rules. |

## Details

### Transcript entry

```json
{ "role": "tenant", "text": "मैं Friday तक दे दूंगा।", "lang": "hi-IN", "at": "2026-12-08T06:12:31Z" }
{ "role": "tool", "text": "Promise saved: ₹16,000 by Friday, 11 December", "at": "…" }
{ "role": "agent", "text": "ठीक है, Friday 11 December तक ₹16,000, मैंने note कर लिया।", "lang": "hi-IN", "at": "…" }
```

The greeting is the first agent entry. Fillers and fixed lines are included, since the tenant heard them.

### Voice server (`apps/voice/src`)

| File | Change |
| --- | --- |
| `relay-session.ts` | Time-stamp each turn; build the transcript at close; pass it to `store.finish`; then call `summarize` |
| `call-store.ts` | `finish` saves the transcript; `saveSummary` |
| `tools.ts` | Each result has a landlord-facing `note` for the transcript |
| `summary.ts` (new) | `summarizeCall(transcript, outcomes)`: one Gemini request, a plain-text reply, trimmed to 500 characters |
| `calls.ts` | `record: true`; saves the opening language |
| `server.ts` | Passes the greeting and `summarize` to the session |
| `call-context.ts` | The intro example says the call is recorded (if approved) |

### Dashboard

| Path | What |
| --- | --- |
| `tenants/[id]` | **Calls** section: the last 10 calls with date and time, status (Completed / No answer / Busy / Failed), duration, language, summary (2 lines), and outcome chips. Each one links to the detail page. |
| `tenants/[id]/calls/[callId]` | Summary, outcome chips (with links to the open promise or issues), an audio player (if there's a recording), and the transcript as chat bubbles (tenant left, agent right, tool results as small grey lines). Hindi in Devanagari. Mobile-first. |
| `api/recordings/[interactionId]` | Streams the recording (see above). 404 if there's no recording or the call isn't the landlord's. |

## Acceptance criteria

- [ ] After a connected call, the tenant page lists it with status, duration, language and summary.
- [ ] The call page shows the full transcript in order, including tool results, and Hindi turns in Devanagari.
- [ ] Outcome chips match the rows the call created (promise, claim, issue, pause).
- [ ] The summary mentions no amount or date that isn't in the transcript or outcomes.
- [ ] The recording plays and seeks on a phone browser, and only for a signed-in landlord. A signed-out request gets 401/404, and no Twilio URL is exposed.
- [ ] Unanswered, busy and failed calls appear with their status and no transcript.
- [ ] Works on a 360px-wide screen.
- [ ] `npm run lint`, `npm run test` and `npm run build` pass.

## Verification

1. `npm run test`:
   - building the transcript from history (interrupts, tools, fixed lines, languages)
   - the summary prompt and its failure path
   - the recording helpers (lookup by call SID, Range passed through, private caching, 404 on a bad SID or Twilio error without passing on Twilio's reply), using a fake fetch
   - outcome chips from rows
2. **Simulated calls** (as in phases 7 and 8) run through the real `finish` and summary. Then check the transcript, summary and outcome on the call page in the dashboard (run locally) at 360px wide.
3. **Real phone call**, once Conversation Relay is available: the recording plays from the dashboard. Recording on a trial account may also need checking, because trial accounts reject some `calls.create` options.

## Open questions

- None. Both were approved on 2026-12-08 (recording notice in the intro, 90-day retention), along with putting the Twilio keys in the dashboard's server-only env.

## Changelog

- 2026-12-08: Drafted and approved.
- 2026-12-08: Built. Transcript built in `RelaySession` from what was actually spoken and heard (greeting, fillers, tool notes, trimmed on interrupt) and saved by `finish`. Summary in `summary.ts`. `record: true` on calls. Dashboard recording route with lookup by call SID. Calls list on the tenant page, and a call page with summary, outcome chips, audio and transcript. Simulated calls through the real `finish` and summary (Hindi promise, Hinglish payment claim, Hindi→English promise): complete, ordered transcripts in Devanagari and English, the recording notice spoken, and summaries with no invented amounts or dates. The summary is now told not to use he or she after it guessed. Not yet checked: the call pages on a phone screen (the dev server wasn't running), and real recording playback (needs a real call; recording on the trial account isn't confirmed).
