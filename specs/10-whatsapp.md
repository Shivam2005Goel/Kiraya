# 10: WhatsApp

**Status:** Approved 2026-12-08. Built; Sandbox test from a real phone pending.
**Depends on:** [02-database.md](02-database.md), [06-tenant-context.md](06-tenant-context.md), [07-agent-tools.md](07-agent-tools.md), [08-multilingual.md](08-multilingual.md), [09-call-records.md](09-call-records.md)

## Goal

Tenants get rent reminders on WhatsApp, and when they reply ("kal de dunga", "maine bhej diya", "tap leak ho raha hai") the AI answers and updates their record, the same way it does on a call. The landlord sees the conversation and can send a reminder from the tenant page.

## Scope

- Reminder messages in Hindi and English, for the four reminder moments (before due, due today, overdue, promise follow-up).
- Sending through Twilio's WhatsApp **Sandbox** first.
- A **Send reminder** button on the tenant page, with a preview.
- Incoming WhatsApp messages: matched to the tenant, answered by the AI agent with the same tools as calls, all in the database.
- Delivery status for outgoing messages.
- A **Messages** section on the tenant page showing the WhatsApp conversation.
- "STOP" pauses contact.

## Out of scope

| Item | Phase |
| --- | --- |
| Payment links in messages | 11 |
| Sending reminders automatically on schedule, and the one-per-day limit | 12 |
| Alerts to the landlord for new messages | 13 |
| Production WhatsApp sender, Meta-approved templates, sending outside the 24-hour window | 15 |
| Viewing photos or PDFs tenants send (for example payment screenshots) | open question 2 |
| Voice notes (transcribing them) | not planned; the AI asks the tenant to type |

## Twilio facts this depends on (checked 2026-12-08)

- **Sandbox:** each recipient must first send `join <code>` to `+14155238886`. The join lasts **3 days**, then they must join again. Messages to anyone who hasn't joined fail (error 63015). The Sandbox sends at most one message every 3 seconds.
- **24-hour window:** a message from the user opens a 24-hour window, counted from their last message. Inside it, free text can be sent. Outside it, only approved templates can be sent. The Sandbox has only three fixed templates (appointment, order, verification code), none of which fit rent, and custom templates can't be used there.
- **Production** needs a WhatsApp Business sender, a Messaging Service, and Meta-approved templates sent with `contentSid` and `contentVariables`.
- **Incoming webhook:** form-encoded, with `From` (`whatsapp:+91…`), `Body`, `NumMedia`, `MediaContentType0`, `ProfileName`, `WaId` and `MessageSid`. It's signed like other Twilio webhooks, and Twilio expects TwiML back.
- **Outgoing status:** `queued`, `sent`, `delivered`, `read`, `failed`.

## Decisions

| Decision | Reason |
| --- | --- |
| **Phase 10 sends free-text reminders, which in the Sandbox only arrive inside the tenant's 24-hour window.** For testing, you join the Sandbox from your phone and send any message first. If a send fails because the window is closed (error 63016) or the number hasn't joined (error 63015), that's shown on the message ("Not delivered: tenant hasn't messaged in 24 hours"). | That's all the Sandbox allows. The reminder texts are written in the shape of a template (fixed text plus variables), so phase 15 can submit them to Meta unchanged. |
| **Reminder text is built in code** (`packages/shared`), from the same facts as calls: first name, month, balance, due date, open promise. The AI doesn't write reminders. | Reminders are about money, so the amounts must be exact. Shared by the dashboard button now and the scheduler in phase 12. |
| **Four kinds, chosen in code from the rent cycle:** `before_due` (up to 3 days before), `due_today`, `overdue`, `promise_followup` (the day after a broken promise). | Matches the phase 12 reminder ladder. |
| **Every reminder says who is writing:** it's signed "— Kiran, Sharma जी की AI assistant (Kiraya)", followed by "Reply STOP to stop messages" / "मैसेज बंद करने के लिए STOP लिखें". | Honest (CLAUDE.md) and a clear way to opt out. |
| **Hindi reminders are in Devanagari** with English words kept, as on calls; English tenants get English. | CLAUDE.md. Hinglish tenants get the Hindi version. |
| **Example reminder (overdue, Hindi):** "नमस्ते रवि जी, Flat 2B का December का rent ₹7,000 अभी बाकी है (due 10 December)। कृपया जल्दी भेज दीजिए। अगर आप भेज चुके हैं या थोड़ा time चाहिए, तो यहीं reply करें। — Kiran, Sharma जी की AI assistant (Kiraya). मैसेज बंद करने के लिए STOP लिखें।" | Short, polite, no threats. |
| **The Send reminder button sends from the dashboard** (server action, Twilio REST with `fetch`, using the Twilio keys added in phase 9). It shows a preview first. It's disabled for demo, archived and paused tenants, outside 9 AM–8 PM IST, and when nothing is due. | CLAUDE.md: the landlord can trigger reminders manually. No dashboard-to-voice-server auth is needed. |
| **Incoming messages go to the voice server:** `POST /twilio/whatsapp`, Twilio signature checked. It answers an empty `<Response/>` straight away and replies through the REST API once the AI is done. | Gemini can take over 10 s. Twilio's webhook shouldn't wait for it. |
| **The tenant is matched by phone number** (`From` normalised to E.164) among active, non-demo tenants. **Unknown numbers get no reply** and are only logged. Sandbox `join …` messages are ignored. | We don't talk about rent with strangers. |
| **No identity check on WhatsApp.** A message from the tenant's saved number counts as the tenant. | It's their own WhatsApp account. On a call anyone can pick up the phone; here it's the account holder. |
| **"STOP" (and "stop", "बंद करो", "band karo") is handled in code, not by the AI:** contact is paused (as with the dashboard button), an issue is logged, and one confirmation is sent. | Opt-out must always work, whatever the model does. |
| **AI replies use the same Gemini agent and tools as calls** (`record_promise`, `mark_payment_claimed`, `log_issue`), plus `stop_contact` instead of `end_call`. The prompt is a WhatsApp version: no identity check, replies 1–3 short sentences, no fillers. | One agent, one set of rules, and the same validation in code. |
| **The AI's first reply in a 24-hour conversation ends with "— Kiran (AI assistant)"**, added by code. | The disclosure is guaranteed without repeating it on every message. |
| **Reply language follows the tenant's message:** Devanagari if they write Devanagari, Roman Hinglish if they write Roman Hinglish ("kal de dunga"), English if they write English. This applies to WhatsApp replies only; reminders and calls keep Devanagari for Hindi. | On WhatsApp people write the way they like. Decided 2026-12-08 (was open question 1). |
| **Context for the AI:** the call facts (phase 6) plus the last 10 WhatsApp messages from the past 7 days and the last call's summary. | It knows what was already said, for example "as I told you on the call…". |
| **Paused tenants still get an answer when they message first, but get no reminders.** | They reached out; ignoring them would be rude. Pausing stops us starting contact. |
| **Photos and PDFs:** the AI is told "[The tenant sent an image]" and says the landlord will check. An issue is logged ("Sent an image on WhatsApp"); if the text says it's a payment, the AI's `mark_payment_claimed` covers that. The file itself isn't saved yet (open question 2). **Voice notes:** the AI asks them to type, or says the landlord will call. | No new storage in this phase. |
| **Limits:** at most 10 AI replies per tenant per IST day. Messages from one tenant are handled one at a time, in order. | Protects the free Gemini quota and stops loops (for example with an auto-reply bot). |
| **Every message is an `interactions` row** (`channel = whatsapp`, direction, `body`, `twilio_sid` = MessageSid, language). Outgoing status comes from `POST /twilio/message-status` (signature checked): `sent`, `delivered` and `read` → `completed`; `failed` and `undelivered` → `failed`, with Twilio's error code turned into a plain reason in `summary`. | Uses the existing table; no migration. |

## Details

### Code

| Where | What |
| --- | --- |
| `packages/shared/src/names.ts` | `cleanName`, `hindiName` (moved from the voice server so reminders can use them) |
| `packages/shared/src/reminders.ts` | `reminderKind(cycle, promise, today)`, `buildReminder(kind, facts, language)` |
| `packages/shared/src/whatsapp.ts` | `sendWhatsApp(creds, to, body, statusCallback)` (Twilio REST with `fetch`; no SDK in the dashboard), `whatsappErrorReason(code)` |
| `apps/voice/src/whatsapp-store.ts` | The database side of the handler |
| `apps/voice/src/whatsapp.ts` | `POST /twilio/whatsapp`, `POST /twilio/message-status`, a per-tenant queue, STOP handling, the AI reply |
| `apps/voice/src/call-context.ts` | `buildWhatsAppPrompt(ctx, recent)` |
| `apps/voice/src/tools.ts` | `stop_contact` tool; a WhatsApp tool set |
| Dashboard `lib/reminder.ts` | `reminderFor` (checks and text, tested) and `loadReminder`; used by the preview and again by the send action, so the text is never taken from the browser |
| Dashboard `tenants/[id]` | **Messages** section (chat bubbles, delivery status) and the **Send reminder** button (drawer with preview and Send) |

### Testing in the Sandbox

1. In the Twilio Console (**legacy** Console, where the Sandbox lives), note the join code and set the Sandbox's incoming webhook to `https://<tunnel>/twilio/whatsapp`.
2. From your phone, send `join <code>` to +1 415 523 8886, then "hi".
3. Run `npm run dev` and `npm run tunnel`. Send a reminder to your own tenant from the dashboard, then reply in Hindi, Hinglish and English.

## Acceptance criteria

- [ ] Send reminder delivers a correct reminder (amounts, dates, AI signature, STOP line) to a Sandbox-joined phone, in the tenant's language.
- [ ] The button is disabled for demo, archived and paused tenants, outside 9 AM–8 PM IST, and when nothing is due.
- [ ] A reply "15 तक दे दूंगा" saves a promise and the AI confirms it. "Already paid" saves a claim. A repair is logged.
- [ ] STOP pauses contact and is confirmed, without the AI.
- [ ] Messages from unknown numbers get no reply.
- [ ] The tenant page shows the conversation with delivery status, and a failed send shows a plain reason.
- [ ] Webhooks with a bad signature are rejected.
- [ ] `npm run lint`, `npm run test` and `npm run build` pass.

## Verification

1. `npm run test`:
   - reminder kind and text for each kind and language
   - the send request (fake fetch)
   - error-code reasons
   - webhook signature, tenant matching, STOP, `join` ignored, unknown number, media, the daily limit and per-tenant ordering
   - the WhatsApp prompt
   - status mapping
2. **Simulated conversations** (real Gemini, demo tenants, no Twilio): promise, claim, repair, Roman Hinglish and an image, checking the database rows, as in phases 7–9.
3. **Real Sandbox test** from your phone (steps above). Unlike Conversation Relay, the Sandbox is available on trial accounts (100 free WhatsApp messages), so this phase can be accepted for real.

## Decisions after review

1. Roman Hinglish gets Roman Hinglish back, on WhatsApp only (see Decisions).
2. Photos and PDFs aren't saved; the landlord sees "Sent an image on WhatsApp" as an issue. Saving them is for phase 11.
3. Unknown numbers are ignored silently and only logged.

## Notes from the build

- The dashboard needs `TWILIO_WHATSAPP_FROM` and `PUBLIC_VOICE_URL` too (both already in `.env.local`; add them on Vercel in phase 15).
- If Gemini fails, the tenant gets a fixed polite line ("Sorry, I can't reply right now. Your landlord will get back to you."), in Hindi or English.
- Twilio retries a webhook it thinks failed; the unique `twilio_sid` on `interactions` stops a message being answered twice.

## Changelog

- 2026-12-08: Drafted. Twilio WhatsApp facts checked against the Sandbox, key-concepts, templates and webhook docs.
- 2026-12-08: Approved with the three recommendations and built.
