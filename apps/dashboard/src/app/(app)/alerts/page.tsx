import { formatDate, formatINR } from "@kiraya/shared";
import type { Metadata } from "next";
import Link from "next/link";
import { loadAlerts } from "@/lib/alerts.ts";
import { requireLandlord } from "@/lib/auth.ts";
import { IssuesList } from "../tenants/[id]/issues-list";

export const metadata: Metadata = { title: "Alerts · Kiraya" };

// specs/13-realtime-alerts.md
export default async function AlertsPage() {
  const { supabase } = await requireLandlord();
  const a = await loadAlerts(supabase);
  const empty = !a.claims.length && !a.disputes.length && !a.brokenPromises.length && !a.issues.length && !a.needsCheck.length;

  return (
    <div className="space-y-5">
      <div className="space-y-1">
        <Link href="/" className="text-sm text-muted-foreground">
          ← All tenants
        </Link>
        <h1 className="text-2xl font-semibold">Alerts</h1>
      </div>

      {empty ? <p className="text-sm text-muted-foreground">Nothing needs you right now.</p> : null}

      {a.claims.length ? (
        <Section title="Payments to check" hint="The tenant says they paid. Record it if you got it, then mark resolved.">
          <IssuesList issues={a.claims} />
        </Section>
      ) : null}

      {a.disputes.length ? (
        <Section title="Disputes">
          <IssuesList issues={a.disputes} />
        </Section>
      ) : null}

      {a.brokenPromises.length ? (
        <Section title="Broken promises" hint="Clears when the month is paid or there's a new promise.">
          <ul className="divide-y rounded-lg border">
            {a.brokenPromises.map((p) => (
              <li key={p.cycleId} className="px-3 py-2.5 text-sm">
                <Link href={`/tenants/${p.tenantId}`} className="font-medium underline underline-offset-4">
                  {p.name} · {p.unit}
                </Link>
                <p className="text-muted-foreground">
                  Promised {formatINR(p.amount_paise)} by {formatDate(p.promised_date)}
                </p>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}

      {a.needsCheck.length ? (
        <Section title="Needs check">
          <ul className="divide-y rounded-lg border">
            {a.needsCheck.map((n) => (
              <li key={n.cycleId} className="px-3 py-2.5 text-sm">
                <Link href={`/tenants/${n.tenantId}`} className="font-medium underline underline-offset-4">
                  {n.name} · {n.unit}
                </Link>
                <p className="break-words text-muted-foreground">{n.reason}</p>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}

      {a.issues.length ? (
        <Section title="Issues">
          <IssuesList issues={a.issues} />
        </Section>
      ) : null}
    </div>
  );
}

function Section({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2">
      <h2 className="font-medium">{title}</h2>
      {hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
      {children}
    </section>
  );
}
