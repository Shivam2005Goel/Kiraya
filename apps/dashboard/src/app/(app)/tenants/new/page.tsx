import type { Metadata } from "next";
import Link from "next/link";
import { createTenant } from "../actions";
import { TenantForm } from "../tenant-form";

export const metadata: Metadata = { title: "Add tenant · Kiraya" };

export default function NewTenantPage() {
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <Link href="/" className="inline-flex items-center gap-1 text-sm text-muted-foreground transition-colors hover:text-foreground">
        ← All tenants
      </Link>
      <div className="space-y-5 rounded-3xl bg-card p-5 shadow-soft ring-1 ring-foreground/[0.06] sm:p-8">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Add tenant</h1>
          <p className="mt-0.5 text-sm text-muted-foreground">Set up monthly rent details and communication language.</p>
        </div>
        <TenantForm action={createTenant} submitLabel="Add tenant" cancelHref="/" />
      </div>
    </div>
  );
}
