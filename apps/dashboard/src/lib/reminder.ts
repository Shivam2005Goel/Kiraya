import { ensurePaymentLink, istToday, monthStart, reminderFor, type LinkStore, type LinkTarget, type RazorpayCreds, type Reminder, type ReminderRows } from "@kiraya/shared";
import type { Supabase } from "@/lib/supabase/server.ts";
import { getEnv } from "@/lib/env.ts";

// Loading what the Send reminder and Send payment link buttons need. The checks and texts are in
// @kiraya/shared (reminders.ts), shared with the scheduler. specs/10-whatsapp.md, specs/11-payments.md

export async function loadReminderRows(supabase: Supabase, tenantId: string, now = new Date()): Promise<ReminderRows | null> {
  const [{ data: tenant }, { data: landlord }, { data: cycle }] = await Promise.all([
    supabase.from("tenants").select("id, name, phone, unit, language, is_demo, archived_at, opted_out_at").eq("id", tenantId).maybeSingle(),
    supabase.from("landlord").select("name").limit(1).maybeSingle(),
    supabase
      .from("rent_cycles")
      .select("id, period, due_date, amount_due_paise, amount_paid_paise, status")
      .eq("tenant_id", tenantId)
      .eq("period", monthStart(istToday(now)))
      .maybeSingle(),
  ]);
  if (!tenant) return null;
  const { data: latestPromise } = cycle
    ? await supabase.from("promises").select("status, amount_paise, promised_date").eq("rent_cycle_id", cycle.id).order("created_at", { ascending: false }).limit(1).maybeSingle()
    : { data: null };
  return { tenant, landlordName: landlord?.name ?? null, cycle, latestPromise };
}

export async function loadReminder(supabase: Supabase, tenantId: string, now = new Date()): Promise<Reminder> {
  const rows = await loadReminderRows(supabase, tenantId, now);
  return rows ? reminderFor(rows, now) : { ok: false, reason: "Tenant not found." };
}

/** Razorpay keys, or null while payments aren't set up. */
export function razorpayCreds(): RazorpayCreds | null {
  const env = getEnv();
  return env.RAZORPAY_KEY_ID && env.RAZORPAY_KEY_SECRET ? { keyId: env.RAZORPAY_KEY_ID, keySecret: env.RAZORPAY_KEY_SECRET } : null;
}

export async function paymentLinkFor(supabase: Supabase, cycle: LinkTarget) {
  const creds = razorpayCreds();
  if (!creds) return { ok: false as const, error: "Payment links aren't set up (Razorpay keys missing)." };
  const store: LinkStore = {
    async latest(cycleId) {
      const { data } = await supabase
        .from("payment_links")
        .select("id, razorpay_link_id, short_url, amount_paise, amount_paid_paise, status, expires_at")
        .eq("rent_cycle_id", cycleId)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      return data;
    },
    async save(row) {
      const { error } = await supabase.from("payment_links").insert(row);
      if (error) throw new Error(`payment_links insert: ${error.code}`);
    },
    async markCancelled(id) {
      await supabase.from("payment_links").update({ status: "cancelled", updated_at: new Date().toISOString() }).eq("id", id);
    },
  };
  return ensurePaymentLink(creds, store, cycle);
}
