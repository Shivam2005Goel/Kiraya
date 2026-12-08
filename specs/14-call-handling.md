# 14: Call handling

**Status:** Approved 2026-12-08 (the landlord asked for all remaining phases to be built with the recommended choices)
**Depends on:** [05-voice-call.md](05-voice-call.md) to [09-call-records.md](09-call-records.md), [12-scheduler.md](12-scheduler.md)

## Goal

Calls cope with the real world: voicemail is detected and the call retried later, a tenant who wants the landlord is put through to them, and a tenant who calls the Kiraya number back is recognised and helped.

## Scope

- Answering-machine (voicemail) detection on outbound calls, and retrying.
- Transfer to the landlord's phone during a call.
- Incoming calls: recognise the tenant by caller ID and talk to them; politely turn away unknown callers.

## Out of scope

| Item | Phase |
| --- | --- |
| Leaving voicemail messages | Not planned (see Decisions) |
| Incoming calls from unknown numbers being put through to the landlord | Not planned |
| Production numbers, Indian numbers, DLT registration | 15 (deployment), or later |

## Twilio facts this depends on (checked 2026-12-08)

- **Answering-machine detection (AMD):** `machineDetection: "Enable"` with `asyncAmd: "true"` and `asyncAmdStatusCallback` on the outbound call. The call connects at once, and the callback later gets `AnsweredBy`: `human`, `machine_start`, `fax` or `unknown`. Without async, Twilio waits about 4 seconds before connecting. AMD has its own charge; the rate isn't on the pages read.
- **Ending a relay session:** our `{type: "end", handoffData}` message ends `<ConversationRelay>`. Twilio then requests the `<Connect action>` URL with `HandoffData` and the standard call parameters. With no action, the call hangs up.
- **`<Dial>`:** `action` gets `DialCallStatus` (`completed`, `busy`, `no-answer`, `failed`, `canceled`). The default `timeout` is 30 seconds. `callerId` must be a Twilio number we own or a verified number.
- **Recording a live call:** `POST /Calls/{CallSid}/Recordings` once the call is in progress.
- Not documented: whether action callbacks are signed on trial accounts. They're handled like `/twilio/twiml`: a signature is checked if present; otherwise the call is confirmed with Twilio's API.

## Decisions

| Decision | Reason |
| --- | --- |
| **Async voicemail detection on every outbound call.** On `machine_start` or `fax`, the call is hung up at once and marked **Voicemail**. `unknown` is treated as a person. | Async keeps the greeting instant (CLAUDE.md: under 1 second). |
| **No voicemail message is left.** | A message about unpaid rent on a shared voicemail could reveal it to others. The WhatsApp reminder already covers it. |
| **Voicemail, no answer and busy are retried by the scheduler** on later days (up to 3 attempts per step, at most one call a day, as in phase 12). | Already built; voicemail now counts as not connected. |
| **Transfer: new tool `transfer_to_landlord`** (calls only). It's used when the tenant asks to speak to the landlord, or about a dispute they want to discuss with the landlord. The agent says one line ("I'm connecting you to Sharma ji now"), then the call is put through to `LANDLORD_PHONE`, with Kiraya's number as caller ID, for up to 25 seconds. The tool only exists when `LANDLORD_PHONE` is set. | CLAUDE.md: transfer to landlord. |
| **If the landlord doesn't answer,** the tenant hears one fixed line in their language ("They couldn't pick up; they'll call you back") and an issue is logged: "Asked to talk to you on a call; couldn't be put through. Please call back." | Nobody is left hanging. |
| **The transferred part of the call is recorded too** (the call recording keeps running). | One recording per call. The tenant already heard that the call is recorded. |
| **Incoming calls** (`POST /twilio/incoming`, set as the Twilio number's voice webhook): the caller is matched by phone number among active, non-demo tenants. | CLAUDE.md: inbound caller recognition. |
| **A known tenant** gets the agent, with an `inbound` interaction. The greeting says who it is, that it's an AI assistant, and that the call is recorded ("नमस्ते Ravi जी, मैं Kiran, Sharma जी की AI assistant। यह call record हो रही है। बताइए?"). No identity check: the caller ID is their saved number, as on WhatsApp. The recording starts when the call connects. Incoming calls are answered at any hour, and also for paused tenants, since they called. | They called us. |
| **An unknown number** hears a short fixed message in English and Hindi ("This number is only for rent reminders from your landlord. Please contact your landlord directly.") and the call ends. Nothing is saved. | Don't discuss rent with strangers; keep no data about them. |

## Details

| Where | What |
| --- | --- |
| `calls.ts` | AMD parameters on `calls.create` |
| `twilio.ts` | `<Connect action>` on the relay TwiML; `dialLandlordTwiml`, `sayTwiml` |
| `server.ts` | `POST /twilio/amd`, `/twilio/relay-end`, `/twilio/dial-end`, `/twilio/incoming` |
| `agent.ts`, `relay-session.ts` | A tool result can end the call as a transfer (`end: "transfer"`), sent as `handoffData.reason = "transfer"`; a setup hook starts recording on incoming calls |
| `tools.ts` | `transfer_to_landlord` |
| `call-context.ts` | `inbound` on the context: a different greeting, and no identity check in the prompt |
| `call-store.ts` | `markVoicemail(callSid)`, `createInbound(...)` |
| Env | `LANDLORD_PHONE` (optional; transfer is off without it) |

## Acceptance criteria

- [ ] A call answered by voicemail is hung up, marked Voicemail, and retried by the scheduler on a later day.
- [ ] "Can I talk to the landlord?" puts the call through to `LANDLORD_PHONE`; if nobody answers, the tenant hears the fixed line and an issue is logged.
- [ ] A tenant calling the Twilio number is greeted by name, with the AI and recording notice, and can do everything an outbound call can.
- [ ] An unknown caller hears the fixed message and nothing is saved.
- [ ] `npm run lint`, `npm run test` and `npm run build` pass.

## Verification

1. `npm run test`: AMD callback mapping; relay-end and dial-end TwiML for each case; incoming for a tenant, an unknown number and a demo tenant; signature checks; the transfer tool; the inbound greeting and prompt.
2. Real calls once Conversation Relay is available: let one go to voicemail, ask for the landlord, and call the Twilio number from your phone.

## Open questions

None.

## Changelog

- 2026-12-08: Written and approved under the landlord's go-ahead for all remaining phases.
