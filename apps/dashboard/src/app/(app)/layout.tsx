import { Suspense } from "react";
import { AppShell } from "@/components/app-shell";
import { LiveUpdates } from "@/components/live-updates";
import { SavedToast } from "@/components/saved-toast";
import { alertCount, loadAlerts } from "@/lib/alerts.ts";
import { requireLandlord } from "@/lib/auth.ts";
import { getEnv } from "@/lib/env.ts";
import { signOut } from "../(auth)/actions";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { landlord, supabase } = await requireLandlord();
  const [alerts, archivedRes] = await Promise.all([
    loadAlerts(supabase),
    supabase.from("tenants").select("id", { count: "exact", head: true }).not("archived_at", "is", null),
  ]);
  const alertsTotal = alertCount(alerts);
  const archivedCount = archivedRes.count ?? 0;
  const env = getEnv();

  return (
    <AppShell
      landlordName={landlord.name}
      alertsCount={alertsTotal}
      archivedCount={archivedCount}
      signOutAction={signOut}
    >
      {children}
      <Suspense>
        <SavedToast />
      </Suspense>
      <LiveUpdates url={env.NEXT_PUBLIC_SUPABASE_URL} anonKey={env.NEXT_PUBLIC_SUPABASE_ANON_KEY} />
    </AppShell>
  );
}
