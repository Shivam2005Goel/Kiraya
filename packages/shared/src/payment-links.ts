import { formatINR } from "./money.ts";
import { createPaymentLink, cancelPaymentLink, type RazorpayCreds } from "./razorpay.ts";
import { ASSISTANT_NAME } from "./names.ts";
import { plainSms } from "./sms.ts";

// One open payment link per rent month, reused while it still matches the balance. specs/11-payments.md

export const MIN_PARTIAL_PAISE = 50_000; // ₹500
export const LINK_DAYS = 15;
const DAY_MS = 86_400_000;

export interface StoredLink {
  id: string;
  razorpay_link_id: string;
  short_url: string;
  amount_paise: number;
  amount_paid_paise: number;
  status: string;
  expires_at: string;
}

/** What to do for a month with this balance, given its latest link. */
export function linkPlan(balancePaise: number, latest: StoredLink | null, now: Date): "none" | "reuse" | "replace" | "create" {
  if (balancePaise < 100) return "none";
  if (!latest || !["created", "partially_paid"].includes(latest.status)) return "create";
  const fresh = Date.parse(latest.expires_at) - now.getTime() > DAY_MS;
  if (fresh && latest.amount_paise - latest.amount_paid_paise === balancePaise) return "reuse";
  // Only an unpaid link can be cancelled; a partly paid one runs until it expires.
  return latest.status === "created" ? "replace" : "create";
}

export interface LinkStore {
  latest(cycleId: string): Promise<StoredLink | null>;
  save(row: { id: string; tenant_id: string; rent_cycle_id: string; razorpay_link_id: string; short_url: string; amount_paise: number; expires_at: string }): Promise<void>;
  markCancelled(id: string): Promise<void>;
}

export interface LinkCycle {
  id: string;
  tenantId: string;
  tenantName: string;
  phone: string;
  month: string; // "December 2026"
  balancePaise: number;
}

/** The URL to send for this month, creating or replacing the link if needed. */
export async function ensurePaymentLink(creds: RazorpayCreds, store: LinkStore, cycle: LinkCycle, now = new Date()): Promise<{ ok: true; url: string } | { ok: false; error: string }> {
  const latest = await store.latest(cycle.id);
  const plan = linkPlan(cycle.balancePaise, latest, now);
  if (plan === "none") return { ok: false, error: "Nothing is due." };
  if (plan === "reuse") return { ok: true, url: latest!.short_url };
  if (plan === "replace" && (await cancelPaymentLink(creds, latest!.razorpay_link_id))) await store.markCancelled(latest!.id);

  const id = crypto.randomUUID();
  const expiresAt = new Date(now.getTime() + LINK_DAYS * DAY_MS);
  const made = await createPaymentLink(creds, {
    referenceId: id,
    amountPaise: cycle.balancePaise,
    minPartialPaise: Math.min(MIN_PARTIAL_PAISE, cycle.balancePaise),
    expireBy: expiresAt,
    description: `Rent for ${cycle.month}`,
    customer: { name: cycle.tenantName, contact: cycle.phone },
    notes: { rent_cycle_id: cycle.id, tenant_id: cycle.tenantId },
  });
  if (!made.ok) return made;
  await store.save({ id, tenant_id: cycle.tenantId, rent_cycle_id: cycle.id, razorpay_link_id: made.id, short_url: made.shortUrl, amount_paise: cycle.balancePaise, expires_at: expiresAt.toISOString() });
  return { ok: true, url: made.shortUrl };
}

/** The line added to reminders, and the message for Send payment link. */
export function payLine(url: string, language: "hi" | "en"): string {
  return language === "en" ? `Pay: ${url}` : `Pay karein: ${url}`;
}

const SIGN = `- ${ASSISTANT_NAME} (AI assistant, Kiraya)`;

export function linkMessage(f: { tenantName: string | null; month: string; balance: string; url: string }, language: "hi" | "en"): string {
  return plainSms(
    language === "en"
      ? `Hello${f.tenantName ? ` ${f.tenantName} ji` : ""}, pay the ${f.month} rent (${f.balance}) here, in full or in parts: ${f.url}\n${SIGN}`
      : `Namaste${f.tenantName ? ` ${f.tenantName}` : ""} ji, ${f.month} ka rent (${f.balance}) yahan pay karein, poora ya thoda-thoda: ${f.url}\n${SIGN}`,
  );
}

export function receiptMessage(f: { amountPaise: number; month: string; remainingPaise: number; ref: string }, language: "hi" | "en"): string {
  const amount = formatINR(f.amountPaise);
  const left = formatINR(f.remainingPaise);
  return plainSms(
    language === "en"
      ? `${amount} received for the ${f.month} rent, thank you. ${f.remainingPaise > 0 ? `Remaining: ${left}.` : `The ${f.month} rent is fully paid.`} Ref: ${f.ref}\n${SIGN}`
      : `${f.month} ke rent ke liye ${amount} mil gaye, dhanyavaad. ${f.remainingPaise > 0 ? `Baaki: ${left}.` : `${f.month} ka rent poora ho gaya.`} Ref: ${f.ref}\n${SIGN}`,
  );
}
