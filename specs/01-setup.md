# 01: Setup

**Status:** Approved
**Depends on:** none

## Goal

Create the two apps (landlord dashboard and voice server) in one repo, with env vars and an ngrok tunnel, so that both run locally and can reach every external service. Every later phase builds on this.

## Scope

- Monorepo with npm workspaces: dashboard app, voice server app, shared package.
- Root scripts from `CLAUDE.md`: `dev`, `tunnel`, `db:migrate`, `db:seed`, `lint`, `test`, `build`.
- TypeScript, ESLint and Vitest set up once and shared.
- `.env.example` with every env var, and env validation at startup.
- Health checks that prove each service is reachable.
- Placeholder dashboard page.

## Out of scope

| Item | Phase |
| --- | --- |
| Database schema, migrations and seed data | 2 |
| Landlord login | 3 |
| Real UI (tenant list, totals) | 3–4 |
| Real calls, Conversation Relay | 5 |
| WhatsApp messages | 10 |
| Payment links and webhooks | 11 |
| Deployment to Vercel and Railway | 15 |

## Decisions

| Decision | Reason |
| --- | --- |
| **Monorepo with npm workspaces** (no Turborepo or pnpm) | One `npm run dev` starts both apps; shared types; npm is already installed, so no new tools. |
| **Node 22 LTS**, pinned in `.nvmrc` and `engines` | Matches the installed version (v22.13.0) and supports `--env-file`. |
| **One `.env.local` at the repo root** | One place for secrets. The dashboard loads it with `@next/env` in `next.config.ts`; the voice server with Node's `--env-file`. No extra dependency. |
| **Hosted Supabase (free tier)**, CLI run through `npx supabase` | No Docker needed; the same project is used for dev until deployment. |
| **Env validated with zod in `packages/shared`** | The app fails fast with a clear message naming the missing var. Values are never printed. |
| **Strict TypeScript**, shared `tsconfig.base.json` | Catch errors early; one config to maintain. |
| **ngrok free static domain** | The URL stays the same between restarts, so Twilio webhooks don't need updating each time. |
| **Default model `gemini-3.5-flash-lite`** via `GEMINI_MODEL` | Switched from Claude in phase 5 (landlord's choice); fastest to first word. |
| **`packages/shared` ships TypeScript source** (no build step) | The dashboard compiles it via `transpilePackages`; the voice server runs it through `tsx`. Imports use `.ts` extensions. |
| **Voice server runs with `tsx`** in dev and production; its `build` is a type check | No bundler needed. Phase 15 can add a compiled build if startup time matters. |

## Details

### Repo layout

```
kiraya/
├─ apps/
│  ├─ dashboard/        Next.js (App Router) + TS + Tailwind + shadcn/ui   → localhost:3000
│  └─ voice/            Fastify + TS: TwiML, Conversation Relay WS,
│                       webhooks, scheduler                                → localhost:8080
├─ packages/
│  └─ shared/           Env schema, status enum, shared types (DB types from phase 2)
├─ supabase/            migrations/ and seed.sql (from phase 2)
├─ specs/
├─ .env.example
├─ .nvmrc
├─ package.json         workspaces + root scripts
├─ tsconfig.base.json
└─ eslint.config.mjs
```

### Root scripts

| Script | Does |
| --- | --- |
| `npm run dev` | Starts dashboard (:3000) and voice server (:8080) together, with labelled output. |
| `npm run tunnel` | Opens the ngrok static domain to localhost:8080. |
| `npm run db:migrate` | Stub in phase 1 (prints "no migrations yet"). Runs `npx supabase db push` from phase 2. |
| `npm run db:seed` | Stub in phase 1. Loads demo tenants from phase 2. |
| `npm run lint` | ESLint across all workspaces. |
| `npm run test` | Vitest across all workspaces. |
| `npm run build` | Production build of the shared package, dashboard and voice server. |

### Env vars

`.env.example` lists every var with an empty value and a short comment. Real values go only in `.env.local`, which git ignores.

| Var | Used by | Server only | Notes |
| --- | --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | both | no | Project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | dashboard | no | Safe in browser; protected by RLS (phase 2) |
| `SUPABASE_SERVICE_ROLE_KEY` | voice | **yes** | Bypasses RLS. Never sent to the browser. |
| `TWILIO_ACCOUNT_SID` | voice | yes | |
| `TWILIO_AUTH_TOKEN` | voice | yes | Also used to verify Twilio signatures |
| `TWILIO_PHONE_NUMBER` | voice | yes | E.164, e.g. `+1…` or `+91…` |
| `TWILIO_WHATSAPP_FROM` | voice | yes | Sandbox number first, e.g. `whatsapp:+14155238886` |
| `GEMINI_API_KEY` | voice | yes | Google AI Studio key |
| `GEMINI_MODEL` | voice | yes | Default `gemini-3.5-flash-lite` |
| `RAZORPAY_KEY_ID` | voice | from phase 11 | Test mode key |
| `RAZORPAY_KEY_SECRET` | voice | from phase 11 | |
| `RAZORPAY_WEBHOOK_SECRET` | voice | yes | Used from phase 11 |
| `NGROK_AUTHTOKEN` | tunnel | yes | |
| `NGROK_DOMAIN` | tunnel | yes | Free static domain |
| `PUBLIC_VOICE_URL` | voice | yes | `https://<ngrok domain>` in dev, Railway URL in prod |
| `DASHBOARD_URL` | both | yes | Links in alerts, messages and password-reset emails (phase 3) |
| `LANDLORD_PHONE` | voice | yes | For transfers and alerts (phase 14) |
| `TZ_DEFAULT` | both | no | `Asia/Kolkata` |

Vars only needed by later phases (`RAZORPAY_WEBHOOK_SECRET`, `LANDLORD_PHONE`) are **optional** in phase 1, so validation does not block startup.

### Health checks

**Voice server**

- `GET /health` returns `{ "ok": true }` with no external calls. Used by ngrok checks and, later, by Railway.
- `GET /health/services` runs one read-only check per service, in parallel, each with a 5-second timeout. It returns `ok` or a short error per service and never includes a secret or a full error body.

| Service | Check |
| --- | --- |
| Supabase | Admin auth API: list users with page size 1 (works before any tables exist) |
| Twilio | Fetch the account by `TWILIO_ACCOUNT_SID` |
| Gemini | Read the configured model's metadata (uses no tokens) |
| Razorpay | List payments with count 1 (test mode) |
| ngrok | Request `PUBLIC_VOICE_URL/health` from outside and expect `{ "ok": true }` |

Example response:

```json
{
  "supabase": "ok",
  "twilio": "ok",
  "gemini": "ok",
  "razorpay": "ok",
  "tunnel": "error: timeout"
}
```

`/health/services` is enabled only when `NODE_ENV` is not `production`. Phase 15 decides whether production keeps it behind a token.

**Dashboard**

- `GET /api/health` checks Supabase's auth health endpoint with the anon key and returns `{ "ok": true, "supabase": "ok" }`.
- The home page is a mobile-friendly placeholder: app name and a link to `/api/health`.

### Dependencies (to approve before installing)

None are installed until approved.

| Package | Where | Why |
| --- | --- | --- |
| `next`, `react`, `react-dom` | dashboard | Framework |
| `tailwindcss`, shadcn/ui (via its CLI) | dashboard | Styling and components |
| `@supabase/supabase-js` | dashboard, voice | Database and auth client |
| `fastify`, `@fastify/websocket`, `@fastify/formbody` | voice | HTTP server, Conversation Relay WS, Twilio form posts |
| `twilio` | voice | Calls, WhatsApp, signature checks |
| (none: Gemini is called with `fetch`) | voice | AI agent |
| `razorpay` | voice | Payment links |
| `zod` | shared | Env validation (later also tool input validation) |
| `typescript`, `tsx` | dev, root | Types; run the voice server in dev |
| `eslint` + `typescript-eslint`, `eslint-config-next` | dev, root | Linting |
| `vitest` | dev, root | Tests |
| `concurrently` | dev, root | Run both apps in `npm run dev` |
| `@ngrok/ngrok` | dev, root | Tunnel (`npm run tunnel`) |

Also added during setup:
- `@next/env` (Next's own env loader, for the root `.env.local`)
- `@eslint/js` and `@types/node@22`, `@types/react`, `@types/react-dom`
- shadcn/ui's own dependencies, added by `shadcn init` (style `base-nova`): `@base-ui/react`, `class-variance-authority`, `cn` (shadcn's class merger, replaces clsx + tailwind-merge), `lucide-react`, `tw-animate-css`, `shadcn`

`next dev` writes `apps/dashboard/AGENTS.md` (Next.js's notes for coding agents). It is kept in the repo.

### Accounts needed

- Supabase: a free project.
- Twilio: a trial account with a voice-capable number and the WhatsApp Sandbox joined. Trial accounts can only call verified numbers.
- Google Gemini: an AI Studio API key.
- Razorpay: test mode keys.
- ngrok: a free account with a claimed static domain.

## Acceptance criteria

- [ ] `npm install` at the root completes with no errors.
- [ ] `npm run dev` starts the dashboard on http://localhost:3000 and the voice server on http://localhost:8080.
- [ ] Starting with a required env var missing fails with a message naming that var, and no secret values are printed.
- [ ] `npm run tunnel` exposes the voice server; `https://<ngrok domain>/health` returns `{ "ok": true }`.
- [ ] `GET /health/services` reports `ok` for Supabase, Twilio, Gemini, Razorpay and the tunnel.
- [ ] `GET /api/health` on the dashboard reports Supabase `ok`.
- [ ] The placeholder home page looks right at 360px wide.
- [ ] `npm run lint`, `npm run test` (at least one smoke test per app and one for env validation) and `npm run build` all pass.
- [ ] `.env.example` is committed with no values; `.env.local` is ignored by git.

## Verification

1. Fresh clone, then `npm install`.
2. Copy `.env.example` to `.env.local` and fill it in.
3. `npm run dev`, then open http://localhost:3000 and http://localhost:3000/api/health.
4. In a second terminal, `npm run tunnel`, then open `https://<ngrok domain>/health` from a phone on mobile data.
5. `curl http://localhost:8080/health/services` and confirm all five are `ok`.
6. Blank out `GEMINI_API_KEY` and restart; confirm the error names the var.
7. `npm run lint && npm run test && npm run build`.
8. `git status` shows `.env.local` is not tracked.

## Open questions

None. Resolved on 2026-12-06:

1. **ngrok:** use the `@ngrok/ngrok` npm package, so `npm install` covers the tunnel.
2. **Twilio number webhooks:** use the free ngrok static domain (`NGROK_DOMAIN`). The number's voice URL is set once; the exact paths are fixed in phase 5.
3. **AI model:** now Google Gemini `gemini-3.5-flash-lite` (phase 5).

## Changelog

- 2026-12-06: First draft.
- 2026-12-06: Open questions resolved; status set to Approved.
- 2026-12-06: Built. Recorded the shared-package and `tsx` decisions, the Razorpay check (payments, not payment links), and the extra dependencies. Waiting on real keys to verify the service checks.
- 2026-12-06: Phase 5 replaced Anthropic with Google Gemini (`GEMINI_API_KEY`, `GEMINI_MODEL`); the service check now reads the Gemini model.
- 2026-12-06: Live testing fixes: the dashboard's `loadEnvConfig` call needed `forceReload` (Next had already cached env for the app folder, so the root `.env.local` was ignored); Razorpay keys are optional until phase 11 (the service check reports `not configured`).
