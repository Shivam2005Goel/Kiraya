import Link from "next/link";
import { Suspense } from "react";
import { SavedToast } from "@/components/saved-toast";
import { Button } from "@/components/ui/button";
import { LiveUpdates } from "@/components/live-updates";
import { alertCount, loadAlerts } from "@/lib/alerts.ts";
import { requireLandlord } from "@/lib/auth.ts";
import { getEnv } from "@/lib/env.ts";
import { signOut } from "../(auth)/actions";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { landlord, supabase } = await requireLandlord();
  const alerts = alertCount(await loadAlerts(supabase));
  const env = getEnv();
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col">
      <header className="sticky top-0 z-10 flex items-center justify-between border-b bg-background/95 px-4 py-3 backdrop-blur">
        <Link href="/" className="text-lg font-semibold tracking-tight">
          Kiraya
        </Link>
        <div className="flex items-center gap-2">
          <Link href="/alerts" className="rounded-md px-2 py-1 text-sm font-medium hover:bg-muted" aria-label={`Alerts: ${alerts}`}>
            Alerts
            {alerts ? <span className="ml-1 rounded-full bg-destructive px-1.5 py-0.5 text-xs text-white">{alerts}</span> : null}
          </Link>
          <span className="max-w-24 truncate text-sm text-muted-foreground">{landlord.name}</span>
          <form action={signOut}>
            <Button type="submit" variant="ghost" size="sm">
              Log out
            </Button>
          </form>
        </div>
      </header>
      <main className="flex-1 px-4 pt-4 pb-28">{children}</main>
      <Suspense>
        <SavedToast />
      </Suspense>
      <LiveUpdates url={env.NEXT_PUBLIC_SUPABASE_URL} anonKey={env.NEXT_PUBLIC_SUPABASE_ANON_KEY} />
    </div>
  );
}
