import { summarizeMonth, type RentStatus } from "@kiraya/shared";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { MonthSummary } from "./month-summary";
import { TenantList, type TenantRow } from "./tenant-list";

const row = (n: number, status: RentStatus | null, due: number, paid: number, extra: Partial<TenantRow> = {}): TenantRow => ({
  id: `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`,
  name: `Tenant ${n}`,
  unit: `Flat ${n}`,
  phone: `+9190000000${String(n).padStart(2, "0")}`,
  monthly_rent_paise: due,
  paused: false,
  status,
  amount_due_paise: due,
  amount_paid_paise: paid,
  ...extra,
});

const tenants = [
  row(1, "paid", 1_800_000, 1_800_000),
  row(2, "overdue", 2_100_000, 0, { name: "Anjali Mishra" }),
  row(3, "overdue", 3_500_000, 1_750_000),
  row(4, "pending", 1_600_000, 0),
  row(5, "needs_check", 1_750_000, 0, { name: "Neha Kapoor", paused: true }),
  row(6, null, 0, 0, { name: "Moving In" }),
];
const summary = summarizeMonth(tenants.filter((t) => t.status).map((t) => ({ status: t.status!, amount_due_paise: t.amount_due_paise, amount_paid_paise: t.amount_paid_paise })));

const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

describe("MonthSummary", () => {
  it("shows collected, expected, overdue and pending with tenant counts", () => {
    const out = text(renderToStaticMarkup(<MonthSummary period="2026-12-01" summary={summary} />));
    expect(out).toContain("December 2026");
    expect(out).toContain("₹35,500 collected of ₹1,07,500");
    expect(out).toMatch(/Overdue ₹38,500 2 tenants/);
    expect(out).toMatch(/Pending ₹33,500 2 tenants/);
  });
});

describe("TenantList", () => {
  const render = (initialStatus: Parameters<typeof TenantList>[0]["initialStatus"], initialQuery = "") =>
    text(
      renderToStaticMarkup(
        <TenantList tenants={tenants} counts={summary.counts} initialQuery={initialQuery} initialStatus={initialStatus} showFilters />,
      ),
    );

  it("lists everyone by urgency, with chip counts", () => {
    const out = render("all");
    const order = ["Neha Kapoor", "Anjali Mishra", "Tenant 3", "Tenant 4", "Tenant 1", "Moving In"].map((n) => out.indexOf(n));
    expect(order.every((i) => i >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(out).toContain("All 6");
    expect(out).toContain("Overdue 2");
    expect(out).toContain("₹17,500 of ₹35,000 paid");
    expect(out).toContain("Paused");
  });

  it("filters by status", () => {
    const out = render("overdue");
    expect(out).toContain("Anjali Mishra");
    expect(out).toContain("Tenant 3");
    expect(out).not.toContain("Tenant 4");
    expect(out).not.toContain("Neha Kapoor");
  });

  it("searches by phone", () => {
    const out = render("all", "+91 90000 00005");
    expect(out).toContain("Neha Kapoor");
    expect(out).not.toContain("Anjali Mishra");
  });

  it("offers to clear filters when nothing matches", () => {
    expect(render("paid", "kapoor")).toContain("No tenants match");
  });
});
