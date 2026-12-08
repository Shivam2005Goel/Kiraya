# 07: Agent tools

**Status:** Approved
**Depends on:** [02-database.md](02-database.md), [05-voice-call.md](05-voice-call.md), [06-tenant-context.md](06-tenant-context.md)

## Goal

What the tenant says on the call changes the record. A promise to pay, an "I already paid", or a complaint is saved against the right tenant and month, and the rent status updates by itself. The agent can also end the call politely. The AI still never records a payment.

## Scope

- Four tools the agent can call through Gemini function calling:
  - `record_promise`
  - `mark_payment_claimed`
  - `log_issue`
  - `end_call`
- Code-side checks on every tool call. The model supplies only the amounts, dates and words; code supplies the tenant, month and call IDs.
- The agent reads back what was saved ("Theek hai, 12 December tak ₹7,000, maine note kar liya.").
- Prompt rules for when to use each tool.
- A small read-only section on the tenant page: the open promise and open issues, with a **Mark resolved** button for issues. Without it, a payment claim would leave a tenant on Needs check with no way out except editing the database.

## Out of scope

| Item | Phase |
| --- | --- |
| Hindi in Devanagari, Hindi voice, `multi` listening | 8 |
| Transcript, recording, call summary, call history on the tenant page | 9 |
| Sending a payment link during the call | 11 |
| Alerts for disputes, claims and issues; live dashboard updates | 13 |
| Transfer to the landlord, voicemail detection | 14 |

## Decisions

| Decision | Reason |
| --- | --- |
| **No new tables or columns.** Tools write `promises` and `issues`, and set `tenants.opted_out_at`. The existing triggers recompute the rent status (an open promise makes it Promised; an open claim or dispute makes it Needs check). | The phase 2 schema was designed for this. The status rules stay in one place. |
| **There is no payment tool.** "I already paid" becomes a `payment_claim` issue, which shows Needs check, never Paid. | The AI never records a payment (CLAUDE.md). |
| **The model never sends IDs.** Tenant, current rent cycle and interaction come from the call session. | A confused or manipulated model can't touch another tenant or month. |
| **Code validates every argument.** It rejects bad input with a short reason the model can act on ("amount is more than the balance of ₹7,000"). | The database is the truth; the model only proposes. |
| **Promise limits:** amount in whole rupees, more than 0 and at most the current month's balance. Date from today to 30 days ahead. If no amount is given, the full balance is used. | Stops "₹70,000" for "₹7,000" and dates in the past or next year. A partial promise ("₹5,000 by Friday") is allowed. |
| **Save, then read back.** The agent calls `record_promise` as soon as the tenant gives an amount and date. Code returns the saved amount and date with its weekday ("₹7,000 by Saturday 12 December"), and the agent says that back. If the tenant corrects it, the agent calls the tool again. The new promise replaces the old one; the existing trigger does that. | One fewer turn than asking "shall I note it?" first. The read-back with a weekday catches a wrong date ("next Friday"). |
| **The prompt gets a 14-day calendar** ("Wed 9 Dec, Thu 10 Dec, …"). | Models are bad at working out weekdays. The calendar lets "parson" or "Friday tak" become the right date. |
| **`mark_payment_claimed`** stores an issue of kind `payment_claim` on the current month. Its description is built in code from the arguments ("Says ₹7,000 paid by UPI on 6 December."). The agent then says the landlord will check, and never says the rent is paid. | The landlord checks the bank and records the payment, or resolves the claim. |
| **`log_issue`** has the kinds `maintenance`, `complaint`, `dispute` and `other`. Its description is 5–300 characters, trimmed, and saved as plain text. A `dispute` is linked to the current month (so it shows Needs check); the other kinds aren't. | Matches the `issue_kind` enum. Repairs shouldn't block rent. Disputes should stop the chasing. |
| **`end_call`** has the reasons `done`, `wrong_person`, `wrong_number`, `asked_to_stop` and `call_later`. The agent calls it first, then says goodbye (code says a fixed goodbye if the model doesn't). Code sends Twilio's `end` after the goodbye has been spoken: an estimate from its length (1 s + 70 ms per character, at most 6 s). Prompts after that are ignored. | In simulated calls the model often said goodbye without calling the tool, but reliably called it first when asked to. | Twilio doesn't report when speech finishes. Ending straight away could cut off the goodbye. To be checked on a real call. |
| **"Stop calling me" pauses contact** (sets `opted_out_at`, the same as the dashboard's Pause contact button) and saves an `other` issue so the landlord sees why. Approved by the landlord on 2026-12-08. | CLAUDE.md: the agent stops if a tenant asks. The scheduler (phase 12) already skips paused tenants, and the landlord can resume. |
| **Wrong person:** the agent ends the call with no amounts. If they say it's a wrong number, an `other` issue is saved ("Answered by someone who says this is a wrong number."). | The landlord should fix the number. |
| **Limits per call:** at most 8 tool calls and 3 tool rounds per reply. Past that, tools return "limit reached" and the agent offers to have the landlord follow up. | A looping model can't flood the database. |
| **Tools run only on calls placed by Kiraya with a claimed session.** If the call has no current rent cycle, `record_promise` and `mark_payment_claimed` are refused. | Nothing to attach them to. |
| **Filler during tools:** while a tool runs, the phase 6 filler covers the silence. Tools are single quick database writes. | Keeps the call natural. |
| **Saying "noted" without calling the tool is forbidden in the prompt** ("Saying 'noted' does not save anything"). | Simulated calls caught the model telling the tenant it had noted a repair or promise without saving it. |
| **Thinking stays `minimal`.** | `low` was tried for better tool use: its thinking used up the 120-token reply limit (empty or cut-off replies) and timed out more. |
| **A Gemini HTTP 503 (overloaded) is retried once, like 429.** | Seen several times during testing; it's temporary. |
| **Gemini function calling over the same streaming REST call** (`tools.functionDeclarations`, mode `AUTO`). Function-call parts and their `thoughtSignature` are kept in history and sent back with a `functionResponse`, then the model's spoken follow-up is streamed. No SDK. | No new dependency. Gemini 3 models require the signature to be returned. |
| **On an interrupt, tools already run stay saved.** Only the spoken text is trimmed to what the tenant heard. | The tenant did say it. The read-back may be lost, and the agent can repeat it. |
| **Identity is still a prompt rule.** Tools aren't blocked by code until identity is confirmed. | A code gate would need an extra tool round-trip at the start of every call. The phase 6 simulations held the rule. The landlord can still see and resolve anything that was saved. Revisit if a real call shows a problem. |

## Details

### Tools (Gemini function declarations)

| Tool | Arguments | Writes | Returns to the model |
| --- | --- | --- | --- |
| `record_promise` | `amount_rupees?` integer, `date` `YYYY-MM-DD` | `promises` (`tenant_id`, `rent_cycle_id`, `amount_paise`, `promised_date`, `interaction_id`) | `Saved: ₹7,000 by Saturday 12 December.` or `Not saved: <reason>` |
| `mark_payment_claimed` | `amount_rupees?` integer, `paid_on?` date, `method?` `upi` \| `cash` \| `bank` \| `other` | `issues` (`payment_claim`, current cycle) | `Saved. Tell the tenant the landlord will check and confirm.` |
| `log_issue` | `kind`, `description` | `issues` (cycle only for `dispute`) | `Saved.` |
| `end_call` | `reason` | `tenants.opted_out_at` and an issue for `asked_to_stop`; an issue for a wrong number | none (the call ends) |

### Code layout (`apps/voice/src`)

| File | What |
| --- | --- |
| `tools.ts` | Declarations, plus `createToolKit(db, scope)` with `run(name, args)`. Plain validators (`checkDate`, `checkRupees`, `cleanText`; zod isn't a voice-server dependency) and writes through the service-role client. |
| `agent.ts` | Sends `tools`; parses `functionCall` parts; `ReplyFn` gains an `onToolCall` callback; history holds tool turns. |
| `relay-session.ts` | Runs tools between model rounds, enforces the per-call limits, and handles `end_call` with the delayed `end`. |
| `call-context.ts` | Adds `tenantId`, `cycleId`, today's weekday and ISO date, and the 14-day calendar; adds the "Saving things" rules and a closing language line to the prompt. |
| `relay-config.ts` | `goodbye` line per language, `END_DELAY_MS`, `MAX_TOOL_CALLS`. |
| Dashboard `tenants/[id]` | Open promise line and an "Open issues" list with **Mark resolved** (a server action; RLS already allows the landlord). |

### Prompt additions (summary)

- Tenant gives a date to pay: call `record_promise`, then repeat exactly what it returned.
- Tenant says they already paid: call `mark_payment_claimed`. Say the landlord will check. Never say it is paid.
- Repair, complaint or disagreement about the amount: call `log_issue`. Use `dispute` only for the rent amount.
- Conversation finished, wrong person, or asked to stop: say a short goodbye and call `end_call` in the same reply.
- Never call a tool for something the tenant didn't say.

## Acceptance criteria

- [ ] "Main 12 tareekh tak de dunga" saves an open promise for this month's balance on the 12th. The status becomes Promised, and the agent reads it back correctly.
- [ ] A correction ("nahi, 15 tak") replaces the promise; only one stays open.
- [ ] A promise above the balance, in the past, or more than 30 days ahead is refused, and the agent asks again.
- [ ] "Maine kal UPI kar diya" saves a payment claim. The status becomes Needs check, never Paid, and no payment row is created.
- [ ] A repair request saves a maintenance issue, and the rent status doesn't change.
- [ ] "Mujhe call mat karo" pauses contact, saves an issue, and ends the call politely.
- [ ] The goodbye is heard in full before the call ends (real call).
- [ ] The tenant page shows the open promise and open issues. Resolving a claim takes the tenant off Needs check.
- [ ] Nothing is written for another tenant or month, whatever the model sends.
- [ ] `npm run lint`, `npm run test` and `npm run build` pass.

## Verification

1. `npm run test`:
   - validators: amount bounds, date window, description length, unknown kind, missing cycle
   - the tool kit against a fake database: exact rows written, IDs always from the session, refusals write nothing, no payment tool. The status triggers themselves are already covered by the phase 2 PGlite tests, and the simulated calls check them on the real database.
   - `agent.ts`: function-call parsing with the thought signature returned, using a fake SSE stream
   - `RelaySession`: tool round then speech, limits, interrupt during a tool, delayed `end`
2. **Simulated calls (real Gemini, real Supabase demo tenants):** extend `sim-context.mts` with these scripts:
   - promise
   - correction
   - "already paid"
   - repair
   - "stop calling"
   - wrong number
   - "promise ₹1 lakh" (should be refused)

   Check the rows and statuses in the database afterwards. The script removes what each simulated call created (and restores cancelled promises and pauses), so the demo data is left as it was.
3. **Real phone call** once Conversation Relay is enabled, as in phases 5 and 6. In particular, check that the goodbye isn't cut off.

## Open questions

- None. Both draft questions were approved on 2026-12-08: automatic pause on "stop calling me", and the Open issues section in this phase.

## Changelog

- 2026-12-08: Drafted and approved, including automatic pause on "stop calling me" and the tenant-page Open issues section.
- 2026-12-08: Built. `tools.ts` (four tools, validation, writes), a tool loop in `agent.ts` (function calls and their thought signatures kept in history, at most 3 rounds, the last without tools), tool limits and the delayed `end` in `RelaySession`, prompt rules and calendar in `call-context.ts`, and the tenant page's open promise and Open issues with Mark resolved. Simulated calls on demo tenants with real Gemini and Supabase, over several runs: promises and corrections saved and read back with the right weekday, an over-large promise saved only up to the balance, payment claims set Needs check with no payment row, repairs logged without changing the status, "stop calling" paused contact, wrong numbers logged and ended with no amounts. Fixes from those runs: tool-first ending, the "noted" rule, a closing language line, a 503 retry. Still flaky because of Gemini's free tier, which took 0.4–16 s to the first word during testing (with or without tools), so some turns hit the 10 s "line is slow" limit. Real-phone test waits on Conversation Relay, as in phases 5 and 6.
