# 15: Hardening and deployment

**Status:** Approved 2026-12-08 (the landlord asked for all remaining phases to be built with the recommended choices). Code done; deployment needs the landlord's Vercel, Railway, Twilio, Razorpay and Supabase accounts.
**Depends on:** all earlier specs

## Goal

The whole flow works on production URLs: the dashboard on Vercel, the voice server on Railway, with errors handled, nothing private leaking, and calls answering in under a second.

## Scope

- A security review of everything built, with fixes.
- Error handling that doesn't crash calls or leak details.
- Deployment config for Railway and the Vercel setup, plus a step-by-step checklist for going live.
- Latency: what to measure and the settings to tune.

## Out of scope

| Item | When |
| --- | --- |
| A WhatsApp Business sender and Meta-approved templates | Needs a Meta Business account; steps below |
| Razorpay live mode (KYC) | Needs the landlord's KYC; steps below |
| An Indian Twilio number | Needs Indian regulatory documents; a US number works for testing |
| Rate limiting the voice server | Every route is signed or verified; not needed on the free plans |

## Decisions

| Decision | Reason |
| --- | --- |
| **The dashboard sends standard security headers** (no framing, nosniff, strict referrer, HSTS, camera, mic and location off) and hides `X-Powered-By`. | Cheap protection against clickjacking and sniffing. |
| **The voice server never returns error details.** A generic handler logs the error and answers `{"error": "Internal error"}`; a stray promise rejection is logged instead of crashing live calls. | Table names and codes stay private; one bug can't drop every call. |
| **Railway runs the voice server from the repo root** (`railway.json`): it builds (type-checks) and starts with `npm run start -w @kiraya/voice`, with a health check on `/health` and restart on failure. | One file, no Docker. |
| **Vercel builds the dashboard with Root Directory `apps/dashboard`.** Vercel installs the npm workspace from the repo root. | Standard monorepo setup. |
| **Production turns the scheduler on by default** (`NODE_ENV=production`), and `/health/services` is off. | From phases 1 and 12. |

## Security review (2026-12-08)

| Area | Finding | Status |
| --- | --- | --- |
| Twilio webhooks | Call status, TwiML, relay, voicemail, relay end, dial end, incoming, WhatsApp and message status all check `X-Twilio-Signature`. Unsigned trial requests are accepted only after Twilio's API confirms a live call on our account. | OK |
| Razorpay webhook | HMAC-SHA256 on the raw body, constant-time compare. A payment ID can only be saved once. Only captured payments count. Our own link row decides the month. | OK |
| Payments | Only the webhook (service role) and the landlord (RLS: `source = manual`) can insert payments. The AI has no payment tool. | OK |
| Database | RLS on every table; the landlord-only policy; the anon role gets nothing. New tables (`payment_links`, `reminder_log`) follow the same rules. Realtime respects RLS. | OK |
| Dashboard | Every server action calls `requireLandlord()`. The recordings route checks the user, and RLS limits which call it can look up. Reminder and link texts are rebuilt on the server, never taken from the browser. | OK |
| Secrets | Service-role key, Twilio, Razorpay and Gemini keys are only read on servers. The browser only gets the Supabase URL and anon key (meant to be public). | OK |
| Logs | Only IDs (interaction, call SID, tenant ID) and reasons; no phone numbers, names or message text. | OK |
| Tenant contact | Calling hours, pause/opt-out, demo tenants (now also blocked in `checkCallAllowed`), at most one call a day. WhatsApp STOP is handled in code. | OK; demo check fixed in phase 12 |
| Errors | Error details were returned on unhandled errors. | Fixed |
| Headers | No security headers on the dashboard. | Fixed |

## Latency (under 1 second)

Measure on real calls once Conversation Relay is enabled. The voice server logs time to first token per reply. Settings to tune, in order:

1. Gemini thinking stays `minimal`, `maxOutputTokens` 200, streaming on (phase 5–7).
2. Host Railway in the region closest to Twilio's Conversation Relay edge for India (Singapore).
3. If Gemini's free tier is still slow or overloaded (it returned 503 errors on 2026-12-08), move to a paid Gemini tier. That's a cost decision for the landlord.
4. The filler after 1.5 s and the fixed fallback after the timeout are already in place.

## Going live: checklist

1. **Supabase**
   1. Apply the migrations: `npm run db:migrate` (answer **Y**). Don't run `db:seed` on a real database unless you want the 20 demo tenants (they're never contacted).
   2. Under Authentication → URL configuration, set **Site URL** to the Vercel URL and add `https://<vercel-url>/auth/confirm` to the redirect URLs.
2. **Railway (voice server)**
   1. Create a project from the GitHub repo. It picks up `railway.json`. Region: Singapore.
   2. Generate a public domain. That's `PUBLIC_VOICE_URL` (`https://…up.railway.app`).
   3. Variables:
      - `NODE_ENV=production`
      - `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`
      - `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_PHONE_NUMBER`
      - `GEMINI_API_KEY`, `GEMINI_MODEL`
      - `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`
      - `PUBLIC_VOICE_URL`, `DASHBOARD_URL`, `LANDLORD_PHONE`
      - Optional: `SCHEDULER=off` to pause the ladder
3. **Vercel (dashboard)**
   1. Import the repo with **Root Directory** `apps/dashboard` (framework: Next.js).
   2. Variables:
      - `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`
      - `DASHBOARD_URL` (the Vercel URL)
      - `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_PHONE_NUMBER`
      - `PUBLIC_VOICE_URL`
      - `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`
4. **Twilio**
   1. Phone number → Voice → "A call comes in": `POST https://<railway>/twilio/incoming`.
   2. Only if you return to WhatsApp (messages are SMS now, [16-sms.md](16-sms.md)): WhatsApp sender → "When a message comes in": `POST https://<railway>/twilio/whatsapp`.
   3. Upgrade from trial when ready: Conversation Relay, calls to unverified numbers and signed requests all need a paid account. Verify `LANDLORD_PHONE` while on trial.
   4. Production WhatsApp: register a WhatsApp Business sender, create a Messaging Service, and submit the four reminder texts (`packages/shared/src/reminders.ts`), the payment-link message and the receipt as **Utility** templates. Sending outside the 24-hour window then needs a small change to send by `contentSid`.
5. **Razorpay**
   1. Webhook: `https://<railway>/razorpay/webhook`, events `payment_link.paid`, `payment_link.partially_paid`, `payment_link.expired`, `payment_link.cancelled`, with the webhook secret.
   2. Live mode after KYC: swap in the live keys and webhook secret.
6. **Smoke test on production**
   1. `GET https://<railway>/health` returns `{"ok":true}`.
   2. Log in to the dashboard and add yourself as a tenant.
   3. Send a reminder by SMS, pay with a test card, and watch the dashboard update live.
   4. Once Conversation Relay works: run `npm run call -- <your-tenant-id>` locally against production, and call the Twilio number from your phone.

## Acceptance criteria

- [x] Security review done; findings fixed (error details, headers, demo calls).
- [x] Deploy config and checklist written.
- [x] `npm run lint`, `npm run test` and `npm run build` pass.
- [ ] Deployed to Vercel and Railway, and the end-to-end smoke test passes on production URLs (needs the landlord's accounts).
- [ ] Replies start in under 1 second on a real call (needs Conversation Relay).

## Verification

1. `npm run test`: the error handler hides details (plus everything from earlier phases).
2. `npm run build` with no errors.
3. The production smoke test above.

## Open questions

None.

## Changelog

- 2026-12-08: Written and approved under the landlord's go-ahead for all remaining phases; code part built.
