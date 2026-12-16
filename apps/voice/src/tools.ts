import { formatINR, istToday } from "@kiraya/shared";
import type { ToolKit, ToolResult } from "./agent.ts";
import type { Db } from "./db.ts";

// What the agent can change during a call. specs/07-agent-tools.md
// The model supplies only amounts, dates and words. Tenant, month and call come from the session.
// There is deliberately no payment tool: the AI never records a payment.

export interface ToolScope {
  tenantId: string;
  /** This month's rent cycle; null if there isn't one. */
  cycleId: string | null;
  interactionId: string;
  /** They already missed the allowed number of promised dates (specs/17-call-guardrails.md). */
  noMorePromises?: boolean;
}

export const PROMISE_MAX_DAYS = 30;
export const CLAIM_MAX_DAYS_AGO = 60;
const ISSUE_KINDS = ["maintenance", "complaint", "dispute", "other"] as const;
const END_REASONS = ["done", "wrong_person", "wrong_number", "asked_to_stop", "call_later"] as const;
const METHODS = { upi: "UPI", cash: "cash", bank: "bank transfer", other: "another way" } as const;

export const TOOL_DECLARATIONS = [
  {
    name: "record_promise",
    description: "Save the tenant's promise to pay this month's rent by a date. Call it as soon as they give a date, then repeat the saved promise to them exactly as returned.",
    parameters: {
      type: "OBJECT",
      properties: {
        date: { type: "STRING", description: "Date they will pay by, YYYY-MM-DD, from the calendar in the facts." },
        amount_rupees: { type: "INTEGER", description: "Whole rupees they will pay. Leave out if they will pay the full balance." },
      },
      required: ["date"],
    },
  },
  {
    name: "mark_payment_claimed",
    description: "The tenant says the payment has already been made. Never when they say they can't pay or haven't paid, or only want it marked paid. Saves it for the landlord to check. It does not mark the rent paid.",
    parameters: {
      type: "OBJECT",
      properties: {
        amount_rupees: { type: "INTEGER", description: "Whole rupees they say they paid, if they said." },
        paid_on: { type: "STRING", description: "Date they say they paid, YYYY-MM-DD, if they said." },
        method: { type: "STRING", enum: Object.keys(METHODS), description: "How they say they paid, if they said." },
      },
    },
  },
  {
    name: "log_issue",
    description: "Save something the tenant wants the landlord to know: a repair (maintenance), a complaint, a disagreement about the rent amount (dispute), or anything else (other).",
    parameters: {
      type: "OBJECT",
      properties: {
        kind: { type: "STRING", enum: [...ISSUE_KINDS] },
        description: { type: "STRING", description: "One short sentence in English describing what the tenant said." },
      },
      required: ["kind", "description"],
    },
  },
  {
    name: "end_call",
    description: "Hang up. Call it whenever the call should end, then say a short goodbye.",
    parameters: {
      type: "OBJECT",
      properties: { reason: { type: "STRING", enum: [...END_REASONS] } },
      required: ["reason"],
    },
  },
];

/** WhatsApp has no call to end; the tenant can ask to stop all contact instead (specs/10-whatsapp.md). */
const STOP_CONTACT = {
  name: "stop_contact",
  description: "The tenant does not want any more reminders, messages or calls. Pauses all contact. Then say a short, polite goodbye.",
};
export const WHATSAPP_TOOL_DECLARATIONS = [...TOOL_DECLARATIONS.filter((t) => t.name !== "end_call"), STOP_CONTACT];

/** Sends this month's Razorpay link by SMS (specs/11-payments.md). No arguments: the month and amount come from the database. */
const SEND_PAYMENT_LINK = {
  name: "send_payment_link",
  description: "Send the tenant a payment link for this month's rent by SMS (they can pay all or part by UPI or card). Only when they ask for it or agree to it.",
};

/** Puts the call through to the landlord (specs/14-call-handling.md). Calls only, and only when LANDLORD_PHONE is set. */
const TRANSFER = {
  name: "transfer_to_landlord",
  description: "Put the call through to the landlord. Only when the tenant asks to speak to the landlord, or wants to discuss a dispute with them. Then say one short line that you are connecting them now.",
};

/** Sends the link; the error is a plain reason the agent can pass on. */
export type LinkSender = () => Promise<{ ok: true } | { ok: false; error: string }>;

const utc = (date: string) => new Date(`${date}T00:00:00Z`);
const addDays = (date: string, days: number) => new Date(utc(date).getTime() + days * 86_400_000).toISOString().slice(0, 10);
const spokenDate = new Intl.DateTimeFormat("en-IN", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** A real calendar date in [from, to], or null. */
export function checkDate(value: unknown, from: string, to: string): string | null {
  if (typeof value !== "string" || !ISO_DATE.test(value) || Number.isNaN(utc(value).getTime())) return null;
  if (utc(value).toISOString().slice(0, 10) !== value) return null; // 2026-02-30 and the like
  return value >= from && value <= to ? value : null;
}

/** Whole rupees in (0, maxPaise] as paise; null otherwise. */
export function checkRupees(value: unknown, maxPaise: number): number | null {
  if (typeof value !== "number" || !Number.isInteger(value) || value <= 0) return null;
  const paise = value * 100;
  return paise <= maxPaise ? paise : null;
}

/** Plain text for a description: no control characters, single spaces, at most 300 characters. */
export function cleanText(value: unknown): string | null {
  if (typeof value !== "string") return null;
  // eslint-disable-next-line no-control-regex
  const text = value.replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 300);
  return text.length >= 5 ? text : null;
}

const notSaved = (reason: string): ToolResult => ({ response: { error: `Not saved: ${reason}` }, note: `Not saved: ${reason.split(". ")[0]!.replace(/\.$/, "")}` });
const failed: ToolResult = { response: { error: "Not saved: something went wrong. Say the landlord will follow up." }, note: "Not saved: something went wrong" };

export function createToolKit(
  db: Db,
  scope: ToolScope,
  now: () => Date = () => new Date(),
  channel: "call" | "whatsapp" = "call",
  sendLink?: LinkSender,
  canTransfer = false,
): ToolKit {
  const declarations = [
    ...(channel === "call" ? TOOL_DECLARATIONS : WHATSAPP_TOOL_DECLARATIONS),
    ...(sendLink ? [SEND_PAYMENT_LINK] : []),
    ...(channel === "call" && canTransfer ? [TRANSFER] : []),
  ];
  // Same as the dashboard's Pause contact; the landlord can resume.
  const pauseContact = async (why: string) => {
    await db.from("tenants").update({ opted_out_at: now().toISOString() }).eq("id", scope.tenantId).is("opted_out_at", null);
    await addIssue("other", why, false);
  };
  const addIssue = async (kind: "payment_claim" | (typeof ISSUE_KINDS)[number], description: string, withCycle: boolean) => {
    const { error } = await db.from("issues").insert({
      tenant_id: scope.tenantId,
      rent_cycle_id: withCycle ? scope.cycleId : null,
      interaction_id: scope.interactionId,
      kind,
      description,
    });
    return !error;
  };

  const tools: Record<string, (args: Record<string, unknown>) => Promise<ToolResult>> = {
    async record_promise(args) {
      if (scope.noMorePromises) return notSaved("the dates they promised earlier passed without payment. Say you can't note another date and ask them to talk to the landlord directly.");
      if (!scope.cycleId) return notSaved("this month's rent isn't set up. Say the landlord will follow up.");
      const { data: cycle, error } = await db.from("rent_cycles").select("amount_due_paise, amount_paid_paise").eq("id", scope.cycleId).maybeSingle();
      if (error || !cycle) return failed;
      const balance = cycle.amount_due_paise - cycle.amount_paid_paise;
      if (balance <= 0) return notSaved("nothing is due this month.");
      const today = istToday(now());
      const date = checkDate(args.date, today, addDays(today, PROMISE_MAX_DAYS));
      if (!date) return notSaved(`the date must be between today and ${PROMISE_MAX_DAYS} days from now. Ask for the date again.`);
      const amount = args.amount_rupees === undefined ? balance : checkRupees(args.amount_rupees, balance);
      if (!amount) return notSaved(`the amount must be more than ₹0 and at most the balance of ${formatINR(balance)}. Ask again.`);

      const insert = await db.from("promises").insert({
        tenant_id: scope.tenantId,
        rent_cycle_id: scope.cycleId,
        interaction_id: scope.interactionId,
        amount_paise: amount,
        promised_date: date,
      });
      if (insert.error) return failed;
      const saved = `${formatINR(amount)} by ${spokenDate.format(utc(date))}`;
      return { response: { result: `Saved: ${saved}. Repeat this to the tenant.` }, note: `Promise saved: ${saved}` };
    },

    async mark_payment_claimed(args) {
      if (!scope.cycleId) return notSaved("this month's rent isn't set up. Say the landlord will follow up.");
      const today = istToday(now());
      const amount = args.amount_rupees === undefined ? null : checkRupees(args.amount_rupees, Number.MAX_SAFE_INTEGER);
      const paidOn = args.paid_on === undefined ? null : checkDate(args.paid_on, addDays(today, -CLAIM_MAX_DAYS_AGO), today);
      const method = typeof args.method === "string" && args.method in METHODS ? METHODS[args.method as keyof typeof METHODS] : null;
      const description = `Said on a call they paid ${amount ? formatINR(amount) : "the rent"}${method ? ` by ${method}` : ""}${paidOn ? ` on ${spokenDate.format(utc(paidOn))}` : ""}.`;
      if (!(await addIssue("payment_claim", description, true))) return failed;
      return {
        response: { result: "Saved for the landlord to check. Tell the tenant the landlord will check and confirm. Do not say the rent is paid." },
        note: `Payment claim saved: ${description}`,
      };
    },

    async log_issue(args) {
      const kind = ISSUE_KINDS.find((k) => k === args.kind);
      const description = cleanText(args.description);
      if (!kind) return notSaved(`kind must be one of ${ISSUE_KINDS.join(", ")}.`);
      if (!description) return notSaved("add a short description of what the tenant said.");
      // Only a dispute about the rent ties to this month (and puts it on Needs check).
      if (!(await addIssue(kind, description, kind === "dispute"))) return failed;
      return { response: { result: "Saved. Tell the tenant you will pass it to the landlord." }, note: `Issue saved (${kind}): ${description}` };
    },

    async end_call(args) {
      const reason = END_REASONS.find((r) => r === args.reason) ?? "done";
      if (reason === "asked_to_stop") {
        await pauseContact("Asked on a call not to be called again. Contact paused.");
      } else if (reason === "wrong_number") {
        await addIssue("other", "Answered by someone who says this is a wrong number.", false);
      }
      return {
        response: { result: "Call ending. Now say a short, warm goodbye." },
        end: true,
        note: reason === "asked_to_stop" ? "Call ended: asked not to be called; contact paused" : `Call ended (${reason.replace("_", " ")})`,
      };
    },
  };

  tools.send_payment_link = async () => {
    const sent = await sendLink!();
    if (!sent.ok) return { response: { error: `Couldn't send the link: ${sent.error} Say the landlord will share it.` }, note: `Payment link not sent: ${sent.error}` };
    return { response: { result: "Payment link sent to the tenant by SMS. Tell them to check their messages and they can pay all or part." }, note: "Payment link sent by SMS" };
  };

  tools.transfer_to_landlord = async () => ({
    response: { result: "Connecting now. Say one short line that you're putting them through to the landlord." },
    end: "transfer",
    note: "Put through to the landlord",
  });

  tools.stop_contact = async () => {
    await pauseContact("Asked on WhatsApp not to be contacted again. Contact paused.");
    return { response: { result: "Contact paused. Now say a short, polite goodbye." }, note: "Asked not to be contacted; contact paused" };
  };

  return {
    declarations,
    async run(name, args) {
      const tool = declarations.some((d) => d.name === name) ? tools[name] : undefined;
      if (!tool) return notSaved(`there is no tool called ${name}.`);
      try {
        return await tool(args && typeof args === "object" ? args : {});
      } catch {
        return name === "end_call" ? { response: { result: "Call ending." }, end: true } : failed;
      }
    },
  };
}
