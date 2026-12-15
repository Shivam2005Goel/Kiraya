import { describe, expect, it } from "vitest";
import { reminderFor, type ReminderRows } from "./index.ts";

const NOON = new Date("2026-12-12T06:30:00Z"); // 12:00 IST
const rows = (over: Partial<ReminderRows> = {}, tenant: Partial<ReminderRows["tenant"]> = {}): ReminderRows => ({
  tenant: { id: "t1", name: "Ravi Kumar", phone: "+919812345678", unit: "Flat 2B", language: "hinglish", is_demo: false, archived_at: null, opted_out_at: null, ...tenant },
  landlordName: "Rajesh Sharma",
  cycle: { id: "c1", period: "2026-12-01", due_date: "2026-12-10", amount_due_paise: 1200000, amount_paid_paise: 500000, status: "overdue" },
  latestPromise: null,
  ...over,
});

describe("reminderFor", () => {
  it("builds the overdue reminder with the balance, in Hindi for Hinglish tenants", () => {
    const r = reminderFor(rows(), NOON);
    expect(r).toMatchObject({ ok: true, kind: "overdue", phone: "+919812345678", language: "hi" });
    expect(r.ok && r.text).toContain("Namaste Ravi ji, Flat 2B ka December ka rent Rs 7,000 abhi baaki hai (due 10 December)");
  });

  it("follows up a broken promise in English", () => {
    const r = reminderFor(rows({ latestPromise: { status: "broken", amount_paise: 700000, promised_date: "2026-12-11" } }, { language: "en" }), NOON);
    expect(r.ok && r.text).toContain("you had said you would pay Rs 7,000 by 11 December");
  });

  it("refuses demo, archived and paused tenants, late hours, and when nothing is due", () => {
    const reason = (r: ReturnType<typeof reminderFor>) => (r.ok ? null : r.reason);
    expect(reason(reminderFor(rows({}, { is_demo: true }), NOON))).toContain("Demo");
    expect(reason(reminderFor(rows({}, { archived_at: "2026-12-01" }), NOON))).toContain("archived");
    expect(reason(reminderFor(rows({}, { opted_out_at: "2026-12-01" }), NOON))).toContain("paused");
    expect(reason(reminderFor(rows(), new Date("2026-12-12T14:30:00Z")))).toContain("9 AM and 8 PM"); // 8:00 PM IST
    expect(reason(reminderFor(rows(), new Date("2026-12-12T03:29:00Z")))).toContain("9 AM and 8 PM"); // 8:59 AM IST
    expect(reminderFor(rows(), new Date("2026-12-12T03:30:00Z")).ok).toBe(true); // 9:00 AM IST
    expect(reason(reminderFor(rows({ cycle: null }), NOON))).toBe("Nothing is due.");
    expect(reason(reminderFor(rows({ cycle: { ...rows().cycle!, status: "promised" } }), NOON))).toContain("promised");
  });
});

describe("linkCheckFor", () => {
  it("allows a link whenever something is due, even with a promise", async () => {
    const { linkCheckFor } = await import("./index.ts");
    const promised = rows({ cycle: { ...rows().cycle!, status: "promised" } });
    expect(linkCheckFor(promised, NOON)).toMatchObject({ ok: true, cycle: { id: "c1", balancePaise: 700000, month: "December 2026" }, firstName: "Ravi", language: "hi" });
    expect(linkCheckFor(rows({ cycle: { ...rows().cycle!, amount_paid_paise: 1200000 } }), NOON)).toEqual({ ok: false, reason: "Nothing is due." });
    expect(linkCheckFor(rows({}, { is_demo: true }), NOON).ok).toBe(false);
    expect(linkCheckFor(rows(), new Date("2026-12-12T15:00:00Z")).ok).toBe(false);
  });
});
