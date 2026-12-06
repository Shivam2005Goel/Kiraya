import { describe, expect, it } from "vitest";
import { matchesSearch, sortByUrgency, summarizeMonth, type CycleAmounts } from "./dashboard.ts";
import { paidAtFromDate, parseManualPayment } from "./payment.ts";

const c = (status: CycleAmounts["status"], due: number, paid: number): CycleAmounts => ({
  status,
  amount_due_paise: due,
  amount_paid_paise: paid,
});

describe("summarizeMonth", () => {
  it("adds up a mixed month and reconciles", () => {
    const s = summarizeMonth([
      c("paid", 1000, 1000),
      c("paid", 2000, 2000),
      c("overdue", 3000, 1000), // partly paid but overdue: paid part collected, balance overdue
      c("overdue", 500, 0),
      c("pending", 4000, 0),
      c("partly_paid", 1000, 400),
      c("promised", 700, 0),
      c("needs_check", 800, 0),
    ]);
    expect(s).toMatchObject({
      collected: 4400,
      expected: 13000,
      overdue: 2500,
      pending: 6100,
      overdueTenants: 2,
      pendingTenants: 4,
    });
    expect(s.collected + s.overdue + s.pending).toBe(s.expected);
    expect(s.counts).toEqual({ paid: 2, partly_paid: 1, promised: 1, pending: 1, overdue: 2, needs_check: 1 });
  });

  it("handles an empty month", () => {
    const s = summarizeMonth([]);
    expect(s).toMatchObject({ collected: 0, expected: 0, overdue: 0, pending: 0, overdueTenants: 0, pendingTenants: 0 });
    expect(Object.values(s.counts).every((n) => n === 0)).toBe(true);
  });
});

describe("sortByUrgency", () => {
  it("puts needs check and overdue first, then sorts units naturally, no status last", () => {
    const rows = [
      { unit: "Flat 10", status: "paid" as const },
      { unit: "Flat 9", status: null },
      { unit: "Flat 2", status: "overdue" as const },
      { unit: "Flat 10", status: "overdue" as const },
      { unit: "Flat 3", status: "needs_check" as const },
      { unit: "Flat 1", status: "pending" as const },
      { unit: "Flat 4", status: "promised" as const },
    ];
    expect(sortByUrgency(rows).map((r) => `${r.status}:${r.unit}`)).toEqual([
      "needs_check:Flat 3",
      "overdue:Flat 2",
      "overdue:Flat 10",
      "promised:Flat 4",
      "pending:Flat 1",
      "paid:Flat 10",
      "null:Flat 9",
    ]);
  });
});

describe("matchesSearch", () => {
  const tenant = { name: "Neha Kapoor", unit: "Flat 302", phone: "+919000000005" };

  it.each(["", "  ", "kapoor", "NEHA", "302", "flat 3", "9000000005", "+91 90000 00005", "09000000005", "00005"])(
    "matches %j",
    (q) => {
      expect(matchesSearch(tenant, q)).toBe(true);
    },
  );

  it.each(["sharma", "401", "12", "9999"])("doesn't match %j", (q) => {
    expect(matchesSearch(tenant, q)).toBe(false);
  });
});

describe("parseManualPayment", () => {
  const ctx = { balancePaise: 900_000, today: "2026-12-06" };
  const valid = { cycle_id: "3f1c2b5e-8a4d-4c7e-9b1a-2d3e4f5a6b7c", amount: "9,000", paid_on: "2026-12-06", note: "" };

  it("accepts a full payment and defaults the note to Cash", () => {
    expect(parseManualPayment(valid, ctx)).toEqual({
      ok: true,
      data: { rent_cycle_id: valid.cycle_id, amount_paise: 900_000, paid_on: "2026-12-06", note: "Cash" },
    });
  });

  it("accepts paise and a custom note", () => {
    const r = parseManualPayment({ ...valid, amount: "4750.50", note: " UPI to landlord " }, ctx);
    expect(r.ok && r.data).toMatchObject({ amount_paise: 475_050, note: "UPI to landlord" });
  });

  it.each([
    ["amount", { amount: "9001" }, "Can't be more than the balance (₹9,000)"],
    ["amount", { amount: "0" }, "Enter at least ₹1"],
    ["amount", { amount: "" }, "Enter the amount in rupees"],
    ["amount", { amount: "10.555" }, "Use at most 2 decimal places"],
    ["paid_on", { paid_on: "2026-12-07" }, "The date can't be in the future"],
    ["paid_on", { paid_on: "06/12/2026" }, "Enter a valid date"],
    ["cycle_id", { cycle_id: "" }, "Choose a month"],
    ["note", { note: "x".repeat(201) }, "Keep the note under 200 characters"],
  ])("rejects a bad %s", (field, override, message) => {
    const r = parseManualPayment({ ...valid, ...override }, ctx);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors[field as keyof typeof r.errors]).toBe(message);
  });

  it("stores the date as noon IST", () => {
    expect(paidAtFromDate("2026-12-06")).toBe("2026-12-06T12:00:00+05:30");
  });
});
