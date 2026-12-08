# 12: Scheduler

**Status:** Approved 2026-12-08 (the landlord asked for all remaining phases to be built with the recommended choices)
**Depends on:** [05-voice-call.md](05-voice-call.md), [09-call-records.md](09-call-records.md), [10-whatsapp.md](10-whatsapp.md), [11-payments.md](11-payments.md)

## Goal

The full reminder cycle runs without the landlord doing anything: WhatsApp reminders on the right days, calls when rent is overdue or a promise is broken, within calling hours, at most one call a day, never to tenants who asked to stop.

## Scope

- The reminder ladder, run by a timer in the voice server.
- WhatsApp reminders (with the payment link when payments are set up) and calls.
- Retrying unanswered calls on later days.
- Deleting call recordings after 90 days (promised in phase 9).
- A `reminder_log` table so nothing is sent twice.

## Out of scope

| Item | Phase |
| --- | --- |
| Voicemail detection | 14 |
| Alerts to the landlord | 13 |
| Choosing the ladder per tenant, or editing it in the dashboard | Not planned |
| WhatsApp templates for sending outside the 24-hour window | 15 (production WhatsApp sender) |

## Decisions

| Decision | Reason |
| --- | --- |
| **The ladder**, for this month's rent when something is due and the status isn't Paid, Promised or Needs check: <br>• **due − 3 days:** WhatsApp <br>• **due date:** WhatsApp <br>• **due + 2 days:** WhatsApp and a call <br>• **broken promise + 1 day:** WhatsApp and a call | CLAUDE.md. Calls are kept for when rent is actually late. |
| **A step runs on or after its day**, so a day the server was down isn't lost. Each step runs once per month (a promise follow-up once per promise). The latest step that applies wins: on due + 2, the due-date message isn't also sent. | Robust without double messages. |
| **The text comes from the same code as the Send reminder button** (`reminderFor` in `packages/shared`), with the payment link added. | Exact amounts, same checks. |
| **Calls use `startCall`,** which checks archived, paused, demo, 9 AM–8 PM IST, a call already active, and Needs check. The scheduler adds: **at most one call per tenant per IST day** (any call, including ones the landlord started). | CLAUDE.md. |
| **Unanswered calls are retried** (no answer, busy, failed) on the next days, up to **3 attempts per step**. A call that connected ends the step. | One missed call shouldn't end the cycle. |
| **Demo tenants are never messaged or called.** `checkCallAllowed` now refuses them too (it didn't before; only the dashboard did). | Safety. |
| **Runs every 10 minutes, only between 9:00 AM and 8:00 PM IST.** At most 2 calls start per run, and runs never overlap. | Spreads calls out. A trial account handles one call at a time. |
| **Switched by `SCHEDULER`** (`on`/`off`). It defaults to **off when `NODE_ENV` isn't `production`**, so `npm run dev` doesn't message or call real tenants on its own. | Safe local development. |
| **Claim, then send:** each WhatsApp step is written to `reminder_log` first (unique per month and step), then sent. If two runs ever overlap, only one sends. A failed send isn't retried; it shows as failed in the conversation. | Never twice. |
| **Recordings older than 90 days are deleted** at Twilio, once a day (first run after 9 AM). Transcripts and summaries stay. | Phase 9 decision (DPDP). |
| **Statuses** are refreshed by the existing daily `pg_cron` job (00:05 IST); the scheduler reads them. | Already built in phase 3. |

## Details

- `supabase/migrations/…_reminder_log.sql`: `reminder_log (id, tenant_id, rent_cycle_id, step, channel, interaction_id, created_at)`, with a unique index on `(rent_cycle_id, step)` where `channel = 'whatsapp'`. The landlord can read it.
- `apps/voice/src/scheduler.ts`: `ladderStep(cycle, latestPromise, today)` (pure), `runScheduler(deps, now)`, `cleanupRecordings(twilio, now)`.
- `apps/voice/src/index.ts`: the timer, switched by `SCHEDULER`.
- Env: `SCHEDULER=on|off` (optional).

## Acceptance criteria

- [ ] With `SCHEDULER=on`, each ladder step sends once, on or after its day, and only between 9 AM and 8 PM IST.
- [ ] Overdue and broken-promise steps place a call, at most one call per tenant per day; unanswered calls are retried up to 3 times.
- [ ] Paid, Promised, Needs check, paused, archived and demo tenants get nothing.
- [ ] Recordings older than 90 days are deleted.
- [ ] `npm run lint`, `npm run test` and `npm run build` pass.

## Verification

1. `npm run test`: `ladderStep` for every step and status; `runScheduler` with a fake store (each step once, calling hours, one call a day, retries, demo and paused tenants skipped, two overlapping runs); the demo check in `checkCallAllowed`.
2. A dry run against the real database (`SCHEDULER_DRY_RUN`-style script in the scratchpad) that lists what would be sent today, without sending.
3. Real run with `SCHEDULER=on` on your own tenant once WhatsApp and calls work end to end.

## Open questions

None.

## Changelog

- 2026-12-08: Written and approved under the landlord's go-ahead for all remaining phases.
