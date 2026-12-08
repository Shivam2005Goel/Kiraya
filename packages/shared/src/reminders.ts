import { hindiName } from "./names.ts";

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
