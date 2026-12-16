# 06: Tenant context

**Status:** Approved
**Depends on:** [02-database.md](02-database.md), [05-voice-call.md](05-voice-call.md)

## Goal

The agent knows who it is calling and what they owe. It greets the tenant by name, says it is the landlord's AI assistant, and states the correct dues straight from the database, in short spoken replies.

## Scope

- Load a small, read-only "call context" for the tenant when the call connects.
- A personal welcome greeting that includes the AI disclosure.
- A system prompt built from the context, with clear rules about using only those facts.
- Amounts and dates formatted in code, so the model copies them instead of calculating.
- Shorter, tighter replies.

## Out of scope

| Item | Phase |
| --- | --- |
| Changing anything during the call (promise, payment claim, issue, end call) | 7 |
| Hindi and Hinglish, and using the tenant's saved language | 8 |
| Transcript, summary, recording | 9 |
| Payment links during the call | 11 |

## Decisions

| Decision | Reason |
| --- | --- |
| **The context is built once, in code, when the call connects** (at the TwiML request for the greeting, and at relay `setup` for the prompt). It is not reloaded during the call. | One read per call keeps replies fast. Dues don't change mid-call until phase 7 adds tools. |
| **Amounts and dates are worked out in code and written into the prompt as spoken text** ("twelve thousand rupees" as `₹12,000`, "10 December"). The model is never asked to add or subtract. | "The database is the truth": the model only repeats numbers, so it can't get the sums wrong. |
| **Facts given to the model:** tenant's first name, unit, landlord's name, today's date (IST), and for the current month: rent due, amount paid, balance, due date, status. Also any open promise (amount and date), and the total still unpaid from earlier months. | This is enough to state the dues and answer "how much and by when". |
| **Not given:** phone number, tenant notes, payment history line by line, other tenants. | Least data needed (DPDP). The landlord's notes are private, and they could also carry text that steers the model. |
| **Identity check before dues.** The greeting asks whether it is speaking to the tenant by first name. Dues are mentioned only after the person confirms. If it's someone else, the agent asks them to pass on that the landlord's assistant called, and says goodbye without any amounts. | Rent details are personal data, and a family member or a wrong number may answer. |
| **Greeting asks for the tenant by name, like a person would:** "Hello, kya meri baat {first name} ji se ho rahi hai?" (English tenants: "Hello, am I speaking with {first name} ji?"). After the tenant confirms ("Ji bataiye"), the agent's first reply introduces itself: "Namaste {name} ji, main Kiran, {landlord surname} ji ki AI assistant, rent ke baare mein call kiya tha." | The landlord asked for a natural, human opening. The AI disclosure moves from the greeting to the first reply after the tenant confirms who they are. That reply is written by the model, so the prompt requires it and the simulated calls check it every time. "{name} ji se baat ho rahi hai" doesn't assume a gender. |
| **The agent is "Shanaya" (was "Kiran" until 2026-12-15), female, speaking with Google's `en-IN-Chirp3-HD-Aoede` voice** (`PERSONA` and `RELAY_CONFIG` in `relay-config.ts`) | A name sounds human, and the AI disclosure still comes in the same line. Hindi verbs need a gender. Twilio's docs list Aoede as a female en-IN voice, so the persona matches it. The default ElevenLabs voice's gender isn't documented. |
| **Filler if the reply is slow to start:** after 1.5 s with no words, code speaks a short filler ("Ji, ek second.", "Hmm, achha.", rotating; English: "One moment."). After 10 s it gives up and asks the tenant to repeat ("Maaf kijiye, line thodi slow hai…"). | Gemini's free tier often took 1–6 s (and sometimes much longer) to start. A person would fill the pause rather than go silent. The lines are spoken by code, in the tenant's language. |
| **A rate-limited Gemini request (HTTP 429) is retried once after 1 s** | The free tier limits requests per minute. The filler covers the wait. |
| **No calls to tenants whose current month is Needs check** (`checkCallAllowed`). If one is reached anyway, the agent says the landlord is checking and doesn't ask for money. | Needs check means a payment was claimed or something is disputed. Chasing that tenant for money would be wrong. |
| **Speaks the tenant's saved language:** Hinglish (in Roman letters) for `hi` and `hinglish`, Indian English for `en`, and follows the tenant if they switch | Natural from the first line. Phase 8 does proper Hindi (Devanagari, Hindi voice, `multi` listening). |
| **Never guesses the tenant's gender:** in Hindi it always uses the respectful plural ("aap kab tak de payenge?") | Simulated calls showed the model guessing a gender from the name. |
| **If nothing is due** (status Paid, or a balance of zero), the agent thanks the tenant and doesn't ask for money. | So it never chases someone who has paid. In practice the scheduler (phase 12) won't call them. |
| **Replies:** 1–2 short sentences, acknowledging the tenant first ("Achha", "Ji, theek hai"), one thing at a time, `maxOutputTokens` lowered from 300 to 120. Amounts are written exactly as given (₹7,000), and the voice reads them out. | Keeps calls quick and natural, and stops long answers being read out. |
| **If anything in the context is missing** (no current cycle, for example), the agent says the landlord will share the details, instead of guessing. | Never invent amounts or dates. |
| **Names are cleaned before they go in the prompt:** first word only, letters only, at most 40 characters. | Stops a strange name from breaking the prompt. |

## Details

### Call context (`apps/voice/src/call-context.ts`)

```ts
interface CallContext {
  tenantName: string | null;        // cleaned first name, "Ravi"
  language: "hi" | "en" | "hinglish";
  unit: string;                     // "Flat 2B"
  landlordName: string | null;      // cleaned surname, "Sharma" (said as "Sharma ji")
  today: string;                    // "8 December 2026", IST
  current: null | {
    month: string;                  // "December 2026"
    dueDate: string;                // "10 December"
    amountDue: string;              // "₹12,000"
    amountPaid: string;             // "₹5,000"
    balance: string;                // "₹7,000"
    balancePaise: number;
    status: RentStatus;             // "partly_paid"
  };
  openPromise: null | { amount: string; date: string };
  earlierUnpaid: string | null;     // "₹3,000" or null
}
```

- `loadCallContext(db, interactionId, now)` finds the interaction's tenant, then `loadTenantContext(db, tenantId, now)` reads the tenant, the landlord row, the current-month cycle, any open promise, and the sum of balances on earlier cycles that aren't Paid.
- It is built from the data by a pure function, `buildCallContext(rows, now)`, which is unit tested.
- Money is formatted with `formatINR`. Dates use the IST helpers in `packages/shared/src/dates.ts`.

### Where it's used

1. `POST /twilio/twiml` loads the context and puts the personal greeting in the TwiML. If loading fails, it uses the phase 5 greeting.
2. Relay `setup` loads the context after the claim. `SYSTEM_PROMPT_EN` becomes `buildSystemPrompt(context)`: the phase 5 rules, plus the identity rule, plus a "Facts for this call" block. The session passes the prompt to `reply`.
3. If loading fails at `setup`, the call goes on with the phase 5 prompt (no facts), and an error is logged with the interaction ID only.

### Prompt facts block (example)

```
Facts for this call (the only facts you may state):
- Tenant: Ravi, Flat 2B. Landlord: Mr Sharma. Today is 8 December 2026.
- December 2026 rent: ₹12,000, due 10 December. Paid so far: ₹5,000. Balance: ₹7,000. Status: partly paid.
- Open promise: ₹7,000 by 12 December.
- Unpaid from earlier months: none.
Rules: confirm you are speaking with Ravi before mentioning any amount. Never state an amount or date that isn't above.
```

## Acceptance criteria

- [ ] The greeting uses the tenant's first name and says it is the landlord's AI assistant.
- [ ] After the tenant confirms who they are, the agent states the correct balance and due date for the current month, matching the dashboard.
- [ ] If the person says they aren't the tenant, no amount is spoken.
- [ ] An open promise and earlier unpaid months are mentioned correctly when relevant.
- [ ] A Paid tenant is thanked and not asked for money.
- [ ] Asked about something not in the facts, the agent says the landlord will follow up, and doesn't make anything up.
- [ ] Replies are 1–2 short sentences.
- [ ] `npm run lint`, `npm run test` and `npm run build` pass.

## Verification

1. `npm run test`:
   - `buildCallContext` cases: paid, partly paid, promised, overdue with earlier arrears, no current cycle, missing landlord name, odd names.
   - `buildSystemPrompt` contains exactly the facts.
   - The TwiML greeting and its fallback.
2. **Simulated call against real Gemini and real Supabase.** This extends the phase 5 end-to-end script, because Conversation Relay isn't available on the free trial. It runs one demo tenant of each status through:
   - "yes it's me, how much do I owe?"
   - "I'm his brother"
   - "can you reduce my rent?"

   It checks the spoken amounts against the database.
3. **Real phone call** once Conversation Relay is enabled on the Twilio account. This is the same open item as phase 5.

## Open questions

- None. (Listen on the first real call for how the Aoede voice reads Hinglish in Roman letters. Phase 8 may move Hindi to a `hi-IN` voice.)

## Changelog

- 2026-12-08: Drafted and approved. The landlord asked for a human-style opening ("Hello, kya Ravi ji bol rahe hain?" → "Ji bataiye" → then rent), so the greeting asks for the tenant by name and the agent introduces itself as the AI assistant right after the tenant confirms. Uses the landlord's name ("Sharma ji") and mentions earlier unpaid months once.
- 2026-12-08: Built. `call-context.ts` (facts, greeting, prompt), per-call prompt in `RelaySession`, personal greeting in `/twilio/twiml`, `PERSONA` in `relay-config.ts`. Simulated calls with real Gemini and real demo tenants (paid, partly paid, promised, pending, overdue, needs check; Hinglish, Hindi and English): every amount matched the database, no amount was given to "the brother" even after three requests, the AI disclosure came every time, no gender was guessed after the prompt fix, and English tenants got English. Gemini's free tier was slow during testing: even a 14-token request took 1–6.5 s to the first word (0.4–1.1 s on 6 December), so the delay was Google's, not the prompt's. Real-phone test waits on Conversation Relay, as in phase 5.
- 2026-12-08: Follow-ups from testing. Voice switched to Google `en-IN-Chirp3-HD-Aoede` (documented female, generative). Added the slow-reply filler and 10 s give-up, a one-time retry on HTTP 429, and Hinglish code-spoken lines (filler, slow line, fallback). Needs check tenants are no longer called, and the prompt tells the agent not to chase them. Gender rule widened (no "chahti", "karoge" and similar), with exact neutral example phrases. Model comparison on the free tier (median time to first word): 2.5-flash-lite 0.7 s, 3.1-flash-lite 1.0 s with 18–44 s outliers and longer, pushier replies, 3.5-flash-lite 2.1 s. Kept 3.5-flash-lite for reply quality. Simulated calls re-run: correct amounts, no amounts to "the brother", disclosure every time, no gender guessed.
