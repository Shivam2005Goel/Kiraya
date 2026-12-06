import { z } from "zod";
import { formatINR } from "./money.ts";

export type ManualPaymentFields = "cycle_id" | "amount" | "paid_on" | "note";
export type ManualPaymentErrors = Partial<Record<ManualPaymentFields, string>>;
export type ManualPayment = { rent_cycle_id: string; amount_paise: number; paid_on: string; note: string };

/**
 * Rules for a payment the landlord records by hand (specs/04-dashboard-home.md):
 * ₹1 up to the month's balance (paise allowed), received today or earlier, optional note.
 * `balancePaise` must come from the database, never from the form.
 */
export function parseManualPayment(
  values: Record<string, unknown>,
  { balancePaise, today }: { balancePaise: number; today: string },
): { ok: true; data: ManualPayment } | { ok: false; errors: ManualPaymentErrors } {
  const schema = z.object({
    cycle_id: z.uuid("Choose a month"),
    amount: z.preprocess(
      (v) => (typeof v === "string" ? (v.trim() === "" ? Number.NaN : Number(v.replace(/[,\s₹]/g, ""))) : v),
      z
        .number({ error: "Enter the amount in rupees" })
        .min(1, "Enter at least ₹1")
        .refine((n) => Math.abs(n * 100 - Math.round(n * 100)) < 1e-6, "Use at most 2 decimal places")
        .refine((n) => Math.round(n * 100) <= balancePaise, `Can't be more than the balance (${formatINR(balancePaise)})`),
    ),
    paid_on: z.iso.date("Enter a valid date").refine((d) => d <= today, "The date can't be in the future"),
    note: z.preprocess(
      (v) => (typeof v === "string" && v.trim() !== "" ? v.trim() : "Cash"),
      z.string().max(200, "Keep the note under 200 characters"),
    ),
  });

  const result = schema.safeParse(values);
  if (result.success) {
    const { cycle_id, amount, paid_on, note } = result.data;
    return { ok: true, data: { rent_cycle_id: cycle_id, amount_paise: Math.round(amount * 100), paid_on, note } };
  }

  const errors: ManualPaymentErrors = {};
  for (const issue of result.error.issues) {
    const field = issue.path[0] as ManualPaymentFields | undefined;
    if (field && !errors[field]) errors[field] = issue.message;
  }
  return { ok: false, errors };
}

/** A payment date is stored as noon IST that day. */
export function paidAtFromDate(date: string): string {
  return `${date}T12:00:00+05:30`;
}
