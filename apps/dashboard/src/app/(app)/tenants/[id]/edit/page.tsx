import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";
import { requireLandlord } from "@/lib/auth.ts";
import { updateTenant } from "../../actions";
import { TenantForm } from "../../tenant-form";

export const metadata: Metadata = { title: "Edit tenant · Kiraya" };

export default async function EditTenantPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();

  const { supabase } = await requireLandlord();
  const { data: t } = await supabase.from("tenants").select("*").eq("id", id).maybeSingle();
  if (!t) notFound();

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Edit {t.name}</h1>
      <TenantForm
        action={updateTenant.bind(null, t.id)}
        submitLabel="Save"
        cancelHref={`/tenants/${t.id}`}
        rentHint="Changes this month's rent only if nothing is paid yet."
        initialValues={{
          name: t.name,
          phone: t.phone,
          unit: t.unit,
          rent: String(t.monthly_rent_paise / 100),
          due_day: String(t.due_day),
          language: t.language,
          move_in_date: t.move_in_date ?? "",
          notes: t.notes ?? "",
        }}
      />
    </div>
  );
}
