# 02: Database

**Status:** Approved
**Depends on:** [01-setup.md](01-setup.md)

## Goal

Define the Supabase (Postgres) schema that every later phase reads and writes: tenants, monthly rent cycles, payments, promises, interactions and issues. It includes the rules that set each rent cycle's status and 20 demo tenants for development. The database is the single source of truth. The AI and the dashboard only read and write it; they never hold their own copy of amounts or dates.

## Scope

- One SQL migration that creates the enums, tables, indexes, triggers, status functions and Row Level Security (RLS) policies.
- Status rules as SQL functions, so the voice server, dashboard and scheduler all get the same answer.
- `npm run db:migrate` and `npm run db:seed` working against the hosted Supabase project.
- A seed with 20 demo tenants and three months of rent cycles covering every status.
- TypeScript types for the schema in `packages/shared`.
- Tests that run the migration and the status rules on an in-memory Postgres (no Supabase account needed).

## Out of scope

| Item | Phase |
| --- | --- |
| Landlord login screens, tenant CRUD UI | 3 |
| Creating cycles automatically each month (cron) | 12 (the function exists now) |
| Call and WhatsApp content (transcripts, recordings) being written | 9–10 |
| Razorpay webhook writing payments | 11 |
| Alerts table and realtime publication | 13 |

## Decisions

| Decision | Reason |
| --- | --- |
| **Money in integer paise** (`bigint`), never floats | No rounding errors. ₹12,500 is stored as `1250000`. |
| **Dates for rent are `date` in IST**; events are `timestamptz` | Due dates are calendar days in India. "Today" is always `(now() at time zone 'Asia/Kolkata')::date`, through one function `kiraya_today()`. |
| **Status is stored on `rent_cycles`** and recomputed by one SQL function | One place for the rules. Stored so the list is fast, filterable and can be pushed live in phase 13. |
| **Recompute on change, plus a daily refresh** | Triggers on payments, promises and issues update the cycle at once. Time-only changes (due date passes, promise date passes) are handled by `refresh_all_rent_cycles()`, run daily from phase 12 (and on demand before then). |
| **Single landlord** | Multiple landlords are out of scope. One `landlord` row is linked to the Supabase auth user. RLS lets only that user read and write. |
| **Voice server uses the service role key** | It bypasses RLS and is server-only. The browser only ever has the anon key plus the landlord's session. |
| **Payments come only from a verified Razorpay webhook or the landlord** | `payments.source` is `razorpay` (voice server, after verifying the webhook; the Razorpay payment ID is unique, so a replay can't count twice) or `manual` (the landlord records cash or direct UPI in the dashboard). The AI can never create a payment. |
| **"Payment claimed" is an issue**, not a payment | A tenant saying "I paid" creates an issue of kind `payment_claim`. That puts the cycle in **Needs check** and never touches the amount paid. |
| **Tenants are archived, not deleted**, by default | Keeps payment and call history. A hard delete (for DPDP erasure requests) cascades and is a separate, explicit action in phase 3. |
| **`is_demo` flag on tenants** | Seed tenants use made-up numbers that might belong to real people. Phases 5 and 10 must refuse to call or message a demo tenant unless the number is in a dev allowlist. |
| **Due day 1–31, clamped to month end** | A tenant due on the 31st is due on 28/29 Feb, 30 Apr, etc. |

## Details

### Enums

| Enum | Values |
| --- | --- |
| `rent_status` | `paid`, `partly_paid`, `promised`, `pending`, `overdue`, `needs_check` (matches `RENT_STATUSES` in `packages/shared`) |
| `tenant_language` | `hi`, `en`, `hinglish` |
| `promise_status` | `open`, `kept`, `broken`, `cancelled` |
| `interaction_channel` | `call`, `whatsapp` |
| `interaction_direction` | `outbound`, `inbound` |
| `interaction_status` | `queued`, `in_progress`, `completed`, `no_answer`, `busy`, `voicemail`, `failed` |
| `issue_kind` | `payment_claim`, `dispute`, `maintenance`, `complaint`, `other` |
| `issue_status` | `open`, `resolved` |
| `payment_source` | `razorpay`, `manual` |

### Tables

All tables have `id uuid primary key default gen_random_uuid()` and `created_at timestamptz not null default now()`. Mutable tables also have `updated_at`, kept current by a trigger.

**`landlord`**: one row

| Column | Type | Notes |
| --- | --- | --- |
| `id` | uuid | = `auth.users.id` |
| `name` | text | Used by the agent: "I'm calling on behalf of …" |
| `phone` | text | E.164 |

**`tenants`**

| Column | Type | Notes |
| --- | --- | --- |
| `name` | text | required |
| `phone` | text | E.164, unique among active tenants |
| `unit` | text | e.g. "Flat 302" |
| `monthly_rent_paise` | bigint | > 0 |
| `due_day` | smallint | 1–31 |
| `language` | tenant_language | default `hinglish`; updated when the tenant switches (phase 8) |
| `move_in_date` | date | optional; no cycles before it |
| `notes` | text | landlord's private notes |
| `opted_out_at` | timestamptz | set when the tenant asks to stop calls; scheduler skips them |
| `archived_at` | timestamptz | archived tenants get no new cycles and are hidden by default |
| `is_demo` | boolean | default false |

**`rent_cycles`**: one per tenant per month

| Column | Type | Notes |
| --- | --- | --- |
| `tenant_id` | uuid → tenants | cascade delete |
| `period` | date | first day of the month; unique with `tenant_id` |
| `due_date` | date | from `due_day`, clamped to month end |
| `amount_due_paise` | bigint | copied from the tenant's rent when the cycle is created; later rent changes don't rewrite history |
| `amount_paid_paise` | bigint | sum of payments; maintained by trigger, never written directly |
| `status` | rent_status | maintained by `refresh_rent_cycle()` |
| `needs_check_reason` | text | landlord's or system's manual flag; non-null forces Needs check |

**`payments`**

| Column | Type | Notes |
| --- | --- | --- |
| `rent_cycle_id` | uuid → rent_cycles | |
| `tenant_id` | uuid → tenants | |
| `amount_paise` | bigint | > 0 |
| `source` | payment_source | `razorpay` or `manual` |
| `razorpay_payment_id` | text | unique; required for `razorpay`, empty for `manual`; makes webhook processing idempotent |
| `razorpay_payment_link_id` | text | |
| `note` | text | e.g. "Cash, received by landlord" |
| `recorded_by` | uuid → auth.users | the landlord, for `manual` payments |
| `paid_at` | timestamptz | from Razorpay, or the date the landlord enters |

**`promises`**

| Column | Type | Notes |
| --- | --- | --- |
| `tenant_id`, `rent_cycle_id` | uuid | |
| `amount_paise` | bigint | the amount the tenant promised; the tool fills in the balance when they say "the full amount" |
| `promised_date` | date | IST |
| `status` | promise_status | default `open`; at most one open promise per cycle (a new promise cancels the old one) |
| `paid_before_paise` | bigint | set by trigger: amount already paid on the cycle when the promise was made |
| `interaction_id` | uuid → interactions | the call or message where it was made |
| `resolved_at` | timestamptz | |

**`interactions`**: each call or WhatsApp message

| Column | Type | Notes |
| --- | --- | --- |
| `tenant_id`, `rent_cycle_id` | uuid | cycle optional |
| `channel`, `direction`, `status` | enums | |
| `twilio_sid` | text | unique (Call SID or Message SID) |
| `started_at`, `ended_at` | timestamptz | |
| `language` | tenant_language | language actually used |
| `body` | text | WhatsApp message text |
| `summary` | text | call summary (phase 9) |
| `transcript` | jsonb | `[{role, text, at}]` (phase 9) |
| `recording_sid` | text | Twilio recording SID; the audio is fetched through the server, never a public URL |

**`issues`**

| Column | Type | Notes |
| --- | --- | --- |
| `tenant_id` | uuid | |
| `rent_cycle_id` | uuid | optional; required for `payment_claim` |
| `interaction_id` | uuid | where it was raised |
| `kind`, `status` | enums | |
| `description` | text | in the tenant's words, summarised |
| `resolved_at` | timestamptz | |

### Status rules

`compute_rent_cycle_status(cycle_id)` returns the first rule that matches. "Balance" is `amount_due − amount_paid`. "Today" is `kiraya_today()`.

| # | Rule | Status |
| --- | --- | --- |
| 1 | Balance ≤ 0 | **Paid** |
| 2 | `needs_check_reason` is set, or there's an open `payment_claim` or `dispute` issue on the cycle | **Needs check** |
| 3 | There's an open promise with `promised_date ≥ today` | **Promised** |
| 4 | `today > due_date` | **Overdue** |
| 5 | Amount paid > 0 | **Partly paid** |
| 6 | Otherwise | **Pending** |

With this order, a cycle that is past due and partly paid shows **Overdue**, and the dashboard row shows "₹x of ₹y paid". **Partly paid** only appears before the due date.

Other rules:

- **Promise kept:** when the amount paid reaches what was paid before the promise plus the promised amount, or the balance reaches 0, the open promise becomes `kept`.
- **Promise broken:** `refresh_all_rent_cycles()` marks open promises with `promised_date < today` and a remaining balance as `broken`. The cycle then falls through to **Overdue**. Alerts for broken promises come in phase 13.
- **Recomputation:** a `BEFORE INSERT OR UPDATE` trigger on `rent_cycles` always recalculates `amount_paid_paise` and `status`, so anything a client writes to them is overwritten. Triggers on `payments`, `promises` and `issues` call `refresh_rent_cycle(cycle_id)`, which re-runs it.
- **Promise bookkeeping:** a new open promise cancels any other open promise on the cycle and records `paid_before_paise` (amount paid at that moment), which the "kept" rule uses.

### Functions

| Function | Does |
| --- | --- |
| `kiraya_today()` | Today's date in IST. Tests (and the seed) can pin it with the session setting `kiraya.today`; clients going through the Supabase API can't set it. |
| `rent_due_date(period, due_day)` | Due date with month-end clamp |
| `compute_rent_cycle_status(cycle_id)` | Applies the rules above; read-only |
| `refresh_rent_cycle(cycle_id)` | Recomputes `amount_paid_paise` and `status`, and closes kept promises |
| `refresh_all_rent_cycles()` | Marks broken promises, then refreshes every unpaid cycle. Run daily from phase 12. |
| `create_rent_cycles(period)` | Creates the month's cycle for each active tenant who doesn't have one yet (skips archived tenants and tenants not yet moved in). Idempotent. |
| `is_landlord()` | True when `auth.uid()` is the landlord; used by RLS |

### Security (RLS)

- RLS is enabled on every table.
- One policy per table: an authenticated user can do everything if `is_landlord()`. Nobody else (anon, other users) can read or write anything.
- Columns maintained by the database (`amount_paid_paise`, `status`) can't be set directly by the dashboard. A trigger ignores client writes to them.
- `payments`: the landlord's session can read all payments, insert only `manual` ones (with `recorded_by` = themselves), and delete only `manual` ones (to fix mistakes). `razorpay` payments are inserted only by the service role (the voice server handling a verified webhook). Payments are never updated.
- Functions can't be executed by the anon role.
- The voice server uses the service role and bypasses RLS. It must follow the same rules in code (phase 7 tools).

### Seed data (`supabase/seed.sql`)

- 20 tenants with made-up Indian names, units (Flat 101–504) and `is_demo = true`.
  - Phone numbers are fictional placeholders.
  - The rents are a realistic mix from ₹8,000 to ₹35,000.
  - The due days are a mix of 1, 5, 7 and 10.
  - The languages are mixed: mostly `hinglish`, some `hi` and `en`.
- Rent cycles for the current month and the 2 months before it, all relative to the current date, so the seed always looks fresh.
- The current month covers all six statuses, with at least 2 tenants in each. It also includes one broken promise, one payment claim, one maintenance issue, two cash (manual) payments and a few past interactions with short summaries.
- To make every status appear whatever today's date is, demo due dates in the current month are set relative to today (e.g. "due 5 days ago"). Early in a month, such a date can fall in the previous month. This only happens in demo data.
- Seed payments use fake `razorpay_payment_id`s prefixed `pay_demo_`.
- The seed is re-runnable: it first deletes all `is_demo` tenants (and, by cascade, their data). It never touches real tenants.
- One landlord row, linked to the first auth user if one exists. Phase 3 handles first login.

### Tooling

- **Migration file:** `supabase/migrations/<timestamp>_init.sql`.
- **Supabase CLI** is pinned as a dev dependency (v3). `supabase/config.jsonc` comes from `supabase init`; the local Docker stack isn't used.
- **One-time link:** `npx supabase link --project-ref <ref>` (asks for the DB password).
- **`npm run db:migrate`:** `supabase db push --remote` (the CLI asks for confirmation before changing the hosted DB).
- **`npm run db:seed`:** `supabase db query --remote -f supabase/seed.sql`.
- **Schema types:** `packages/shared/src/database.types.ts` is written by hand in the generated format. Once the project is linked, `npm run db:types` (`supabase gen types --remote`) replaces it. The voice server's typed service client is `apps/voice/src/db.ts`.
- **Tests:** in-memory Postgres (PGlite) in Vitest.
  - The tests stub the small parts of Supabase the migration uses: the `auth` schema, `auth.uid()` and the `authenticated` / `service_role` roles.
  - They then apply the real migration and seed and check the status rules, the triggers, idempotent cycle creation and the month-end clamp.

## Acceptance criteria

- [ ] The migration applies cleanly to an empty database (PGlite in tests; hosted Supabase once keys exist).
- [ ] The seed loads 20 demo tenants and their cycles; every status appears in the current month.
- [ ] The status rules give the expected status for each case in the table above, including the transitions: promise kept, promise broken, payment claim, and passing the due date.
- [ ] Payment amounts can only be added through `payments`; a duplicate `razorpay_payment_id` is rejected.
- [ ] `create_rent_cycles` is idempotent and clamps due dates (e.g. due day 31 in February).
- [ ] RLS: the anon role can read nothing; a non-landlord authenticated user can read nothing; the landlord can read every table.
- [ ] `npm run lint`, `npm run test` and `npm run build` pass.
- [ ] Once keys exist: `npm run db:migrate` and `npm run db:seed` work against hosted Supabase and the tenants are visible in the Supabase table editor.

## Verification

1. `npm run test` runs the PGlite tests for the migration, seed, status rules and RLS.
2. Once keys exist: `npx supabase link`, `npm run db:migrate`, `npm run db:seed`, then open the Supabase table editor and check that there are 20 tenants and that the statuses are spread out.
3. Run `select status, count(*) from rent_cycles where period = date_trunc('month', kiraya_today()) group by 1;` and check that all six statuses appear.

## Open questions

None. Resolved on 2026-12-06:

1. **Partly paid vs Overdue:** past due and partly paid shows **Overdue**.
2. **Cash or direct UPI:** the landlord (never the AI) can record `manual` payments. `CLAUDE.md` updated to match.
3. **Dev dependencies:** `supabase` CLI and `@electric-sql/pglite` approved.

## Changelog

- 2026-12-06: First draft.
- 2026-12-06: Open questions resolved; added manual payments; status set to Approved.
- 2026-12-06: Built. Migration `20261206000000_init.sql`, seed and 23 PGlite tests (status rules, triggers, seed on early/mid/late-month dates, RLS). Waiting on Supabase keys for the hosted migrate and seed.
- 2026-12-06: Migrated and seeded the hosted project: 20 demo tenants, 60 cycles, 48 payments, 4 promises; all six statuses present this month; `kiraya-daily` cron job scheduled. `database.types.ts` is now generated by `npm run db:types`.
