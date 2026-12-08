# 13: Realtime and alerts

**Status:** Approved 2026-12-08 (the landlord asked for all remaining phases to be built with the recommended choices)
**Depends on:** [04-dashboard-home.md](04-dashboard-home.md), [07-agent-tools.md](07-agent-tools.md), [11-payments.md](11-payments.md), [12-scheduler.md](12-scheduler.md)

## Goal

The dashboard updates by itself when something happens (a payment, a call ending, a promise, a reply), and one Alerts page shows everything that needs the landlord: broken promises, disputes, issues tenants raised, and payments to check.

## Scope

- Live updates on every dashboard page, through Supabase Realtime.
- A short pop-up when a payment arrives or a tenant raises something.
- An **Alerts** page, and an Alerts link with a count in the header.

## Out of scope

| Item | Phase |
| --- | --- |
| Alerts sent to the landlord's phone (WhatsApp, SMS or push) | Not planned; open question 1 |
| Read/unread state for alerts | Not planned |

## Decisions

| Decision | Reason |
| --- | --- |
| **Supabase Realtime (Postgres changes)** on `rent_cycles`, `payments`, `promises`, `issues`, `interactions` and `payment_links`. A migration adds them to the `supabase_realtime` publication. RLS still applies, so only the signed-in landlord gets events. | Already in our stack and free. |
| **On any change, the page re-fetches** from the server (`router.refresh()`), at most once a second. | The server stays the only place data is read and shaped. No client-side copies to get out of date. |
| **Pop-ups:** a new Razorpay payment ("₹5,000 received", link to the tenant) and a new issue ("New: Repair", link). Manual payments and the landlord's own actions don't pop up. | The two things worth interrupting for. |
| **The Alerts page lists:** <br>• **Payments to check:** open "says paid" claims <br>• **Disputes:** open disputes <br>• **Broken promises:** this month, not paid, latest promise broken <br>• **Issues:** open repairs, complaints and others (including "asked to stop" and overpayments) <br>• **Needs check:** months with a note from the landlord or agent | CLAUDE.md: alerts for broken promises, disputes, issues and payments needing verification. |
| **Issues are cleared with Mark resolved** (as on the tenant page). Broken promises clear themselves when the month is paid or there's a new promise. | No new state to manage. |
| **The header shows "Alerts" with a count** of everything on the page. | Visible on every screen. |

## Details

- `supabase/migrations/…_realtime.sql`: adds the tables to `supabase_realtime` (skipping any already added).
- `lib/supabase/browser.ts`: `createBrowserClient` from `@supabase/ssr` (already installed).
- `components/live-updates.tsx`: subscribes, refreshes, shows the pop-ups. Mounted in the app layout.
- `lib/alerts.ts`: `loadAlerts(supabase)` and `alertCount`.
- `app/(app)/alerts/page.tsx`.

## Acceptance criteria

- [ ] A payment, call, promise or reply shows up without a page refresh.
- [ ] A Razorpay payment and a new issue pop up.
- [ ] The Alerts page lists each kind, and the header count matches it.
- [ ] Works on a 360px-wide screen. `npm run lint`, `npm run test` and `npm run build` pass.

## Verification

1. `npm run test`: building the alert list from rows (broken promise logic, counts).
2. With the dashboard open, record a payment from another tab or run a simulated webhook, and watch the page update.

## Open questions

1. Should alerts also reach your phone (for example a WhatsApp to `LANDLORD_PHONE` for disputes and payments)? Not built; it would use the same Twilio WhatsApp sender.

## Changelog

- 2026-12-08: Written and approved under the landlord's go-ahead for all remaining phases.
