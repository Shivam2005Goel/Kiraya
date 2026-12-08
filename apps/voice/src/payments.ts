import { createHmac, timingSafeEqual } from "node:crypto";
import {
  cleanName,
  ensurePaymentLink,
  formatINR,
  formatMonth,
  istToday,
  linkMessage,
  monthStart,
  receiptMessage,
  type LinkStore,
  type RazorpayCreds,
  type SendResult,
  type WebhookEvent,
} from "@kiraya/shared";
import type { Db } from "./db.ts";

// Razorpay payment links: sending them, and recording payments from the verified webhook. specs/11-payments.md
// Only this webhook (and the landlord, in the dashboard) ever writes a payment.

/** Razorpay signs the raw body with HMAC-SHA256 (hex) using the webhook secret. */
export function verifyRazorpaySignature(secret: string, rawBody: string, signature: string | undefined): boolean {
  if (!signature) return false;
  const expected = Buffer.from(createHmac("sha256", secret).update(rawBody).digest("hex"));
  const given = Buffer.from(signature);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

type Lang = "hi" | "en";
const lang = (language: string): Lang => (language === "en" ? "en" : "hi");

export interface PaymentStore {
  findLink(razorpayLinkId: string): Promise<{ id: string; tenant_id: string; rent_cycle_id: string } | null>;
  updateLink(id: string, status: string, amountPaidPaise: number): Promise<void>;
  cycle(id: string): Promise<{ period: string; amount_due_paise: number; amount_paid_paise: number } | null>;
  /** False if this Razorpay payment is already recorded. */
  insertPayment(row: { tenant_id: string; rent_cycle_id: string; amount_paise: number; razorpay_payment_id: string; razorpay_payment_link_id: string; note: string; paid_at: string }): Promise<boolean>;
  addIssue(tenantId: string, cycleId: string, text: string): Promise<void>;
  resolveClaims(cycleId: string): Promise<void>;
  tenant(id: string): Promise<{ phone: string; language: string; is_demo: boolean; opted_out_at: string | null; archived_at: string | null } | null>;
  saveOutbound(tenantId: string, msg: { sid: string | null; body: string; reason: string | null; language: Lang }): Promise<void>;
}

export interface PaymentDeps {
  store: PaymentStore;
  send: (to: string, body: string) => Promise<SendResult>;
  log: (msg: string) => void;
}

/** Applies one verified payment-link event. Safe to repeat: a payment ID is recorded only once. */
export async function applyLinkEvent(deps: PaymentDeps, e: WebhookEvent): Promise<void> {
  const { store } = deps;
  const link = await store.findLink(e.link.id);
  if (!link) return deps.log(`razorpay: ignored ${e.event} for an unknown link`);
  if (e.link.status) await store.updateLink(link.id, e.link.status, e.link.amountPaidPaise);

  const p = e.payment;
  if (!["payment_link.paid", "payment_link.partially_paid"].includes(e.event) || !p) return;
  if (p.status !== "captured") return deps.log(`razorpay: payment for link ${link.id} not captured (${p.status})`);
  // Our own row decides the month; the notes are only a cross-check.
  if (e.link.notes.rent_cycle_id && e.link.notes.rent_cycle_id !== link.rent_cycle_id) deps.log(`razorpay: notes don't match link ${link.id}; using our record`);

  const before = await store.cycle(link.rent_cycle_id);
  if (!before) return deps.log(`razorpay: rent month for link ${link.id} is gone; payment ${p.id} not recorded`);
  const balanceBefore = Math.max(0, before.amount_due_paise - before.amount_paid_paise);
  const method = p.method === "upi" ? "UPI" : p.method === "card" ? "card" : p.method === "netbanking" ? "net banking" : (p.method ?? "online");
  const recorded = await store.insertPayment({
    tenant_id: link.tenant_id,
    rent_cycle_id: link.rent_cycle_id,
    amount_paise: p.amountPaise,
    razorpay_payment_id: p.id,
    razorpay_payment_link_id: e.link.id,
    note: `Paid by ${method} through the payment link`,
    paid_at: p.paidAt.toISOString(),
  });
  if (!recorded) return; // a repeat of an event we already handled

  if (p.amountPaise > balanceBefore)
    await store.addIssue(link.tenant_id, link.rent_cycle_id, `Paid ${formatINR(p.amountPaise - balanceBefore)} more than the balance through the payment link.`);
  const remaining = Math.max(0, balanceBefore - p.amountPaise);
  if (remaining === 0) await store.resolveClaims(link.rent_cycle_id);

  const tenant = await store.tenant(link.tenant_id);
  if (!tenant || tenant.is_demo || tenant.opted_out_at || tenant.archived_at) return;
  const l = lang(tenant.language);
  const body = receiptMessage({ amountPaise: p.amountPaise, month: formatMonth(before.period), remainingPaise: remaining, ref: p.id }, l);
  const sent = await deps.send(tenant.phone, body);
  await store.saveOutbound(link.tenant_id, { sid: sent.ok ? sent.sid : null, body, reason: sent.ok ? null : sent.reason, language: l });
}

export function linkStoreFor(db: Db): LinkStore {
  return {
    async latest(cycleId) {
      const { data } = await db
        .from("payment_links")
        .select("id, razorpay_link_id, short_url, amount_paise, amount_paid_paise, status, expires_at")
        .eq("rent_cycle_id", cycleId)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      return data;
    },
    async save(row) {
      const { error } = await db.from("payment_links").insert(row);
      if (error) throw new Error(`payment_links insert: ${error.code}`);
    },
    async markCancelled(id) {
      await db.from("payment_links").update({ status: "cancelled", updated_at: new Date().toISOString() }).eq("id", id);
    },
  };
}

export function createPaymentStore(db: Db, saveOutbound: PaymentStore["saveOutbound"]): PaymentStore {
  return {
    async findLink(razorpayLinkId) {
      const { data } = await db.from("payment_links").select("id, tenant_id, rent_cycle_id").eq("razorpay_link_id", razorpayLinkId).maybeSingle();
      return data;
    },
    async updateLink(id, status, amountPaidPaise) {
      await db.from("payment_links").update({ status, amount_paid_paise: amountPaidPaise, updated_at: new Date().toISOString() }).eq("id", id);
    },
    async cycle(id) {
      const { data } = await db.from("rent_cycles").select("period, amount_due_paise, amount_paid_paise").eq("id", id).maybeSingle();
      return data;
    },
    async insertPayment(row) {
      const { error } = await db.from("payments").insert({ ...row, source: "razorpay" });
      if (error?.code === "23505") return false;
      if (error) throw new Error(`payments insert: ${error.code}`);
      return true;
    },
    async addIssue(tenantId, cycleId, text) {
      await db.from("issues").insert({ tenant_id: tenantId, rent_cycle_id: cycleId, kind: "other", description: text });
    },
    async resolveClaims(cycleId) {
      await db.from("issues").update({ status: "resolved", resolved_at: new Date().toISOString() }).eq("rent_cycle_id", cycleId).eq("kind", "payment_claim").eq("status", "open");
    },
    async tenant(id) {
      const { data } = await db.from("tenants").select("phone, language, is_demo, opted_out_at, archived_at").eq("id", id).maybeSingle();
      return data;
    },
    saveOutbound,
  };
}

/** Sends this month's link on WhatsApp, for the agent's send_payment_link tool. */
export function createLinkSender(deps: { db: Db; razorpay: RazorpayCreds | null; send: (to: string, body: string) => Promise<SendResult>; saveOutbound: PaymentStore["saveOutbound"] }) {
  return async (tenantId: string): Promise<{ ok: true } | { ok: false; error: string }> => {
    if (!deps.razorpay) return { ok: false, error: "Payments aren't set up yet." };
    const { db } = deps;
    const [{ data: t }, { data: cycle }] = await Promise.all([
      db.from("tenants").select("name, phone, language, is_demo, opted_out_at").eq("id", tenantId).maybeSingle(),
      db.from("rent_cycles").select("id, period, amount_due_paise, amount_paid_paise").eq("tenant_id", tenantId).eq("period", monthStart(istToday())).maybeSingle(),
    ]);
    if (!t || t.is_demo) return { ok: false, error: "This tenant can't be messaged." };
    if (!cycle) return { ok: false, error: "Nothing is due." };
    const balancePaise = cycle.amount_due_paise - cycle.amount_paid_paise;
    const link = await ensurePaymentLink(deps.razorpay, linkStoreFor(db), {
      id: cycle.id,
      tenantId,
      tenantName: t.name,
      phone: t.phone,
      month: formatMonth(cycle.period),
      balancePaise,
    });
    if (!link.ok) return link;
    const l = lang(t.language);
    const body = linkMessage({ tenantName: cleanName(t.name, "first"), month: formatMonth(cycle.period), balance: formatINR(balancePaise), url: link.url }, l);
    const sent = await deps.send(t.phone, body);
    await deps.saveOutbound(tenantId, { sid: sent.ok ? sent.sid : null, body, reason: sent.ok ? null : sent.reason, language: l });
    return sent.ok ? { ok: true } : { ok: false, error: sent.reason };
  };
}
