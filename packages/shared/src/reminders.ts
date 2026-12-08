import { istMinutes, istToday, formatMonth } from "./dates.ts";
import { formatINR } from "./money.ts";
import { cleanName, hindiName } from "./names.ts";

// WhatsApp rent reminders. The text is fixed in code (never written by the AI) and shaped like a
// template, so phase 15 can submit it to Meta unchanged. specs/10-whatsapp.md

export const REMINDER_KINDS = ["before_due", "due_today", "overdue", "promise_followup"] as const;
export type ReminderKind = (typeof REMINDER_KINDS)[number];

export interface ReminderCycle {
  due_date: string; // YYYY-MM-DD
  balancePaise: number;
  status: string;
}

/** Which reminder fits today, or null if none should be sent (paid, being checked, or an open promise). */
export function reminderKind(cycle: ReminderCycle, latestPromise: { status: string } | null, today: string): ReminderKind | null {
  if (cycle.balancePaise <= 0 || cycle.status === "paid" || cycle.status === "needs_check" || cycle.status === "promised") return null;
  if (latestPromise?.status === "broken") return "promise_followup";
  if (today < cycle.due_date) return "before_due";
  if (today === cycle.due_date) return "due_today";
  return "overdue";
}

export interface ReminderFacts {
  tenantName: string | null; // cleaned first name
  landlordName: string | null; // cleaned surname
  unit: string;
  month: string; // "December"
  balance: string; // "₹7,000"
  dueDate: string; // "10 December"
  promise?: { amount: string; date: string } | null;
}

/** The reminder text. `hi` (also used for Hinglish tenants) is Devanagari with English words kept. */
export function buildReminder(kind: ReminderKind, f: ReminderFacts, language: "hi" | "en"): string {
  if (language === "en") {
    const hello = `Hello ${f.tenantName ? `${f.tenantName} ji` : "there"},`;
    const ask = "If you've already paid or need more time, just reply here.";
    const body = {
      before_due: `${hello} the ${f.month} rent of ${f.balance} for ${f.unit} is due on ${f.dueDate}. Please pay on time, thank you. ${ask}`,
      due_today: `${hello} the ${f.month} rent of ${f.balance} for ${f.unit} is due today. Please pay today. ${ask}`,
      overdue: `${hello} the ${f.month} rent of ${f.balance} for ${f.unit} is still pending (due ${f.dueDate}). Please pay soon. ${ask}`,
      promise_followup: `${hello} you had said you would pay ${f.promise?.amount ?? f.balance} by ${f.promise?.date ?? f.dueDate}, but ${f.balance} is still pending for ${f.unit}. Please let us know when you can pay.`,
    }[kind];
    const who = f.landlordName ? `${f.landlordName} ji's AI assistant` : "your landlord's AI assistant";
    return `${body}\n\n— Kiran, ${who} (Kiraya)\nReply STOP to stop messages.`;
  }
  const hello = `नमस्ते ${f.tenantName ? `${hindiName(f.tenantName)} जी` : "जी"},`;
  const ask = "अगर आप भेज चुके हैं या थोड़ा time चाहिए, तो यहीं reply करें।";
  const body = {
    before_due: `${hello} ${f.unit} का ${f.month} का rent ${f.balance} ${f.dueDate} को due है। समय पर भेज दीजिए, धन्यवाद। ${ask}`,
    due_today: `${hello} ${f.unit} का ${f.month} का rent ${f.balance} आज due है। कृपया आज भेज दीजिए। ${ask}`,
    overdue: `${hello} ${f.unit} का ${f.month} का rent ${f.balance} अभी बाकी है (due ${f.dueDate})। कृपया जल्दी भेज दीजिए। ${ask}`,
    promise_followup: `${hello} आपने ${f.promise?.date ?? f.dueDate} तक ${f.promise?.amount ?? f.balance} भेजने की बात कही थी, पर ${f.unit} का ${f.balance} अभी बाकी है। कृपया बताइए कब तक भेज पाएंगे।`,
  }[kind];
  const who = f.landlordName ? `${hindiName(f.landlordName)} जी की AI assistant` : "आपके मकान मालिक की AI assistant";
  return `${body}\n\n— Kiran, ${who} (Kiraya)\nमैसेज बंद करने के लिए STOP लिखें।`;
}

// What the landlord's buttons and the scheduler would send, or why they can't. specs/10-whatsapp.md, specs/12-scheduler.md

export interface ReminderRows {
  tenant: { id: string; name: string; phone: string; unit: string; language: string; is_demo: boolean; archived_at: string | null; opted_out_at: string | null };
  landlordName: string | null;
  cycle: { id: string; period: string; due_date: string; amount_due_paise: number; amount_paid_paise: number; status: string } | null;
  latestPromise: { status: string; amount_paise: number; promised_date: string } | null;
}

type Blocked = { ok: false; reason: string };
export type LinkTarget = { id: string; tenantId: string; tenantName: string; phone: string; month: string; balancePaise: number };
export type Reminder = { ok: true; kind: ReminderKind; text: string; phone: string; language: "hi" | "en"; cycle: LinkTarget } | Blocked;
export type LinkCheck = { ok: true; cycle: LinkTarget; firstName: string | null; language: "hi" | "en" } | Blocked;

const dayMonth = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "long", timeZone: "UTC" });
const month = new Intl.DateTimeFormat("en-IN", { month: "long", timeZone: "UTC" });
const utc = (date: string) => new Date(`${date}T00:00:00Z`);

/** Why the landlord's buttons can't contact this tenant now, or null. */
function contactBlocked(t: ReminderRows["tenant"], now: Date): string | null {
  if (t.is_demo) return "Demo tenants are never messaged.";
  if (t.archived_at) return "This tenant is archived.";
  if (t.opted_out_at) return "Reminders are paused for this tenant.";
  const minutes = istMinutes(now);
  if (minutes < 9 * 60 || minutes >= 20 * 60) return "Reminders are sent only between 9 AM and 8 PM.";
  return null;
}

const target = (rows: ReminderRows, cycle: NonNullable<ReminderRows["cycle"]>): LinkTarget => ({
  id: cycle.id,
  tenantId: rows.tenant.id,
  tenantName: rows.tenant.name,
  phone: rows.tenant.phone,
  month: formatMonth(cycle.period),
  balancePaise: cycle.amount_due_paise - cycle.amount_paid_paise,
});

export function reminderFor(rows: ReminderRows, now: Date): Reminder {
  const { tenant: t, cycle } = rows;
  const blocked = contactBlocked(t, now);
  if (blocked) return { ok: false, reason: blocked };
  const balancePaise = cycle ? cycle.amount_due_paise - cycle.amount_paid_paise : 0;
  const kind = cycle ? reminderKind({ due_date: cycle.due_date, balancePaise, status: cycle.status }, rows.latestPromise, istToday(now)) : null;
  if (!cycle || !kind) {
    const why = cycle?.status === "promised" ? "The tenant has promised a date." : cycle?.status === "needs_check" ? "This month needs your check first." : "Nothing is due.";
    return { ok: false, reason: why };
  }
  const p = rows.latestPromise;
  const language = t.language === "en" ? "en" : "hi";
  const text = buildReminder(
    kind,
    {
      tenantName: cleanName(t.name, "first"),
      landlordName: cleanName(rows.landlordName, "last"),
      unit: t.unit,
      month: month.format(utc(cycle.period)),
      balance: formatINR(balancePaise),
      dueDate: dayMonth.format(utc(cycle.due_date)),
      promise: kind === "promise_followup" && p ? { amount: formatINR(p.amount_paise), date: dayMonth.format(utc(p.promised_date)) } : null,
    },
    language,
  );
  return { ok: true, kind, text, phone: t.phone, language, cycle: target(rows, cycle) };
}

/** A payment link can go whenever something is due, even with a promise or a claim being checked. */
export function linkCheckFor(rows: ReminderRows, now: Date): LinkCheck {
  const blocked = contactBlocked(rows.tenant, now);
  if (blocked) return { ok: false, reason: blocked };
  if (!rows.cycle || rows.cycle.amount_due_paise - rows.cycle.amount_paid_paise < 100) return { ok: false, reason: "Nothing is due." };
  return { ok: true, cycle: target(rows, rows.cycle), firstName: cleanName(rows.tenant.name, "first"), language: rows.tenant.language === "en" ? "en" : "hi" };
}
