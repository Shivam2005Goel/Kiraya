import { formatDate, formatINR, TENANT_LANGUAGE_LABELS, type Enums } from "@kiraya/shared";

// Display helpers for call records. specs/09-call-records.md

export const CALL_STATUS_LABELS: Record<Enums<"interaction_status">, string> = {
  queued: "Queued",
  in_progress: "In progress",
  completed: "Completed",
  no_answer: "No answer",
  busy: "Busy",
  voicemail: "Voicemail",
  failed: "Failed",
};

const when = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });

export function callWhen(call: { started_at: string | null; created_at: string }): string {
  return when.format(new Date(call.started_at ?? call.created_at));
}

/** "2:05", or null if the call never connected. */
export function callDuration(call: { started_at: string | null; ended_at: string | null }): string | null {
  if (!call.started_at || !call.ended_at) return null;
  const s = Math.max(0, Math.round((Date.parse(call.ended_at) - Date.parse(call.started_at)) / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

export const callLanguage = (lang: Enums<"tenant_language"> | null) => (lang ? TENANT_LANGUAGE_LABELS[lang] : null);

export type CallOutcomeRows = {
  promises: { amount_paise: number; promised_date: string; status: Enums<"promise_status"> }[];
  issues: { kind: Enums<"issue_kind">; description: string }[];
};

/** What the call saved, from the rows linked to it (not from the AI's own account). */
export function callOutcomes({ promises, issues }: CallOutcomeRows): string[] {
  const out = promises.map((p) => `Promised ${formatINR(p.amount_paise)} by ${formatDate(p.promised_date)}${p.status === "open" ? "" : ` (${p.status})`}`);
  for (const i of issues) {
    if (i.kind === "payment_claim") out.push("Says paid");
    else if (i.kind === "dispute") out.push("Dispute");
    else if (i.kind === "maintenance") out.push("Repair");
    else if (i.kind === "complaint") out.push("Complaint");
    else if (/not to be called/i.test(i.description)) out.push("Contact paused");
    else if (/wrong number/i.test(i.description)) out.push("Wrong number");
    else out.push("Note");
  }
  return out;
}
