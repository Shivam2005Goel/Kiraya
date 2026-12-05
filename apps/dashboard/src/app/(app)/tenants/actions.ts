"use server";

import { istToday, parseTenantForm, type TenantFieldErrors } from "@kiraya/shared";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireLandlord } from "@/lib/auth.ts";

export type TenantFormState = {
  errors?: TenantFieldErrors;
  error?: string;
  values?: Record<string, string>;
};

export type ActionResult = { ok: true } | { ok: false; error: string };

const FIELDS = ["name", "phone", "unit", "rent", "due_day", "language", "move_in_date", "notes"] as const;
const tenantId = z.uuid();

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
  if (!tenantId.safeParse(id).success) return { error: "Tenant not found" };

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
  if (!tenantId.safeParse(id).success) return { ok: false, error: "Tenant not found" };

  const { error } = await supabase
    .from("tenants")
    .update({ opted_out_at: paused ? new Date().toISOString() : null })
    .eq("id", id);
  if (error) return { ok: false, error: "Couldn't update the tenant. Try again." };

  revalidatePath("/");
  revalidatePath(`/tenants/${id}`);
  return { ok: true };
}

export async function setArchived(id: string, archived: boolean): Promise<ActionResult> {
  const { supabase } = await requireLandlord();
  if (!tenantId.safeParse(id).success) return { ok: false, error: "Tenant not found" };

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

export async function deleteTenant(id: string, confirmName: string): Promise<ActionResult> {
  const { supabase } = await requireLandlord();
  if (!tenantId.safeParse(id).success) return { ok: false, error: "Tenant not found" };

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
