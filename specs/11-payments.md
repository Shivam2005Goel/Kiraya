# 11: Payments

**Status:** Approved 2026-12-08. Built; migration applied and simulated webhook passed 2026-12-09; test-mode payment pending.
**Depends on:** [02-database.md](02-database.md), [07-agent-tools.md](07-agent-tools.md), [10-whatsapp.md](10-whatsapp.md)

## Goal

The tenant gets a Razorpay payment link on WhatsApp, pays by UPI or card, and the month is marked paid on its own, with a receipt sent back. The link can be sent with a reminder, from the dashboard, or when the tenant asks for it on a call or in chat.

## Scope

- Razorpay Payment Links: one link per month's balance. The tenant can pay all of it or part of it.
- Links sent on WhatsApp: in reminders, from a **Send payment link** button, and by the AI when the tenant asks (on a call or in chat).
- A webhook that verifies Razorpay's signature and records each payment.
- A WhatsApp receipt for each payment, and the payment shown on the tenant page.
- **Test mode** only (test keys, test cards). Going live is phase 15.

## Out of scope

| Item | Phase |
| --- | --- |
| Razorpay live mode and KYC (activating the account) | 15 |
| Viewing payment screenshots tenants send | Later |
| Refunds, late fees, invoices or GST | Not planned |
| Payments that aren't for rent (deposit, maintenance) | Not planned |
| Alerts to the landlord when a payment arrives | 13 (realtime and alerts) |

## Razorpay facts this depends on (checked 2026-12-08)

- **Create a link:** `POST /v1/payment_links`, basic auth with the key ID and secret. The main fields are:
  - `amount` in paise (at least 100), `currency` INR
  - `accept_partial` and `first_min_partial_amount`
  - `reference_id`, unique, at most 40 characters
  - `expire_by`, at least 15 minutes and at most 6 months ahead
  - `notify {sms, email}`, which can both be false so we send the link ourselves
  - `notes`, `description`, and `customer {name, contact}`

  The response gives `id` (`plink_…`), `short_url` and `status`.
- **Link statuses:** `created`, `partially_paid`, `paid`, `expired`, `cancelled`. A link can only be cancelled while it's `created`, with `POST /v1/payment_links/:id/cancel`.
- **Partial payments:** each payment fires `payment_link.partially_paid`. The final one fires `payment_link.paid`. Every payment has its own `pay_…` ID. Partial payment isn't allowed on UPI-only links, so we use standard links, where UPI is still one of the payment options.
- **Webhook:** the `X-Razorpay-Signature` header is an HMAC-SHA256 (hex) of the **raw body**, signed with the webhook secret. Events can arrive out of order and more than once. The payload has `payment_link.entity` (`id`, `reference_id`, `notes`, `amount_paid`) and `payment.entity` (`id`, `amount`, `method`, `status`, `created_at`).
- **Test mode:**
  - Uses test keys.
  - Test webhooks are delivered.
  - Allows up to 30 payment links per business.
  - UPI-only links aren't available.
  - Test cards are accepted (for example 4100 2800 0000 1007, any future expiry, with an OTP of 4–10 digits).
- **Webhook URLs can't be localhost or certain tunnel domains; the docs name `ngrok.io`.** See open question 1.
- **Fees** aren't on the pages I read. Razorpay charges a fee on each payment, which comes out of the money you receive. See open question 2.

## Decisions

| Decision | Reason |
| --- | --- |
| **One open link per rent month**, for the balance at the time it's created. `accept_partial` is true with a minimum first payment of **₹500** (or the balance, if that's smaller). `reference_id` = the link's own row ID (Razorpay needs it unique, and a month can have more than one link). `notes` = `{rent_cycle_id, tenant_id}`. It expires after **15 days**. Razorpay's own SMS and email are turned off. | One link covers both full and partial payment. The notes connect each payment to the right month. |
| **Links are reused:** if the month already has an open link for the current balance, that link is sent again. If the balance has changed (for example you recorded cash), the old link is cancelled and a new one is made. A partly-paid link can't be cancelled and stays until it expires. | Avoids piles of links and keeps the amount right. |
| **New table `payment_links`:** rent month, tenant, Razorpay ID, short URL, amount, amount paid through the link, status, expiry, created at. The landlord can read and create rows; only the server updates status. **This needs a migration.** | Needed to reuse, cancel and show links. |
| **The shared code creates links** (`packages/shared/src/razorpay.ts`, Razorpay REST through `fetch`, no SDK). Both the dashboard and the voice server use it, like `sendWhatsApp` in phase 10. | No new dependencies, and no dashboard-to-voice-server auth needed. |
| **Reminders include the link** at the end ("Pay here: https://rzp.io/…"). If creating the link fails, the reminder still goes without it. | The reminder is still worth sending. |
| **A Send payment link button** on the tenant page sends a short WhatsApp message with the link. It's blocked under the same rules as Send reminder (demo, archived or paused tenants, outside 9 AM–8 PM, nothing due). | Lets you send just the link, for example after a conversation. |
| **New AI tool `send_payment_link`** for calls and WhatsApp. It takes no arguments: the month and amount come from the session. It sends the link on WhatsApp and replies "Link sent to your WhatsApp". It is never used unless the tenant agrees or asks. | "Mid-call" in CLAUDE.md. The AI never chooses an amount. |
| **The webhook lives on the voice server:** `POST /razorpay/webhook`. The signature is checked on the raw body with a constant-time compare, and a bad signature gets 400. On `payment_link.paid` or `payment_link.partially_paid`, one `payments` row is inserted (`source = razorpay`, `razorpay_payment_id`, `razorpay_payment_link_id`, `paid_at` from Razorpay, the month from `notes.rent_cycle_id` checked against the link in our table). It always answers 200 quickly. | CLAUDE.md: only a verified webhook records a payment. A Razorpay payment ID can only be saved once, so a repeated or out-of-order event can't count twice. |
| **Only captured payments count** (`payment.entity.status = captured`). Events for links we don't know are logged and ignored. Other events (`expired`, `cancelled`) only update the link's status. | Safety. |
| **The database triggers do the rest:** amount paid, status (fully paid becomes **Paid**, even if a claim is being checked), and closing kept promises. If the tenant had claimed payment and the month is now fully paid, the open payment claim is resolved automatically with a note. | The phase 2 triggers already handle status. |
| **Overpayment** (paid more than the current balance, for example cash was also recorded): the payment is still recorded, since it's real money, and an issue is logged: "Paid ₹X more than the balance through the link". | You decide whether to refund it or carry it forward. |
| **Receipt on WhatsApp** after each payment, in the tenant's language: "₹5,000 received for December rent, thank you. Remaining: ₹2,000. Ref: pay_…" (or "December rent fully paid ✓"). Signed by the AI assistant. In the Sandbox it only arrives inside the 24-hour window, the same as phase 10. | Receipts are in CLAUDE.md. |
| **Dashboard:** payments show a "Razorpay" label and the payment ID. The current month shows the open link (amount, paid so far, expiry, Copy link). | So you can see what was sent and paid. |
| **Payment notes from Razorpay** (UPI ID, card) aren't saved, only the method ("UPI", "card"). | Privacy (DPDP); not needed. |

## Details

### Code

| Where | What |
| --- | --- |
| `supabase/migrations/…_payment_links.sql` | The `payment_links` table, RLS and indexes |
| `packages/shared/src/razorpay.ts` | `createPaymentLink`, `cancelPaymentLink`, `parseLinkWebhook` (parses and checks the payload) |
| `packages/shared/src/payment-links.ts` | `linkPlan` (reuse, replace or create), `ensurePaymentLink` (with a small storage interface each app fills in), link and receipt texts |
| `apps/voice/src/payments.ts` | `verifyRazorpaySignature` (node:crypto, so not in the shared package the browser also loads), `applyLinkEvent` (records the payment, overpayment issue, resolves claims, receipt), the link sender for the tool |
| `apps/voice/src/server.ts` | `POST /razorpay/webhook`, reading JSON as raw text in its own scope |
| `apps/voice/src/tools.ts` | `send_payment_link` |
| Dashboard `tenants/[id]` | Send payment link button, open-link card, Razorpay label on payments |
| Env | `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` (voice server and dashboard) and `RAZORPAY_WEBHOOK_SECRET` (voice server). They stay optional: without them, links, the tool and the webhook are off and the dashboard hides the link button, so `npm run dev` still starts. |

### Testing in test mode

1. In the Razorpay Dashboard (Test mode), create the test API keys and a webhook for `payment_link.paid`, `payment_link.partially_paid`, `payment_link.expired` and `payment_link.cancelled` pointing at the tunnel. Put the keys and webhook secret in `.env.local`.
2. Send a link to your own tenant, pay part of it with a test card, then the rest.

## Acceptance criteria

- [ ] A full payment through the link records one Razorpay payment and marks the month Paid, without anyone touching it.
- [ ] A partial payment records the amount and shows Partly paid (or Overdue), and the same link takes the rest.
- [ ] A repeated or forged webhook doesn't create a payment.
- [ ] The receipt reaches WhatsApp with the right amount and what's left (inside the Sandbox window).
- [ ] Reminders, the Send payment link button and the AI tool all send a working link. The AI sends it only when the tenant agrees.
- [ ] `npm run lint`, `npm run test` and `npm run build` pass. Works on a 360px-wide screen.

## Verification

1. `npm run test`:
   - signature check (good, bad, wrong secret, changed body)
   - payload parsing
   - reuse, replace and create link decisions
   - receipt text
   - the webhook: one payment, a duplicate, an unknown link, a non-captured payment, overpayment
   - the tool
   - the create and cancel requests, with a fake fetch
2. **Simulated webhook** against the real database on a demo tenant, signed with the real secret, then cleaned up.
3. **Real test-mode payment** with a Razorpay test card, through the tunnel.

## Decisions after review

1. Try the ngrok domain for the webhook first; zrok or the Railway deploy only if Razorpay rejects it.
2. The landlord absorbs Razorpay's fee; the month counts as paid in full.
3. Minimum first payment ₹500.

## Notes from the build

- The webhook answers 500 if saving fails, so Razorpay retries; anything else that's signed gets 200.
- Receipts aren't sent to demo, paused or archived tenants.
- The AI may offer the link once, and never asks for card or UPI details.

## Changelog

- 2026-12-08: Drafted. Razorpay facts checked against the Payment Links, partial payments, webhooks and test mode docs.
- 2026-12-08: Approved (ngrok first, landlord absorbs fees, ₹500 minimum) and built.
