# CLAUDE.md

## Project overview

**Kiraya** ("rent" in Hindi) is a rent-tracking app for Indian landlords. It replaces the Excel sheet: the landlord sees who has paid, and Kiraya chases the rest automatically. It sends WhatsApp reminders and makes AI voice calls in Hindi, English or Hinglish, then updates each tenant's record from the conversation.

**Problem:** Landlords with many tenants track rent by hand, send reminders one by one, make awkward follow-up calls and lose track of who promised to pay when.

**This app is for the landlord only.** Tenants never log in or use the app. They only receive WhatsApp messages and phone calls.

The landlord can:

- Add and manage tenants (name, phone, unit, rent, due day, language)
- See each tenant's status: **Paid · Partly paid · Promised · Pending · Overdue · Needs check**
- See payment history, promises, call summaries, transcripts and recordings
- Trigger reminders or a call manually
- Get alerts for broken promises, disputes and issues tenants raise

**Out of scope:** tenant app or login, multiple landlords, rent agreements, legal notices, late fees, accounting.

## Tech stack

- **Next.js** (App Router) + **TypeScript**, **Tailwind CSS** + **shadcn/ui**: landlord dashboard
- **Node.js + TypeScript** (Fastify): voice server for TwiML, the Conversation Relay WebSocket, webhooks and the scheduler
- **Twilio**: Voice, Conversation Relay, WhatsApp
- **Google Gemini** (`gemini-3.5-flash-lite` by default): the AI agent, with tool use and streaming
- **Supabase**: database, landlord login, realtime updates
- **Razorpay Payment Links**: tenant payments, auto-confirmed by webhook
- Hosted on **Vercel** (dashboard) and **Railway** (voice server)

We are on free or low-cost plans. Do not add paid or new external services without asking.

## Key principles

- **Twilio only for communication.** All calls and WhatsApp messages go through Twilio. Use Conversation Relay with Deepgram `nova-3` (`multi`) for listening and Twilio-provided voices for speaking.
- **Fast, natural calls.** Stream replies, keep them to 1–2 short sentences, and aim for under 1 second before the tenant hears a reply. Handle interruptions.
- **Hinglish-native.** Reply in the tenant's language. Write Hindi in Devanagari (one exception: on WhatsApp, reply in Roman Hinglish to a tenant who writes it). Remember each tenant's preference.
- **Honest and polite.** The agent says it is the landlord's AI assistant. It calls only between 9 AM and 8 PM IST, never threatens, and stops if a tenant asks it to.
- **The database is the truth.** The AI never invents amounts or dates; it reads and writes only through tools. Only a verified Razorpay webhook or the landlord (recording cash or direct UPI in the dashboard) records a payment; the AI never does.
- **Laptop-first, works on phones, and fast.** The landlord mainly uses a laptop, so design every screen for a wide window first (columns, top navigation). Every screen must still work well on a phone down to 360px wide.
- **Secure.** Verify Twilio and Razorpay webhook signatures, keep secrets on the server, and treat tenant data as private (India's DPDP rules).

## Commands

```bash
npm run dev         # Dashboard (localhost:3000) + voice server (localhost:8080)
npm run tunnel      # ngrok URL for Twilio during development
npm run db:migrate  # Apply Supabase migrations
npm run db:seed     # Load demo tenants
npm run lint        # ESLint
npm run test        # Vitest
npm run build       # Production build
```

Env vars: copy `.env.example` to `.env.local`.

## Build plan

Build features in the order below. Each phase must meet its acceptance criteria before the next one starts, and each needs a spec in `specs/` before work begins. Phases 1–9 form the core product.

| # | Phase | Scope | Acceptance criteria |
| --- | --- | --- | --- |
| 1 | Setup | Dashboard and voice server apps, env vars, ngrok tunnel | Both apps run locally and connect to all services |
| 2 | Database | Tenants, rent cycles, payments, promises, interactions, issues; status enum; seed data | Schema migrated and 20 demo tenants seeded |
| 3 | Tenant management | Landlord login; create, edit and delete tenants; monthly rent cycles | Landlord can manage tenants on a mobile screen |
| 4 | Dashboard home | Tenant list with status, totals (collected, pending, overdue), filter and search | Usable on a 360px-wide screen |
| 5 | Voice call (English) | Outbound call, Conversation Relay WebSocket, streamed LLM replies, interruption handling | Natural English conversation on a real phone |
| 6 | Tenant context | Tenant record in agent prompt, AI disclosure, concise replies | Agent greets the tenant by name and states correct dues |
| 7 | Agent tools | Record promise, mark payment claimed, log issue, end call | Call outcomes update the database correctly |
| 8 | Multilingual | Deepgram `nova-3` `multi`, Hindi and English voices, mid-call switching, saved preference | Hindi and Hinglish calls sound natural |
| 9 | Call records | Transcript, recording, structured summary, automatic status update, call history | Every call is reviewable on the tenant page |
| 10 | WhatsApp | Reminder templates (Sandbox first), AI handling of tenant replies | Reminders delivered and replies handled |
| 11 | Payments | Razorpay links (full or partial) sent on WhatsApp, including mid-call; verified webhook; receipts | Payment through the link marks the tenant as paid |
| 12 | Scheduler | Reminder ladder (due − 3 days, due date, due + 2 days, promise + 1 day); 9 AM–8 PM IST; max 1 call per day; opt-out | Full reminder cycle runs without manual action |
| 13 | Realtime and alerts | Live status updates; alerts for broken promises, disputes, issues, payments needing verification | Dashboard updates without a page refresh |
| 14 | Call handling | Voicemail detection and retry, transfer to landlord, inbound caller recognition | Edge cases handled gracefully |
| 15 | Hardening and deployment | Error handling, security review, latency tuning (under 1 s), deploy to Vercel and Railway | End-to-end flow works on production URLs |

## Specs

Feature specs live in [`specs/`](specs/README.md) and are the source of truth for behaviour, including the data model, reminder schedule, call flow, agent prompt and tools, payments and dashboard. Read the relevant spec before building a feature, and update it when a decision changes.

## Working rules

- Keep changes small and explain what changed.
- Ask before adding dependencies or changing Twilio, payment or agent-safety logic.
- Test voice changes with a real call before saying a task is done.
- Make sure lint, tests and the build pass before saying a task is done.
- Never commit secrets or real tenant data.
