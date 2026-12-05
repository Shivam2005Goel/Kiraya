import type { Metadata } from "next";
import { createTenant } from "../actions";
import { TenantForm } from "../tenant-form";

export const metadata: Metadata = { title: "Add tenant · Kiraya" };

export default function NewTenantPage() {
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Add tenant</h1>
      <TenantForm action={createTenant} submitLabel="Add tenant" cancelHref="/" />
    </div>
  );
}
