# 04: Dashboard home

**Status:** Approved
**Depends on:** [02-database.md](02-database.md), [03-tenant-management.md](03-tenant-management.md)

## Goal

One glance at the home screen tells the landlord how much rent has come in this month, how much is late, and who to look at first. They can narrow the list by status or find a tenant by typing, and record cash or direct UPI payments themselves.

## Scope

- Month totals: collected, expected, overdue, pending.
- Status filter chips with counts; search by name, unit or phone; urgency sort.
- Record a manual (cash/UPI) payment from the tenant page; list and delete manual payments.

## Out of scope

| Item | Phase |
| --- | --- |
| Other months on the home screen | Later, if needed |
| Online payment links and receipts | 11 |
| Live updates without refresh | 13 |

## Decisions

| Decision | Reason |
| --- | --- |
| **Totals cover the current month (IST) and active tenants only** | Matches how landlords think: "this month's rent". Archived tenants are history. |
| **Collected** = sum paid; **Expected** = sum due; **Overdue** = unpaid balance on Overdue cycles; **Pending** = unpaid balance on every other unpaid cycle (Pending, Partly paid, Promised, Needs check) | Overdue and Pending add up to what's still outstanding, so the numbers always reconcile: collected + overdue + pending = expected. |
| **Status chips with counts**, kept in the URL (`?status=`) | One tap to "who's late"; survives refresh and Back. |
| **Search** matches name or unit (case-insensitive) or phone digits (with or without +91 and spaces); kept in the URL (`?q=`) | Landlords know tenants by name, flat or number. |
| **Filtering and search run in the browser** on the loaded list | Tens of tenants: instant results as you type, no round-trip. |
| **Sort by urgency:** Needs check, Overdue, Promised, Partly paid, Pending, Paid, then unit | The tenants needing action are at the top. |
| **Manual payments go to months with a balance, oldest first by default** | Arrears are cleared first, the way landlords usually count them. |
| **Amount can't exceed the month's balance** (at least ₹1, paise allowed so any balance can be cleared exactly); **date can't be in the future** | Keeps every cycle between 0 and paid in full. |
| **Manual payments can be deleted, Razorpay ones can't** | Fixes typos; online payments are confirmed by the webhook only. Enforced by RLS (phase 2). |

## Details

### Home screen (`/`)

1. **Month card**: "December 2026", then "₹2,10,000 collected of ₹3,45,000" with a progress bar, then two figures: Overdue ₹85,000 (4 tenants) and Pending ₹50,000 (9 tenants).
2. **Search box** ("Search name, flat or number").
3. **Status chips** (scroll sideways): All, Overdue, Needs check, Promised, Partly paid, Pending, Paid, each with its count. Chips with 0 are shown but muted.
4. **Tenant cards**, urgency-sorted, as in phase 3 (name, unit, rent, badge, "₹x of ₹y paid", Paused tag).
5. If nothing matches: "No tenants match" with a "Clear filters" button.
6. The "Show archived" view keeps the phase 3 behaviour: no totals or chips, archived tenants only.

Tenants without a cycle this month (e.g. moving in later) appear under All only, with no badge, and aren't counted in totals.

### Record a payment (tenant page)

"Record cash/UPI payment" opens a bottom drawer. It appears only when some month has a balance.

| Field | Rules |
| --- | --- |
| Month | Months with a balance, oldest first. Each option shows the balance, e.g. "November 2026 · ₹9,000 left". |
| Amount (₹) | ₹1 to the month's balance, up to 2 decimal places (online part-payments can leave paise). Defaults to the balance. |
| Date received | Not in the future. Defaults to today (IST). Stored as noon IST that day. |
| Note | Optional, up to 200 characters. Defaults to "Cash". |

The server re-checks everything: the landlord's session, the cycle belongs to this tenant, and the balance read from the database (not the form). The payment is saved with `source = 'manual'` and `recorded_by` = the landlord. The cycle's paid amount and status update through the phase 2 triggers.

### Payments list (tenant page)

The latest 20 payments: date, amount, month, and method ("Online (Razorpay)" or the note). Manual payments have a Delete button with a confirm dialog.

### Code

| Piece | Where |
| --- | --- |
| Totals, search, sort | `packages/shared/src/dashboard.ts`: `summarizeMonth`, `matchesSearch`, `sortByUrgency`, `URGENCY_ORDER` |
| Payment rules | `packages/shared/src/payment.ts`: `manualPaymentSchema`, `paidAtFromDate` |
| Home | `apps/dashboard/src/app/(app)/page.tsx`, `month-summary.tsx`, `tenant-list.tsx` |
| Payments | `apps/dashboard/src/app/(app)/tenants/[id]/payment-drawer.tsx`, `payments-list.tsx`; actions `recordPayment`, `deletePayment` |

## Acceptance criteria

- [ ] Totals are correct for the seeded data, and collected + overdue + pending = expected.
- [ ] Each status chip shows the right tenants and count; the choice survives refresh.
- [ ] Search finds tenants by name, unit and phone (with or without +91 or spaces).
- [ ] Recording a cash payment updates the tenant's badge and the totals; deleting it reverts them.
- [ ] The amount can't exceed the balance and the date can't be in the future (checked on the server too).
- [ ] Everything is usable on a 360px-wide screen.
- [ ] `npm run lint`, `npm run test` and `npm run build` pass.

## Verification

1. `npm run test`: unit tests for totals, search, sort and payment rules; a PGlite test for manual payments moving a cycle from Overdue to Paid and back.
2. With Supabase keys and `npm run db:seed`, at 360px: check the totals against the seed, tap each chip, search "302", "Kapoor" and "9000000005", record and delete a cash payment.

## Open questions

None.

## Changelog

- 2026-12-06: Written and approved.
- 2026-12-06: Built. Manual payment amounts allow paise (so any balance can be cleared exactly). Tests: unit tests for totals, search, sort and payment rules; server-rendered checks of the month card and tenant list; a PGlite test for manual payments (Overdue → Paid → Overdue). Signed-out visits keep the filters in `?next=`. Waiting on Supabase keys for the 360px check with seeded data.
