import type { Enums } from "./database.types.ts";

/**
 * Rent cycle statuses. Meanings are in specs/README.md (Glossary);
 * the rules for moving between them are in specs/02-database.md.
 * The order and values must match the `rent_status` enum (checked by supabase/tests).
 */
export const RENT_STATUSES = [
  "paid",
  "partly_paid",
  "promised",
  "pending",
  "overdue",
  "needs_check",
] as const satisfies readonly Enums<"rent_status">[];

export type RentStatus = Enums<"rent_status">;

export const RENT_STATUS_LABELS: Record<RentStatus, string> = {
  paid: "Paid",
  partly_paid: "Partly paid",
  promised: "Promised",
  pending: "Pending",
  overdue: "Overdue",
  needs_check: "Needs check",
};
