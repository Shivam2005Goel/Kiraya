import type { Metadata } from "next";
import Link from "next/link";
import { loadAlerts } from "@/lib/alerts.ts";
import { requireLandlord } from "@/lib/auth.ts";
import { AlertsTabs } from "./alerts-tabs";

export const metadata: Metadata = { title: "Alerts · Kiraya" };

// specs/13-realtime-alerts.md
export default async function AlertsPage() {
  const { supabase } = await requireLandlord();
  const alerts = await loadAlerts(supabase);

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <Link href="/" className="inline-flex items-center gap-1 text-sm text-muted-foreground transition-colors hover:text-foreground">
          ← All tenants
        </Link>
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Alerts</h1>
        <p className="text-sm text-muted-foreground">
          Review payment claims, disputes, broken promises, and tenant requests in one place.
        </p>
      </div>

      <AlertsTabs alerts={alerts} />
    </div>
  );
}
