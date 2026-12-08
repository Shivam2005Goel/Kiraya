"use server";

import {
  istToday,
  paidAtFromDate,
  parseManualPayment,
  parseTenantForm,
  formatINR,
  linkCheckFor,
  linkMessage,
  payLine,
  sendWhatsApp,
  type ManualPaymentErrors,
  type TenantFieldErrors,
} from "@kiraya/shared";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireLandlord } from "@/lib/auth.ts";
import { getEnv } from "@/lib/env.ts";
import { loadReminder, loadReminderRows, paymentLinkFor, razorpayCreds } from "@/lib/reminder.ts";

export type TenantFormState = {
  errors?: TenantFieldErrors;
  error?: string;
  values?: Record<string, string>;
};

export type ActionResult = { ok: true } | { ok: false; error: string };

const FIELDS = ["name", "phone", "unit", "rent", "due_day", "language", "move_in_date", "notes"] as const;
const uuid = z.uuid();

const DUPLICATE_PHONE = "Another active tenant already has this number";

function formValues(formData: FormData) {
  return Object.fromEntries(FIELDS.map((f) => [f, String(formData.get(f) ?? "")]));
}

/** Postgres unique violation on the active-phone index. */
function isDuplicatePhone(error: { code?: string; message?: string } | null) {
  return error?.code === "23505" && Boolean(error.message?.includes("tenants_phone_active"));
}

export async function createTenant(_prev: TenantFormState, formData: FormData): Promise<TenantFormState> {
  const { supabase } = await requireLandlord();
  const values = formValues(formData);
  const parsed = parseTenantForm(values);
  if (!parsed.ok) return { errors: parsed.errors, values };

  const { data, error } = await supabase.from("tenants").insert(parsed.data).select("id").single();
  if (isDuplicatePhone(error)) return { errors: { phone: DUPLICATE_PHONE }, values };
  if (error || !data) return { error: "Couldn't save the tenant. Try again.", values };

  // This month's cycle straight away (skipped if they move in later). Idempotent.
  await supabase.rpc("create_rent_cycles", { p_period: istToday() });

  revalidatePath("/");
  redirect(`/tenants/${data.id}?saved=tenant`);
}

export async function updateTenant(id: string, _prev: TenantFormState, formData: FormData): Promise<TenantFormState> {
  const { supabase } = await requireLandlord();
  if (!uuid.safeParse(id).success) return { error: "Tenant not found" };

  const values = formValues(formData);
  const parsed = parseTenantForm(values);
  if (!parsed.ok) return { errors: parsed.errors, values };

  // Rent and due-day changes reach this month's cycle through a database trigger (unpaid cycles only).
  const { data, error } = await supabase.from("tenants").update(parsed.data).eq("id", id).select("id");
  if (isDuplicatePhone(error)) return { errors: { phone: DUPLICATE_PHONE }, values };
  if (error) return { error: "Couldn't save the tenant. Try again.", values };
  if (!data?.length) return { error: "Tenant not found" };

  revalidatePath("/");
  revalidatePath(`/tenants/${id}`);
  redirect(`/tenants/${id}?saved=tenant`);
}

export async function setContactPaused(id: string, paused: boolean): Promise<ActionResult> {
  const { supabase } = await requireLandlord();
  if (!uuid.safeParse(id).success) return { ok: false, error: "Tenant not found" };

  const { error } = await supabase
    .from("tenants")
    .update({ opted_out_at: paused ? new Date().toISOString() : null })
    .eq("id", id);
  if (error) return { ok: false, error: "Couldn't update the tenant. Try again." };

  revalidatePath("/");
  revalidatePath(`/tenants/${id}`);
  return { ok: true };
}

/** Marks an issue (repair, complaint, payment claim, dispute) as resolved. A resolved claim or dispute takes the month off Needs check. */
export async function resolveIssue(tenantId: string, issueId: string): Promise<ActionResult> {
  const { supabase } = await requireLandlord();
  if (!uuid.safeParse(tenantId).success || !uuid.safeParse(issueId).success) return { ok: false, error: "Issue not found" };

  const { data, error } = await supabase
    .from("issues")
    .update({ status: "resolved" })
    .eq("id", issueId)
    .eq("tenant_id", tenantId)
    .select("id");
  if (error) return { ok: false, error: "Couldn't update the issue. Try again." };
  if (!data.length) return { ok: false, error: "Issue not found" };

  revalidatePath("/");
  revalidatePath(`/tenants/${tenantId}`);
  revalidatePath("/alerts");
  return { ok: true };
}

export async function setArchived(id: string, archived: boolean): Promise<ActionResult> {
  const { supabase } = await requireLandlord();
  if (!uuid.safeParse(id).success) return { ok: false, error: "Tenant not found" };

  const { error } = await supabase
    .from("tenants")
    .update({ archived_at: archived ? new Date().toISOString() : null })
    .eq("id", id);
  if (isDuplicatePhone(error)) {
    return { ok: false, error: "Can't unarchive: another active tenant has the same number. Change one of them first." };
  }
  if (error) return { ok: false, error: "Couldn't update the tenant. Try again." };

  // Back from the archive: give them this month's cycle if missing.
  if (!archived) await supabase.rpc("create_rent_cycles", { p_period: istToday() });

  revalidatePath("/");
  revalidatePath(`/tenants/${id}`);
  return { ok: true };
}

export type PaymentFormState = {
  ok?: boolean;
  errors?: ManualPaymentErrors;
  error?: string;
  values?: Record<string, string>;
};

/** Landlord records a cash/UPI payment (never the AI). specs/04-dashboard-home.md */
export async function recordPayment(tenant: string, _prev: PaymentFormState, formData: FormData): Promise<PaymentFormState> {
  const { supabase, user } = await requireLandlord();
  if (!uuid.safeParse(tenant).success) return { error: "Tenant not found" };

  const values = Object.fromEntries(
    (["cycle_id", "amount", "paid_on", "note"] as const).map((f) => [f, String(formData.get(f) ?? "")]),
  );

  // Balance comes from the database, never from the form, and the cycle must belong to this tenant.
  const cycle = uuid.safeParse(values.cycle_id).success
    ? (
        await supabase
          .from("rent_cycles")
          .select("id, amount_due_paise, amount_paid_paise")
          .eq("id", values.cycle_id!)
          .eq("tenant_id", tenant)
          .maybeSingle()
      ).data
    : null;
  if (!cycle) return { errors: { cycle_id: "Choose a month" }, values };

  const balance = cycle.amount_due_paise - cycle.amount_paid_paise;
  if (balance <= 0) return { errors: { cycle_id: "This month is already paid in full" }, values };

  const parsed = parseManualPayment(values, { balancePaise: balance, today: istToday() });
  if (!parsed.ok) return { errors: parsed.errors, values };

  const { error } = await supabase.from("payments").insert({
    rent_cycle_id: cycle.id,
    tenant_id: tenant,
    amount_paise: parsed.data.amount_paise,
    source: "manual",
    note: parsed.data.note,
    recorded_by: user.id,
    paid_at: paidAtFromDate(parsed.data.paid_on),
  });
  if (error) return { error: "Couldn't record the payment. Try again.", values };

  revalidatePath("/");
  revalidatePath(`/tenants/${tenant}`);
  return { ok: true };
}

/** Deletes a payment the landlord recorded by hand. Razorpay payments can't be deleted (RLS). */
export async function deletePayment(tenant: string, paymentId: string): Promise<ActionResult> {
  const { supabase } = await requireLandlord();
  if (!uuid.safeParse(tenant).success || !uuid.safeParse(paymentId).success) {
    return { ok: false, error: "Payment not found" };
  }

  const { data, error } = await supabase
    .from("payments")
    .delete()
    .eq("id", paymentId)
    .eq("tenant_id", tenant)
    .eq("source", "manual")
    .select("id");
  if (error) return { ok: false, error: "Couldn't delete the payment. Try again." };
  if (!data?.length) return { ok: false, error: "Only payments you recorded by hand can be deleted" };

  revalidatePath("/");
  revalidatePath(`/tenants/${tenant}`);
  return { ok: true };
}

export async function deleteTenant(id: string, confirmName: string): Promise<ActionResult> {
  const { supabase } = await requireLandlord();
  if (!uuid.safeParse(id).success) return { ok: false, error: "Tenant not found" };

  const { data: tenant } = await supabase.from("tenants").select("name").eq("id", id).maybeSingle();
  if (!tenant) return { ok: false, error: "Tenant not found" };
  if (confirmName.trim().toLowerCase() !== tenant.name.trim().toLowerCase()) {
    return { ok: false, error: "The name doesn't match" };
  }

  // Cascades to cycles, payments, promises, interactions and issues.
  const { error } = await supabase.from("tenants").delete().eq("id", id);
  if (error) return { ok: false, error: "Couldn't delete the tenant. Try again." };

  revalidatePath("/");
  redirect("/?saved=deleted");
}

/** Sends a WhatsApp message and logs it on the tenant's conversation. */
async function sendAndLog(supabase: Awaited<ReturnType<typeof requireLandlord>>["supabase"], tenantId: string, to: string, body: string, language: "hi" | "en"): Promise<ActionResult> {
  const env = getEnv();
  const sent = await sendWhatsApp(
    { accountSid: env.TWILIO_ACCOUNT_SID, authToken: env.TWILIO_AUTH_TOKEN, from: env.TWILIO_WHATSAPP_FROM },
    { to, body, statusCallback: new URL("/twilio/message-status", env.PUBLIC_VOICE_URL).toString() },
  );
  await supabase.from("interactions").insert({
    tenant_id: tenantId,
    channel: "whatsapp",
    direction: "outbound",
    status: sent.ok ? "queued" : "failed",
    body,
    twilio_sid: sent.ok ? sent.sid : null,
    summary: sent.ok ? null : sent.reason,
    language,
    started_at: new Date().toISOString(),
  });
  revalidatePath(`/tenants/${tenantId}`);
  return sent.ok ? { ok: true } : { ok: false, error: sent.reason };
}

/** Sends this month's WhatsApp reminder now (specs/10-whatsapp.md), with the payment link if payments are set up
 * (specs/11-payments.md). The text is rebuilt here, never taken from the browser. */
export async function sendReminder(tenantId: string): Promise<ActionResult> {
  const { supabase } = await requireLandlord();
  if (!uuid.safeParse(tenantId).success) return { ok: false, error: "Tenant not found" };

  const reminder = await loadReminder(supabase, tenantId);
  if (!reminder.ok) return { ok: false, error: reminder.reason };
  // A reminder without the link is still worth sending.
  const link = razorpayCreds() ? await paymentLinkFor(supabase, reminder.cycle).catch(() => null) : null;
  const body = link?.ok ? `${reminder.text}\n\n${payLine(link.url, reminder.language)}` : reminder.text;
  return sendAndLog(supabase, tenantId, reminder.phone, body, reminder.language);
}

/** Sends just this month's payment link on WhatsApp (specs/11-payments.md). */
export async function sendPaymentLink(tenantId: string): Promise<ActionResult> {
  const { supabase } = await requireLandlord();
  if (!uuid.safeParse(tenantId).success) return { ok: false, error: "Tenant not found" };

  const rows = await loadReminderRows(supabase, tenantId);
  const check = rows ? linkCheckFor(rows, new Date()) : { ok: false as const, reason: "Tenant not found." };
  if (!check.ok) return { ok: false, error: check.reason };
  const link = await paymentLinkFor(supabase, check.cycle);
  if (!link.ok) return { ok: false, error: link.error };
  const body = linkMessage({ tenantName: check.firstName, month: check.cycle.month, balance: formatINR(check.cycle.balancePaise), url: link.url }, check.language);
  return sendAndLog(supabase, tenantId, check.cycle.phone, body, check.language);
}
