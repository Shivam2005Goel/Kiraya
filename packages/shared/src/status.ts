/**
 * Rent cycle statuses. Meanings are in specs/README.md (Glossary);
 * the rules for moving between them are defined in specs/02-database.md.
 */
export const RENT_STATUSES = [
  "paid",
  "partly_paid",
  "promised",
  "pending",
  "overdue",
  "needs_check",
] as const;

export type RentStatus = (typeof RENT_STATUSES)[number];

export const RENT_STATUS_LABELS: Record<RentStatus, string> = {
  paid: "Paid",
  partly_paid: "Partly paid",
  promised: "Promised",
  pending: "Pending",
  overdue: "Overdue",
  needs_check: "Needs check",
};
