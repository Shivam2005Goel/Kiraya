import { describe, expect, it } from "vitest";
import type { Db } from "./db.ts";
import { checkDate, checkRupees, cleanText, createToolKit, TOOL_DECLARATIONS, type ToolScope } from "./tools.ts";

const NOW = () => new Date("2026-12-08T06:00:00Z"); // Tue 8 Dec 2026, IST
const SCOPE = { tenantId: "t1", cycleId: "c1", interactionId: "i1" };

/** Records writes; serves the rent cycle. Just the supabase-js calls the tools make. */
function fakeDb(cycle = { amount_due_paise: 1200000, amount_paid_paise: 500000 }) {
  const writes: { table: string; op: string; row: Record<string, unknown>; filters: unknown[][] }[] = [];
  const db = {
    from(table: string) {
      const filters: unknown[][] = [];
      const chain = {
        insert: async (row: Record<string, unknown>) => (writes.push({ table, op: "insert", row, filters }), { error: null }),
        update: (row: Record<string, unknown>) => (writes.push({ table, op: "update", row, filters }), chain),
        select: () => chain,
        eq: (...f: unknown[]) => (filters.push(["eq", ...f]), chain),
        is: (...f: unknown[]) => (filters.push(["is", ...f]), Promise.resolve({ error: null })),
        maybeSingle: async () => ({ data: cycle, error: null }),
      };
      return chain;
    },
  };
  return { db: db as unknown as Db, writes };
}

describe("validators", () => {
  it("checks real dates inside the window", () => {
    expect(checkDate("2026-12-12", "2026-12-08", "2027-01-07")).toBe("2026-12-12");
    expect(checkDate("2026-12-07", "2026-12-08", "2027-01-07")).toBeNull();
    expect(checkDate("2027-01-08", "2026-12-08", "2027-01-07")).toBeNull();
    expect(checkDate("2026-02-30", "2026-01-01", "2026-12-31")).toBeNull();
    expect(checkDate("12 Dec", "2026-01-01", "2026-12-31")).toBeNull();
    expect(checkDate(20261212, "2026-01-01", "2026-12-31")).toBeNull();
  });

  it("checks whole rupees up to the balance", () => {
    expect(checkRupees(7000, 700000)).toBe(700000);
    expect(checkRupees(7001, 700000)).toBeNull();
    expect(checkRupees(0, 700000)).toBeNull();
    expect(checkRupees(-5, 700000)).toBeNull();
    expect(checkRupees(99.5, 700000)).toBeNull();
    expect(checkRupees("7000", 700000)).toBeNull();
  });

  it("cleans descriptions", () => {
    expect(cleanText("  Tap\nleaking   in kitchen ")).toBe("Tap leaking in kitchen");
    expect(cleanText("hi")).toBeNull();
    expect(cleanText("x".repeat(400))).toHaveLength(300);
  });
});

describe("tools", () => {
  it("declares exactly four tools and no payment tool", () => {
    expect(TOOL_DECLARATIONS.map((t) => t.name)).toEqual(["record_promise", "mark_payment_claimed", "log_issue", "end_call"]);
  });

  it("record_promise saves the balance by default, for this tenant, month and call", async () => {
    const { db, writes } = fakeDb();
    const out = await createToolKit(db, SCOPE, NOW).run("record_promise", { date: "2026-12-12", tenant_id: "someone-else" });
    expect(out.response.result).toMatch(/^Saved: ₹7,000 by Saturday,? 12 December\./);
    expect(writes).toEqual([
      { table: "promises", op: "insert", filters: [], row: { tenant_id: "t1", rent_cycle_id: "c1", interaction_id: "i1", amount_paise: 700000, promised_date: "2026-12-12" } },
    ]);
  });

  it("record_promise saves nothing once the promises are used up", async () => {
    const { db, writes } = fakeDb();
    const out = await createToolKit(db, { ...SCOPE, noMorePromises: true }, NOW).run("record_promise", { date: "2026-12-12" });
    expect(out.response.error).toContain("talk to the landlord directly");
    expect(writes).toEqual([]);
  });

  it("record_promise refuses too much, a past date, too far ahead, nothing due, or no cycle", async () => {
    const refused = async (args: Record<string, unknown>, db = fakeDb(), scope: ToolScope = SCOPE) => {
      const out = await createToolKit(db.db, scope, NOW).run("record_promise", args);
      expect(db.writes).toEqual([]);
      return String(out.response.error);
    };
    expect(await refused({ date: "2026-12-12", amount_rupees: 70000 })).toContain("at most the balance of ₹7,000");
    expect(await refused({ date: "2026-12-07" })).toContain("between today and 30 days");
    expect(await refused({ date: "2027-01-08" })).toContain("between today and 30 days");
    expect(await refused({ date: "2026-12-12" }, fakeDb({ amount_due_paise: 100, amount_paid_paise: 100 }))).toContain("nothing is due");
    expect(await refused({ date: "2026-12-12" }, fakeDb(), { ...SCOPE, cycleId: null })).toContain("isn't set up");
  });

  it("mark_payment_claimed saves a claim on this month, never a payment", async () => {
    const { db, writes } = fakeDb();
    const out = await createToolKit(db, SCOPE, NOW).run("mark_payment_claimed", { amount_rupees: 7000, method: "upi", paid_on: "2026-12-06" });
    expect(out.response.result).toContain("Do not say the rent is paid");
    expect(writes).toHaveLength(1);
    expect(writes[0]).toMatchObject({ table: "issues", row: { kind: "payment_claim", rent_cycle_id: "c1", tenant_id: "t1", interaction_id: "i1" } });
    expect(writes[0]!.row.description).toMatch(/^Said on a call they paid ₹7,000 by UPI on Sunday,? 6 December\.$/);
  });

  it("log_issue ties only disputes to the month", async () => {
    const { db, writes } = fakeDb();
    const kit = createToolKit(db, SCOPE, NOW);
    await kit.run("log_issue", { kind: "maintenance", description: "Kitchen tap is leaking." });
    await kit.run("log_issue", { kind: "dispute", description: "Says rent was agreed at 10,000." });
    expect((await kit.run("log_issue", { kind: "payment_claim", description: "Sneaky claim." })).response.error).toBeDefined();
    expect(writes.map((w) => [w.row.kind, w.row.rent_cycle_id])).toEqual([
      ["maintenance", null],
      ["dispute", "c1"],
    ]);
  });

  it("end_call ends; asked_to_stop pauses contact and logs why", async () => {
    const { db, writes } = fakeDb();
    const kit = createToolKit(db, SCOPE, NOW);
    expect(await kit.run("end_call", { reason: "done" })).toEqual({ response: { result: "Call ending. Now say a short, warm goodbye." }, end: true, note: "Call ended (done)" });
    expect(writes).toEqual([]);
    await kit.run("end_call", { reason: "asked_to_stop" });
    expect(writes[0]).toMatchObject({ table: "tenants", op: "update", row: { opted_out_at: NOW().toISOString() }, filters: [["eq", "id", "t1"], ["is", "opted_out_at", null]] });
    expect(writes[1]).toMatchObject({ table: "issues", row: { kind: "other", rent_cycle_id: null } });
  });

  it("on WhatsApp, offers stop_contact instead of end_call", async () => {
    const { db, writes } = fakeDb();
    const kit = createToolKit(db, SCOPE, NOW, "whatsapp");
    expect(kit.declarations.map((d) => (d as { name: string }).name)).toEqual(["record_promise", "mark_payment_claimed", "log_issue", "stop_contact"]);
    expect((await kit.run("end_call", { reason: "done" })).response.error).toContain("no tool called");
    expect(await kit.run("stop_contact", {})).toMatchObject({ note: "Asked not to be contacted; contact paused" });
    expect(writes[0]).toMatchObject({ table: "tenants", row: { opted_out_at: NOW().toISOString() } });
    expect(writes[1]).toMatchObject({ table: "issues", row: { kind: "other", description: "Asked on WhatsApp not to be contacted again. Contact paused." } });
    expect((await createToolKit(db, SCOPE, NOW).run("stop_contact", {})).response.error).toContain("no tool called");
  });

  it("send_payment_link is offered only when payments are set up, and passes failures on", async () => {
    expect(createToolKit(fakeDb().db, SCOPE, NOW).declarations.map((d) => (d as { name: string }).name)).not.toContain("send_payment_link");
    let ok = true;
    const kit = createToolKit(fakeDb().db, SCOPE, NOW, "call", async () => (ok ? { ok: true } : { ok: false, error: "Nothing is due." }));
    expect(kit.declarations.map((d) => (d as { name: string }).name)).toContain("send_payment_link");
    expect(await kit.run("send_payment_link", {})).toMatchObject({ note: "Payment link sent by SMS" });
    ok = false;
    expect((await kit.run("send_payment_link", {})).response.error).toContain("Nothing is due.");
  });

  it("transfer_to_landlord exists only on calls with a landlord phone, and ends the call as a transfer", async () => {
    const names = (k: ReturnType<typeof createToolKit>) => k.declarations.map((d) => (d as { name: string }).name);
    expect(names(createToolKit(fakeDb().db, SCOPE, NOW))).not.toContain("transfer_to_landlord");
    expect(names(createToolKit(fakeDb().db, SCOPE, NOW, "whatsapp", undefined, true))).not.toContain("transfer_to_landlord");
    const kit = createToolKit(fakeDb().db, SCOPE, NOW, "call", undefined, true);
    expect(await kit.run("transfer_to_landlord", {})).toMatchObject({ end: "transfer", note: "Put through to the landlord" });
  });

  it("refuses unknown tool names, including object built-ins", async () => {
    const kit = createToolKit(fakeDb().db, SCOPE, NOW);
    expect((await kit.run("record_payment", {})).response.error).toContain("no tool called");
    expect((await kit.run("toString", {})).response.error).toContain("no tool called");
  });
});
