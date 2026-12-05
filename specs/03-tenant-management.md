# 03: Tenant management

**Status:** Approved
**Depends on:** [01-setup.md](01-setup.md), [02-database.md](02-database.md)

## Goal

The landlord can log in, add, edit, archive and delete tenants from a phone, and every active tenant gets a rent cycle each month without anyone doing anything.

## Scope

- Email and password login, first-time setup, forgot password, sign out.
- Tenant list, tenant details with cycle history, add and edit forms.
- Archive and unarchive, pause and resume contact, delete permanently.
- Monthly rent cycles: created when a tenant is added and each month automatically; rent changes flow into the current month when nothing is paid yet.

## Out of scope

| Item | Phase |
| --- | --- |
| Totals, filter and search on the home screen | 4 |
| Recording manual (cash/UPI) payments in the UI | 4 (the database already allows it) |
| Payment history detail, call summaries, transcripts | 9 |
| Reminder schedule | 12 |
| Live updates without refresh | 13 |

## Decisions

| Decision | Reason |
| --- | --- |
| **Email + password** login (Supabase Auth) | Chosen by the landlord. No SMS cost. |
| **No sign-up page.** The landlord's account is created once in the Supabase dashboard, and public sign-ups are turned off. | Single landlord. Nothing to attack. |
| **`claim_landlord(name, phone)`** links the signed-in user as the landlord on first login | `security definer`; succeeds only if no landlord exists **and** `auth.users` has exactly one user. If sign-ups were accidentally left on and someone else registered, it fails closed. The dashboard never needs the service role key. |
| **`@supabase/ssr` with cookies**; `src/proxy.ts` refreshes the session | Next 16 renamed middleware to proxy. Pages and Server Actions still check the user themselves (`requireLandlord()`), so security doesn't depend on the proxy. |
| **All data access uses the landlord's session** (anon key + RLS) | The database rules from phase 2 protect everything. |
| **Server Actions** for every change, validated with the shared zod schema | One set of rules for the form and the server. |
| **Phones stored as E.164.** Indian numbers can be typed as `98765 43210`, `098765-43210` or `+91 98765 43210`. Other countries need a leading `+`. | Twilio needs E.164; landlords type numbers many ways. |
| **Rent entered in whole rupees** and stored as paise | Indian rents are whole rupees. |
| **Rent or due-day changes update the current month's cycle only if nothing has been paid on it**; otherwise they apply from next month | Never rewrites a month that already has money against it. Done by a database trigger. |
| **A daily `pg_cron` job** at 00:05 IST creates the month's cycles and refreshes statuses | Cycles appear on the 1st and Overdue happens on time, with no server involved. Idempotent. Phase 12 adds reminders on top. |
| **Archive is the normal "remove"**; delete permanently is separate | Archive keeps history. Delete is for DPDP erasure requests and needs the tenant's name typed to confirm. |
| **Native `<select>`** for due day and language | The phone's own picker is easier to use than a custom dropdown. |

## Details

### Routes

| Route | Who | What |
| --- | --- | --- |
| `/login` | signed out | Email and password. Link to "Forgot password". |
| `/login/forgot` | signed out | Sends Supabase's reset email. Always says "If that email has an account, we've sent a link", so it doesn't reveal which emails exist. |
| `/auth/confirm` | link from email | Verifies the token (`verifyOtp` with `token_hash`), then goes to `next`. |
| `/account/password` | signed in | Set a new password (min 8 characters). |
| `/setup` | signed in, not yet landlord | Name and phone, then `claim_landlord`. |
| `/` | landlord | Tenant list. Each card: name, unit, monthly rent, this month's status badge, "₹x of ₹y paid", a "Paused" tag if contact is paused. "Show archived" toggle. Add tenant button fixed at the bottom. |
| `/tenants/new` | landlord | Tenant form. |
| `/tenants/[id]` | landlord | Details, this month's cycle, cycle history, actions. |
| `/tenants/[id]/edit` | landlord | Tenant form, filled in. Notes that rent changes apply to this month only if nothing is paid yet. |

`src/proxy.ts` runs on every route except static files, images, the favicon and `/api/health`. Signed-out visitors to any page other than `/login*` and `/auth/*` are redirected to `/login`.

### Tenant form

| Field | Rules |
| --- | --- |
| Name | required, 1–80 characters |
| Phone | required; normalised to E.164 (see Decisions); unique among active tenants |
| Unit | required, 1–40 characters |
| Monthly rent (₹) | whole number, 1 to 10,00,000 |
| Due day | 1–31; days after 28 are clamped to the month's end (shown as a hint) |
| Language | Hinglish (default), Hindi, English |
| Move-in date | optional |
| Notes | optional, up to 1,000 characters; private to the landlord |

Errors are shown next to each field. A duplicate phone number gets a clear message.

### Tenant actions

| Action | Effect |
| --- | --- |
| Edit | Saves the form. |
| Pause contact / Resume contact | Sets or clears `opted_out_at`. Paused tenants get no reminders or calls (phases 10–12). |
| Archive / Unarchive | Sets or clears `archived_at`. Archived tenants get no new cycles. |
| Delete permanently | Alert dialog; type the tenant's name to confirm. Deletes the tenant and, by cascade, all cycles, payments, promises, interactions and issues. |

### Database changes (`supabase/migrations/20261206010000_tenant_management.sql`)

- `claim_landlord(p_name text, p_phone text)`: as in Decisions. Returns the landlord row.
- Trigger `tenants_apply_terms`: after `monthly_rent_paise` or `due_day` changes, updates this month's cycle (`period = date_trunc('month', kiraya_today())`) for that tenant if `amount_paid_paise = 0`.
- `pg_cron` job `kiraya-daily`, created only if the extension is available: `35 18 * * *` (UTC) = 00:05 IST, runs `create_rent_cycles(kiraya_today())` and `refresh_all_rent_cycles()`.

### Code

| Piece | Where |
| --- | --- |
| Validation | `packages/shared/src/tenant.ts`: `tenantInputSchema`, `normalizePhone()`, `TENANT_LANGUAGE_LABELS` |
| Money | `packages/shared/src/money.ts`: `formatINR(paise)` (en-IN grouping, e.g. ₹1,25,000) |
| Supabase clients | `apps/dashboard/src/lib/supabase/server.ts`, `proxy.ts` |
| Auth helpers | `apps/dashboard/src/lib/auth.ts`: `requireUser()`, `requireLandlord()` |
| Server Actions | `apps/dashboard/src/app/(app)/tenants/actions.ts`, `apps/dashboard/src/app/(auth)/actions.ts` |

### Supabase setup (once keys exist)

1. Authentication → Sign In / Providers → Email: enabled; **turn off "Allow new users to sign up"**.
2. Authentication → Users → Add user: the landlord's email and a password; tick "Auto confirm".
3. Authentication → URL Configuration: Site URL = `DASHBOARD_URL`; add `DASHBOARD_URL/auth/confirm` to redirect URLs.
4. Authentication → Emails → Reset password template: link to `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=recovery&next=/account/password`.
5. Database → Extensions: enable `pg_cron`, then run `npm run db:migrate`.

## Acceptance criteria

- [ ] Signed out, every app page redirects to `/login`.
- [ ] The landlord can log in, and on first login completes `/setup`.
- [ ] `claim_landlord` refuses when signed out, when a landlord already exists, or when more than one user exists.
- [ ] The landlord can add a tenant on a 360px-wide screen, and the tenant gets this month's cycle (unless moving in later).
- [ ] Edit, pause/resume, archive/unarchive and delete permanently all work, with clear errors (e.g. duplicate phone).
- [ ] Changing rent updates this month's cycle only when nothing has been paid on it.
- [ ] Forgot password sends an email and the link lets the landlord set a new password.
- [ ] `npm run lint`, `npm run test` and `npm run build` pass.

## Verification

1. `npm run test`: unit tests (phone, form schema, money) and PGlite tests (`claim_landlord`, terms trigger, landlord creating a tenant and cycle through RLS).
2. `npm run dev` with fake env: `/` redirects to `/login`; `/login` looks right at 360px.
3. With Supabase keys: follow "Supabase setup", then on a phone (or 360px browser window) log in, complete setup, and add, edit, pause, archive, unarchive and delete a tenant. Edit a tenant's rent and check this month's cycle. Run a password reset.

## Open questions

None.

## Changelog

- 2026-12-06: Written and approved (plan approved with email + password login and the listed packages).
- 2026-12-06: Built. 10 new PGlite tests (claim_landlord, terms trigger, RLS tenant flows), 49 unit tests (phone, form, money, dates, safe redirects). Signed-out redirects checked with `next dev`. `select` and `drawer` shadcn components were added but aren't used yet (native selects are used instead). Waiting on Supabase keys for the live login and 360px walk-through.
