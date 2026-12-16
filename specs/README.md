# Kiraya specs

These specs are the **source of truth for behaviour**. Code follows the spec, not the other way round.

- Read the relevant spec before building a feature.
- If a decision changes, update the spec **in the same change** as the code, and add a line to its changelog.
- Each build phase needs a spec with status **Approved** before work on it starts (see the build plan in [`CLAUDE.md`](../CLAUDE.md#build-plan)).

## Phases

Status values: **Not written** · **Draft** (written, not yet agreed) · **Approved** (agreed; build can start) · **Done** (acceptance criteria met)

| # | Phase | Spec | Status |
| --- | --- | --- | --- |
| 1 | Setup | [01-setup.md](01-setup.md) | Approved |
| 2 | Database | [02-database.md](02-database.md) | Approved |
| 3 | Tenant management | [03-tenant-management.md](03-tenant-management.md) | Approved |
| 4 | Dashboard home | [04-dashboard-home.md](04-dashboard-home.md) | Approved |
| 5 | Voice call (English) | [05-voice-call.md](05-voice-call.md) | Built; real-phone test on hold (Conversation Relay not on trial) |
| 6 | Tenant context | [06-tenant-context.md](06-tenant-context.md) | Built; real-phone test on hold (Conversation Relay not on trial) |
| 7 | Agent tools | [07-agent-tools.md](07-agent-tools.md) | Built; real-phone test on hold (Conversation Relay not on trial) |
| 8 | Multilingual | [08-multilingual.md](08-multilingual.md) | Built; real-phone test on hold (Conversation Relay not on trial) |
| 9 | Call records | [09-call-records.md](09-call-records.md) | Built; real-phone test on hold (Conversation Relay not on trial) |
| 10 | WhatsApp | [10-whatsapp.md](10-whatsapp.md) | Built; Sandbox test from a real phone pending |
| 11 | Payments | [11-payments.md](11-payments.md) | Built; migration applied, simulated webhook passed; test-mode payment pending |
| 12 | Scheduler | [12-scheduler.md](12-scheduler.md) | Built; migration applied; a real run pending |
| 13 | Realtime and alerts | [13-realtime-alerts.md](13-realtime-alerts.md) | Built; migration applied; a live check pending |
| 14 | Call handling | [14-call-handling.md](14-call-handling.md) | Built; real-phone test on hold (Conversation Relay not on trial) |
| 15 | Hardening and deployment | [15-hardening-deployment.md](15-hardening-deployment.md) | Code done; deploy needs your accounts (checklist in spec) |
| 16 | SMS instead of WhatsApp | [16-sms.md](16-sms.md) | Built |
| 17 | Call guardrails | [17-call-guardrails.md](17-call-guardrails.md) | Built; real call pending |

Phases 1–9 form the core product.

## Spec template

Every spec uses these sections, in this order:

```markdown
# <NN> — <Phase name>

**Status:** Draft | Approved | Done
**Depends on:** <earlier specs>

## Goal
One or two sentences: what this phase delivers and why.

## Scope
What is built in this phase.

## Out of scope
What is deliberately left for later phases (name the phase).

## Decisions
Choices made, each with a one-line reason. Mark anything still open as such.

## Details
Data, flows, interfaces, env vars, prompts, etc.

## Acceptance criteria
- [ ] Testable, checkable statements.

## Verification
Exact steps to prove each criterion (commands, real calls, screens to check).

## Open questions
Anything that still needs a decision.

## Changelog
- YYYY-MM-DD: what changed.
```

## Rules every spec must respect

The full rules are in [`CLAUDE.md`](../CLAUDE.md#key-principles). In short:

- **The database is the truth.** The AI reads and writes only through tools and never invents amounts or dates.
- **Only a verified Razorpay webhook or the landlord records a payment.** The AI never does.
- **Honest and polite calls.** The agent says it is the landlord's AI assistant, calls only between 9 AM and 8 PM IST, never threatens, and stops if asked.
- **Twilio only** for calls and SMS.
- **Mobile-first.** Every screen works on a 360px-wide screen.
- **Private by default.** Verify webhook signatures, keep secrets on the server, and follow India's DPDP rules for tenant data.
- **Free or low-cost plans.** No new paid or external services without asking.

## Glossary

| Term | Meaning |
| --- | --- |
| **Tenant** | A person renting a unit. Never logs in; only receives WhatsApp messages and calls. |
| **Rent cycle** | One month's rent for one tenant: amount due, due date, amount paid so far and status. |
| **Payment** | Money received for a rent cycle. Counts only when confirmed by a verified Razorpay webhook or recorded by the landlord (cash or direct UPI). |
| **Promise** | A tenant's commitment to pay a stated amount by a stated date, recorded by the agent through a tool. |
| **Interaction** | Any contact with a tenant: WhatsApp message, call, or reply. Calls include summary, transcript and recording. |
| **Issue** | Something a tenant raises (repair, dispute, complaint) that the landlord should see. |
| **Payment claimed** | The tenant says they already paid but no webhook confirms it. The status becomes **Needs check**, never Paid. |

### Rent cycle statuses

| Status | Meaning |
| --- | --- |
| **Paid** | Full amount received (webhook or landlord). |
| **Partly paid** | Some, but not all, of the amount received, and the due date hasn't passed. |
| **Promised** | An open promise exists and its date has not passed. |
| **Pending** | Not yet due, or due today, with nothing paid. |
| **Overdue** | Past the due date (or a broken promise) and not fully paid. |
| **Needs check** | Needs the landlord's attention: payment claimed without confirmation, dispute, or anything the agent could not resolve. |

The exact rules for moving between statuses are defined in `02-database.md`.
