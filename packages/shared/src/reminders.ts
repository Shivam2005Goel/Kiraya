import { istMinutes, istToday, formatMonth } from "./dates.ts";
import { formatINR } from "./money.ts";
import { ASSISTANT_NAME, cleanName } from "./names.ts";
import { plainSms } from "./sms.ts";

// SMS rent reminders. The text is fixed in code (never written by the AI). Indian tenants can't reply to our number,
// so each one says whom to contact. specs/16-sms.md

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
  landlordName: string | null; // cleaned full name
  unit: string;
  month: string; // "December"
  balance: string; // "₹7,000"
  dueDate: string; // "10 December"
  promise?: { amount: string; date: string } | null;
}

/** The reminder SMS. `hi` (also used for Hinglish tenants) is Roman Hinglish: Devanagari would more than double the cost. */
export function buildReminder(kind: ReminderKind, f: ReminderFacts, language: "hi" | "en"): string {
  const promised = { amount: f.promise?.amount ?? f.balance, date: f.promise?.date ?? f.dueDate };
  if (language === "en") {
    const hello = `Hello${f.tenantName ? ` ${f.tenantName} ji` : ""},`;
    const landlord = f.landlordName ? `${f.landlordName} ji` : "your landlord";
    const body = {
      before_due: `${hello} the ${f.month} rent of ${f.balance} for ${f.unit} is due on ${f.dueDate}.`,
      due_today: `${hello} the ${f.month} rent of ${f.balance} for ${f.unit} is due today.`,
      overdue: `${hello} the ${f.month} rent of ${f.balance} for ${f.unit} is still pending (due ${f.dueDate}).`,
      promise_followup: `${hello} you had said you would pay ${promised.amount} by ${promised.date}, but ${f.balance} is still pending for ${f.unit}.`,
    }[kind];
    return plainSms(`${body}\n- ${ASSISTANT_NAME}, AI assistant of ${landlord}. Replies don't reach us: to pay later or stop messages, contact ${landlord}.`);
  }
  const hello = `Namaste${f.tenantName ? ` ${f.tenantName}` : ""} ji,`;
  const landlord = f.landlordName ? `${f.landlordName} ji` : "makan malik";
  const body = {
    before_due: `${hello} ${f.unit} ka ${f.month} ka rent ${f.balance} ${f.dueDate} ko due hai.`,
    due_today: `${hello} ${f.unit} ka ${f.month} ka rent ${f.balance} aaj due hai.`,
    overdue: `${hello} ${f.unit} ka ${f.month} ka rent ${f.balance} abhi baaki hai (due ${f.dueDate}).`,
    promise_followup: `${hello} aapne ${promised.date} tak ${promised.amount} dene ki baat kahi thi, par ${f.unit} ka ${f.balance} abhi baaki hai.`,
  }[kind];
  return plainSms(`${body}\n- ${ASSISTANT_NAME}, ${landlord} ki AI assistant. Yahan reply nahi pahunchta: time chahiye ya message band karne hon to ${landlord} ko batayein.`);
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
      landlordName: cleanName(rows.landlordName, "full"),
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
