import { describe, expect, it } from "vitest";
import { ladderStep, MAX_CALL_ATTEMPTS, runScheduler, type DueItem, type SchedulerStore } from "./scheduler.ts";

const cyc = (status = "overdue", balancePaise = 700000) => ({ due_date: "2026-12-10", status, balancePaise });

describe("ladderStep", () => {
  it("picks the step for the day", () => {
    expect(ladderStep(cyc("pending"), null, "2026-12-06")).toBeNull();
    expect(ladderStep(cyc("pending"), null, "2026-12-07")).toEqual({ key: "before", call: false });
    expect(ladderStep(cyc("pending"), null, "2026-12-10")).toEqual({ key: "due", call: false });
    expect(ladderStep(cyc(), null, "2026-12-11")).toEqual({ key: "due", call: false });
    expect(ladderStep(cyc(), null, "2026-12-12")).toEqual({ key: "overdue", call: true });
    expect(ladderStep(cyc(), null, "2026-12-30")).toEqual({ key: "overdue", call: true });
  });

  it("follows up a broken promise the day after, and stops for paid, promised and needs check", () => {
    const broken = { id: "p1", status: "broken", amount_paise: 700000, promised_date: "2026-12-15" };
    expect(ladderStep(cyc(), broken, "2026-12-15")).toEqual({ key: "overdue", call: true });
    expect(ladderStep(cyc(), broken, "2026-12-16")).toEqual({ key: "promise:p1", call: true });
    for (const s of ["paid", "promised", "needs_check"]) expect(ladderStep(cyc(s), null, "2026-12-12")).toBeNull();
    expect(ladderStep(cyc("partly_paid", 50), null, "2026-12-12")).toBeNull();
  });
});

const NOON = new Date("2026-12-12T06:30:00Z"); // 12:00 IST, due + 2

function item(id: string, over: Partial<DueItem["rows"]["tenant"]> = {}, cycle: Partial<DueItem["rows"]["cycle"]> = {}): DueItem {
  return {
    rows: {
      tenant: { id, name: "Ravi Kumar", phone: `+9198123456${id.slice(-2).padStart(2, "0")}`, unit: "Flat 2B", language: "en", is_demo: false, archived_at: null, opted_out_at: null, ...over },
      landlordName: "Rajesh Sharma",
      cycle: { id: `c-${id}`, period: "2026-12-01", due_date: "2026-12-10", amount_due_paise: 700000, amount_paid_paise: 0, status: "overdue", ...cycle },
      latestPromise: null,
    },
    latestPromise: null,
  };
}

function setup(items: DueItem[], opts: { attempts?: number; connected?: boolean; callsToday?: number } = {}) {
  const claimed = new Set<string>();
  const sent: string[] = [];
  const calls: string[] = [];
  const store: SchedulerStore = {
    dueCycles: async () => items,
    claimWhatsApp: async (_t, c, step) => !claimed.has(`${c}:${step}`) && Boolean(claimed.add(`${c}:${step}`)),
    callAttempts: async () => ({ attempts: opts.attempts ?? 0, connected: opts.connected ?? false }),
    callsSince: async (t) => (opts.callsToday ?? 0) + calls.filter((c) => c === t).length,
    logCall: async () => {},
  };
  const deps = {
    store,
    send: async (to: string, body: string) => (sent.push(`${to}|${body}`), { ok: true as const, sid: "SM1" }),
    saveOutbound: async () => {},
    linkFor: async () => "https://rzp.io/x",
    startCall: async (t: string) => (calls.push(t), { ok: true as const, interactionId: `i-${t}`, callSid: "CA1" }),
    log: () => {},
  };
  return { run: (now = NOON) => runScheduler(deps, now), sent, calls };
}

describe("runScheduler", () => {
  it("sends each step once with the payment link, and calls when overdue", async () => {
    const t = setup([item("t1")]);
    expect(await t.run()).toEqual({ messages: 1, calls: 1 });
    expect(t.sent[0]).toContain("is still pending (due 10 December)");
    expect(t.sent[0]).toContain("Pay here (UPI or card): https://rzp.io/x");
    expect(await t.run()).toEqual({ messages: 0, calls: 0 }); // already sent, already called today
    expect(t.calls).toEqual(["t1"]);
  });

  it("does nothing outside 9 AM–8 PM IST", async () => {
    const t = setup([item("t1")]);
    expect(await t.run(new Date("2026-12-12T14:30:00Z"))).toEqual({ messages: 0, calls: 0 }); // 8:00 PM
    expect(await t.run(new Date("2026-12-12T03:00:00Z"))).toEqual({ messages: 0, calls: 0 }); // 8:30 AM
  });

  it("skips demo, paused and archived tenants and promised months", async () => {
    const t = setup([item("t1", { is_demo: true }), item("t2", { opted_out_at: "x" }), item("t3", { archived_at: "x" }), item("t4", {}, { status: "promised" })]);
    expect(await t.run()).toEqual({ messages: 0, calls: 0 });
  });

  it("calls only once a day, stops after connecting or 3 attempts, and limits calls per run", async () => {
    expect((await setup([item("t1")], { callsToday: 1 }).run()).calls).toBe(0);
    expect((await setup([item("t1")], { connected: true }).run()).calls).toBe(0);
    expect((await setup([item("t1")], { attempts: MAX_CALL_ATTEMPTS }).run()).calls).toBe(0);
    expect((await setup([item("t1")], { attempts: MAX_CALL_ATTEMPTS - 1 }).run()).calls).toBe(1);
    expect((await setup([item("t11"), item("t12"), item("t13")]).run()).calls).toBe(2);
  });

  it("sends but doesn't call before the due date", async () => {
    const t = setup([item("t1", {}, { status: "pending" })]);
    expect(await t.run(new Date("2026-12-08T06:30:00Z"))).toEqual({ messages: 1, calls: 0 });
  });
});
