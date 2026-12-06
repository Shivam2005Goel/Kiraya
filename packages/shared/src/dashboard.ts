import { RENT_STATUSES, type RentStatus } from "./status.ts";

export type CycleAmounts = { status: RentStatus; amount_due_paise: number; amount_paid_paise: number };

export type MonthSummary = {
  /** Sum paid this month. */
  collected: number;
  /** Sum due this month. */
  expected: number;
  /** Unpaid balance on Overdue cycles. */
  overdue: number;
  /** Unpaid balance on every other unpaid cycle. */
  pending: number;
  overdueTenants: number;
  pendingTenants: number;
  /** Tenants per status. */
  counts: Record<RentStatus, number>;
};

/** Month totals (specs/04-dashboard-home.md). collected + overdue + pending = expected. */
export function summarizeMonth(cycles: readonly CycleAmounts[]): MonthSummary {
  const counts = Object.fromEntries(RENT_STATUSES.map((s) => [s, 0])) as Record<RentStatus, number>;
  const summary: MonthSummary = { collected: 0, expected: 0, overdue: 0, pending: 0, overdueTenants: 0, pendingTenants: 0, counts };

  for (const c of cycles) {
    counts[c.status] += 1;
    const paid = Math.min(c.amount_paid_paise, c.amount_due_paise);
    const balance = c.amount_due_paise - paid;
    summary.collected += paid;
    summary.expected += c.amount_due_paise;
    if (balance <= 0) continue;
    if (c.status === "overdue") {
      summary.overdue += balance;
      summary.overdueTenants += 1;
    } else {
      summary.pending += balance;
      summary.pendingTenants += 1;
    }
  }
  return summary;
}

/** Most urgent first: these need the landlord's attention. */
export const URGENCY_ORDER: readonly RentStatus[] = ["needs_check", "overdue", "promised", "partly_paid", "pending", "paid"];

/** Sorts by urgency, then unit ("Flat 2" before "Flat 10"). Tenants without a status go last. */
export function sortByUrgency<T extends { status: RentStatus | null; unit: string }>(rows: readonly T[]): T[] {
  const rank = (s: RentStatus | null) => (s ? URGENCY_ORDER.indexOf(s) : URGENCY_ORDER.length);
  return [...rows].sort(
    (a, b) => rank(a.status) - rank(b.status) || a.unit.localeCompare(b.unit, "en", { numeric: true, sensitivity: "base" }),
  );
}

/** Name or unit (case-insensitive), or phone digits typed with or without +91, 0 or spaces. */
export function matchesSearch(tenant: { name: string; unit: string; phone: string }, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  if (tenant.name.toLowerCase().includes(q) || tenant.unit.toLowerCase().includes(q)) return true;

  const digits = q.replace(/\D/g, "");
  if (digits.length < 3) return false;
  const phoneDigits = tenant.phone.replace(/\D/g, "");
  return phoneDigits.includes(digits) || phoneDigits.includes(digits.replace(/^0+/, ""));
}
