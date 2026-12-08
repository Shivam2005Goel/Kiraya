import { describe, expect, it } from "vitest";
import { alertCount, buildAlerts, type AlertIssue } from "./alerts.ts";

const issue = (id: string, kind: AlertIssue["kind"]): AlertIssue => ({ id, tenant_id: "t1", kind, description: "x", created_at: "2026-12-08T00:00:00Z", tenants: { name: "Ravi", unit: "2B" } });
const cycle = (id: string, status: string, promises: { status: string; created_at: string }[], over = {}) => ({
  id,
  tenant_id: `t-${id}`,
  status,
  needs_check_reason: null as string | null,
  tenants: { name: "Ravi", unit: "2B", archived_at: null as string | null },
  promises: promises.map((p) => ({ ...p, amount_paise: 700000, promised_date: "2026-12-05" })),
  ...over,
});

describe("buildAlerts", () => {
  it("groups issues and finds broken promises and needs-check notes", () => {
    const a = buildAlerts(
      [issue("i1", "payment_claim"), issue("i2", "dispute"), issue("i3", "maintenance"), issue("i4", "other")],
      [
        cycle("c1", "overdue", [{ status: "broken", created_at: "2026-12-01" }]),
        cycle("c2", "promised", [{ status: "broken", created_at: "2026-12-01" }, { status: "open", created_at: "2026-12-06" }]), // new promise since
        cycle("c3", "overdue", [{ status: "broken", created_at: "2026-12-01" }], { tenants: { name: "Old", unit: "1A", archived_at: "2026-12-02" } }),
        cycle("c4", "needs_check", [], { needs_check_reason: "Bank transfer, check statement" }),
      ],
    );
    expect(a.claims.map((i) => i.id)).toEqual(["i1"]);
    expect(a.disputes.map((i) => i.id)).toEqual(["i2"]);
    expect(a.issues.map((i) => i.id)).toEqual(["i3", "i4"]);
    expect(a.brokenPromises.map((p) => p.cycleId)).toEqual(["c1"]);
    expect(a.needsCheck).toEqual([{ cycleId: "c4", tenantId: "t-c4", name: "Ravi", unit: "2B", reason: "Bank transfer, check statement" }]);
    expect(alertCount(a)).toBe(6);
  });
});
