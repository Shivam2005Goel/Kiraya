import { createHmac } from "node:crypto";
import type { WebhookEvent } from "@kiraya/shared";
import { describe, expect, it } from "vitest";
import { applyLinkEvent, verifyRazorpaySignature, type PaymentStore } from "./payments.ts";

describe("verifyRazorpaySignature", () => {
  const body = '{"event":"payment_link.paid"}';
  const sig = createHmac("sha256", "whsec").update(body).digest("hex");
  it("accepts only the exact body signed with our secret", () => {
    expect(verifyRazorpaySignature("whsec", body, sig)).toBe(true);
    expect(verifyRazorpaySignature("other", body, sig)).toBe(false);
    expect(verifyRazorpaySignature("whsec", body.replace("paid", "paidd"), sig)).toBe(false);
    expect(verifyRazorpaySignature("whsec", body, undefined)).toBe(false);
    expect(verifyRazorpaySignature("whsec", body, "abc")).toBe(false);
  });
});

const event = (over: Partial<WebhookEvent> = {}, payment: Partial<NonNullable<WebhookEvent["payment"]>> = {}): WebhookEvent => ({
  event: "payment_link.partially_paid",
  link: { id: "plink_1", referenceId: "l1", status: "partially_paid", amountPaidPaise: 500000, notes: { rent_cycle_id: "c1" } },
  payment: { id: "pay_1", amountPaise: 500000, status: "captured", method: "upi", paidAt: new Date("2026-12-08T06:00:00Z"), ...payment },
  ...over,
});

function setup(opts: { link?: boolean; paidBefore?: number; tenant?: Partial<Awaited<ReturnType<PaymentStore["tenant"]>>> } = {}) {
  const log: string[] = [];
  const payments = new Map<string, number>();
  const sent: string[] = [];
  const store: PaymentStore = {
    findLink: async (id) => (opts.link === false || id !== "plink_1" ? null : { id: "l1", tenant_id: "t1", rent_cycle_id: "c1" }),
    updateLink: async (id, status, paid) => void log.push(`link:${id}:${status}:${paid}`),
    cycle: async () => ({ period: "2026-12-01", amount_due_paise: 700000, amount_paid_paise: (opts.paidBefore ?? 0) + [...payments.values()].reduce((a, b) => a + b, 0) }),
    insertPayment: async (row) => {
      if (payments.has(row.razorpay_payment_id)) return false;
      payments.set(row.razorpay_payment_id, row.amount_paise);
      log.push(`payment:${row.razorpay_payment_id}:${row.amount_paise}:${row.rent_cycle_id}:${row.note}`);
      return true;
    },
    addIssue: async (_t, _c, text) => void log.push(`issue:${text}`),
    resolveClaims: async (c) => void log.push(`resolve:${c}`),
    tenant: async () => ({ phone: "+919812345678", language: "en", is_demo: false, opted_out_at: null, archived_at: null, ...opts.tenant }),
    saveOutbound: async (_t, m) => void log.push(`saved:${m.sid}`),
  };
  const deps = { store, send: async (_to: string, body: string) => (sent.push(body), { ok: true as const, sid: "SM1" }), log: (m: string) => void log.push(`log:${m}`) };
  return { apply: (e: WebhookEvent) => applyLinkEvent(deps, e), log, sent };
}

describe("applyLinkEvent", () => {
  it("records a part payment once and sends a receipt with what's left", async () => {
    const t = setup();
    await t.apply(event());
    await t.apply(event()); // Razorpay sends it again
    expect(t.log.filter((l) => l.startsWith("payment:"))).toEqual(["payment:pay_1:500000:c1:Paid by UPI through the payment link"]);
    expect(t.sent).toHaveLength(1);
    expect(t.sent[0]).toContain("Rs 5,000 received for the December 2026 rent, thank you. Remaining: Rs 2,000.");
  });

  it("on the final payment, resolves open payment claims", async () => {
    const t = setup({ paidBefore: 500000 });
    await t.apply(event({ event: "payment_link.paid" }, { id: "pay_2", amountPaise: 200000 }));
    expect(t.log).toContain("resolve:c1");
    expect(t.sent[0]).toContain("fully paid");
  });

  it("records an overpayment and logs an issue", async () => {
    const t = setup({ paidBefore: 600000 });
    await t.apply(event({}, { amountPaise: 500000 }));
    expect(t.log).toContain("payment:pay_1:500000:c1:Paid by UPI through the payment link");
    expect(t.log).toContain("issue:Paid ₹4,000 more than the balance through the payment link.");
  });

  it("ignores unknown links, uncaptured payments and status-only events", async () => {
    const t = setup({ link: false });
    await t.apply(event());
    const u = setup();
    await u.apply(event({}, { status: "authorized" }));
    await u.apply(event({ event: "payment_link.expired", link: { ...event().link, status: "expired" }, payment: null }));
    expect([...t.log, ...u.log].some((l) => l.startsWith("payment:"))).toBe(false);
    expect(u.log).toContain("link:l1:expired:500000");
  });

  it("uses our link's month even if the notes disagree, and never messages demo or paused tenants", async () => {
    const t = setup({ tenant: { is_demo: true } });
    await t.apply(event({ link: { ...event().link, notes: { rent_cycle_id: "other" } } }));
    expect(t.log).toContain("payment:pay_1:500000:c1:Paid by UPI through the payment link");
    expect(t.sent).toEqual([]);
    const u = setup({ tenant: { opted_out_at: "2026-12-01" } });
    await u.apply(event());
    expect(u.sent).toEqual([]);
  });
});
