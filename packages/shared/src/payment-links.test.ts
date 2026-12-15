import { describe, expect, it } from "vitest";
import { ensurePaymentLink, linkMessage, linkPlan, parseLinkWebhook, receiptMessage, type LinkStore, type StoredLink } from "./index.ts";

const NOW = new Date("2026-12-08T06:00:00Z");
const link = (over: Partial<StoredLink> = {}): StoredLink => ({
  id: "l1",
  razorpay_link_id: "plink_1",
  short_url: "https://rzp.io/old",
  amount_paise: 700000,
  amount_paid_paise: 0,
  status: "created",
  expires_at: "2026-12-20T00:00:00Z",
  ...over,
});

describe("linkPlan", () => {
  it("reuses, replaces or creates", () => {
    expect(linkPlan(0, link(), NOW)).toBe("none");
    expect(linkPlan(700000, null, NOW)).toBe("create");
    expect(linkPlan(700000, link(), NOW)).toBe("reuse");
    expect(linkPlan(200000, link({ status: "partially_paid", amount_paid_paise: 500000 }), NOW)).toBe("reuse");
    expect(linkPlan(500000, link(), NOW)).toBe("replace"); // cash was recorded since
    expect(linkPlan(700000, link({ expires_at: "2026-12-08T20:00:00Z" }), NOW)).toBe("replace"); // expires within a day
    expect(linkPlan(100000, link({ status: "partially_paid", amount_paid_paise: 500000 }), NOW)).toBe("create"); // can't cancel
    for (const status of ["paid", "expired", "cancelled"]) expect(linkPlan(700000, link({ status }), NOW)).toBe("create");
  });
});

describe("ensurePaymentLink", () => {
  function setup(latest: StoredLink | null, created = true) {
    const requests: { url: string; body: Record<string, unknown> }[] = [];
    const saved: unknown[] = [];
    const cancelled: string[] = [];
    const fetchFn = (async (url: string, init: RequestInit) => {
      requests.push({ url, body: JSON.parse(String(init.body)) });
      if (url.endsWith("/cancel")) return Response.json({});
      return created ? Response.json({ id: "plink_new", short_url: "https://rzp.io/new" }) : Response.json({ error: { description: "bad" } }, { status: 400 });
    }) as unknown as typeof fetch;
    const store: LinkStore = { latest: async () => latest, save: async (r) => void saved.push(r), markCancelled: async (id) => void cancelled.push(id) };
    const cycle = { id: "c1", tenantId: "t1", tenantName: "Ravi Kumar", phone: "+919812345678", month: "December 2026", balancePaise: 700000 };
    return { run: () => ensurePaymentLink({ keyId: "rzp_test_x", keySecret: "s", fetchFn }, store, cycle, NOW), requests, saved, cancelled };
  }

  it("reuses a matching link without calling Razorpay", async () => {
    const t = setup(link());
    expect(await t.run()).toEqual({ ok: true, url: "https://rzp.io/old" });
    expect(t.requests).toEqual([]);
  });

  it("creates a link that accepts part payments, with our reference and notes", async () => {
    const t = setup(null);
    expect(await t.run()).toEqual({ ok: true, url: "https://rzp.io/new" });
    expect(t.requests[0]!.body).toMatchObject({
      amount: 700000,
      currency: "INR",
      accept_partial: true,
      first_min_partial_amount: 50000,
      notify: { sms: false, email: false },
      notes: { rent_cycle_id: "c1", tenant_id: "t1" },
      expire_by: Math.floor(NOW.getTime() / 1000) + 15 * 86400,
    });
    expect(t.saved[0]).toMatchObject({ id: t.requests[0]!.body.reference_id, razorpay_link_id: "plink_new", amount_paise: 700000 });
  });

  it("cancels an outdated unpaid link first, and reports Razorpay errors", async () => {
    const t = setup(link({ amount_paise: 900000 }));
    await t.run();
    expect(t.requests[0]!.url).toBe("https://api.razorpay.com/v1/payment_links/plink_1/cancel");
    expect(t.cancelled).toEqual(["l1"]);
    expect(await setup(null, false).run()).toEqual({ ok: false, error: "bad" });
  });
});

describe("parseLinkWebhook", () => {
  const body = {
    event: "payment_link.partially_paid",
    payload: {
      payment_link: { entity: { id: "plink_1", reference_id: "l1", status: "partially_paid", amount_paid: 500000, notes: { rent_cycle_id: "c1" } } },
      payment: { entity: { id: "pay_1", amount: 500000, status: "captured", method: "upi", created_at: 1765180800 } },
    },
  };
  it("reads the link and the payment", () => {
    expect(parseLinkWebhook(body)).toEqual({
      event: "payment_link.partially_paid",
      link: { id: "plink_1", referenceId: "l1", status: "partially_paid", amountPaidPaise: 500000, notes: { rent_cycle_id: "c1" } },
      payment: { id: "pay_1", amountPaise: 500000, status: "captured", method: "upi", paidAt: new Date(1765180800 * 1000) },
    });
  });
  it("rejects other events and broken payloads", () => {
    expect(parseLinkWebhook({ event: "payment.captured", payload: body.payload })).toBeNull();
    expect(parseLinkWebhook({ event: "payment_link.paid", payload: {} })).toBeNull();
    expect(parseLinkWebhook(null)).toBeNull();
    expect(parseLinkWebhook({ ...body, payload: { ...body.payload, payment: { entity: { id: "pay_1", amount: -5 } } } })!.payment).toBeNull();
  });
});

describe("messages", () => {
  it("writes the link message and receipts in both languages", () => {
    expect(linkMessage({ tenantName: "Ravi", month: "December", balance: "₹7,000", url: "https://rzp.io/x" }, "hi")).toContain("Namaste Ravi ji, December ka rent (Rs 7,000) yahan pay karein");
    expect(receiptMessage({ amountPaise: 500000, month: "December", remainingPaise: 200000, ref: "pay_1" }, "en")).toContain("Rs 5,000 received for the December rent, thank you. Remaining: Rs 2,000.");
    expect(receiptMessage({ amountPaise: 200000, month: "December", remainingPaise: 0, ref: "pay_2" }, "hi")).toContain("December ka rent poora ho gaya.");
  });
});
