import type { Metadata } from "next";
import Link from "next/link";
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
    <div className="mx-auto max-w-2xl space-y-4">
      <Link
        href={`/tenants/${t.id}`}
        className="inline-flex items-center gap-1 text-sm text-muted-foreground transition-colors hover:text-foreground"
      >
        ← {t.name}
      </Link>
      <div className="space-y-5 rounded-3xl bg-card p-5 shadow-soft ring-1 ring-foreground/[0.06] sm:p-8">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Edit {t.name}</h1>
          <p className="mt-0.5 text-sm text-muted-foreground">{t.unit}</p>
        </div>
        <TenantForm
          action={updateTenant.bind(null, t.id)}
          submitLabel="Save changes"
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
    </div>
  );
}
