// Razorpay Payment Links through the REST API with fetch (no SDK), shared by the dashboard and the voice server.
// The webhook signature check lives in the voice server (it needs node:crypto). specs/11-payments.md

export interface RazorpayCreds {
  keyId: string;
  keySecret: string;
  fetchFn?: typeof fetch;
}

export interface NewLink {
  referenceId: string; // our payment_links.id
  amountPaise: number;
  minPartialPaise: number;
  expireBy: Date;
  description: string;
  customer: { name: string; contact: string };
  notes: Record<string, string>;
}

export type LinkResult = { ok: true; id: string; shortUrl: string } | { ok: false; error: string };

const API = "https://api.razorpay.com/v1/payment_links";
const call = (creds: RazorpayCreds, url: string, body?: unknown) =>
  (creds.fetchFn ?? fetch)(url, {
    method: "POST",
    headers: { authorization: `Basic ${btoa(`${creds.keyId}:${creds.keySecret}`)}`, "content-type": "application/json" },
    body: JSON.stringify(body ?? {}),
  });

export async function createPaymentLink(creds: RazorpayCreds, link: NewLink): Promise<LinkResult> {
  try {
    const res = await call(creds, API, {
      amount: link.amountPaise,
      currency: "INR",
      accept_partial: link.minPartialPaise < link.amountPaise,
      ...(link.minPartialPaise < link.amountPaise ? { first_min_partial_amount: link.minPartialPaise } : {}),
      reference_id: link.referenceId,
      description: link.description.slice(0, 2048),
      customer: link.customer,
      notify: { sms: false, email: false }, // we send it on WhatsApp
      reminder_enable: false,
      expire_by: Math.floor(link.expireBy.getTime() / 1000),
      notes: link.notes,
    });
    const data = (await res.json().catch(() => ({}))) as { id?: string; short_url?: string; error?: { description?: string } };
    if (res.ok && data.id && data.short_url) return { ok: true, id: data.id, shortUrl: data.short_url };
    return { ok: false, error: data.error?.description ?? `Razorpay error ${res.status}` };
  } catch {
    return { ok: false, error: "Couldn't reach Razorpay" };
  }
}

/** Cancels an unpaid link. False if Razorpay refused (for example it's partly paid already). */
export async function cancelPaymentLink(creds: RazorpayCreds, linkId: string): Promise<boolean> {
  try {
    return (await call(creds, `${API}/${encodeURIComponent(linkId)}/cancel`)).ok;
  } catch {
    return false;
  }
}

export const LINK_STATUSES = ["created", "partially_paid", "paid", "expired", "cancelled"] as const;
export type LinkStatus = (typeof LINK_STATUSES)[number];

export interface WebhookEvent {
  event: string;
  link: { id: string; referenceId: string | null; status: LinkStatus | null; amountPaidPaise: number; notes: Record<string, unknown> };
  payment: null | { id: string; amountPaise: number; status: string; method: string | null; paidAt: Date };
}

/** Reads the parts of a payment-link webhook we use. Null if it isn't a payment-link event we understand. */
export function parseLinkWebhook(body: unknown): WebhookEvent | null {
  const b = body as { event?: unknown; payload?: { payment_link?: { entity?: Record<string, unknown> }; payment?: { entity?: Record<string, unknown> } } };
  if (typeof b?.event !== "string" || !b.event.startsWith("payment_link.")) return null;
  const l = b.payload?.payment_link?.entity;
  if (!l || typeof l.id !== "string") return null;
  const p = b.payload?.payment?.entity;
  const status = LINK_STATUSES.find((s) => s === l.status) ?? null;
  const payment =
    p && typeof p.id === "string" && Number.isSafeInteger(p.amount) && (p.amount as number) > 0
      ? {
          id: p.id,
          amountPaise: p.amount as number,
          status: String(p.status ?? ""),
          method: typeof p.method === "string" ? p.method : null,
          paidAt: new Date(Number.isFinite(p.created_at) ? (p.created_at as number) * 1000 : Date.now()),
        }
      : null;
  return {
    event: b.event,
    link: {
      id: l.id,
      referenceId: typeof l.reference_id === "string" ? l.reference_id : null,
      status,
      amountPaidPaise: Number.isSafeInteger(l.amount_paid) ? (l.amount_paid as number) : 0,
      notes: l.notes && typeof l.notes === "object" ? (l.notes as Record<string, unknown>) : {},
    },
    payment,
  };
}
