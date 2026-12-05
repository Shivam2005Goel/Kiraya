import { formatINR, istToday, monthStart } from "@kiraya/shared";
import Link from "next/link";
import { StatusBadge } from "@/components/status-badge";
import { buttonVariants } from "@/components/ui/button";
import { requireLandlord } from "@/lib/auth.ts";

// Totals, filter and search come in phase 4 (specs/04-dashboard-home.md).
export default async function TenantsPage({ searchParams }: { searchParams: Promise<{ archived?: string }> }) {
  const { archived } = await searchParams;
  const showArchived = archived === "1";
  const { supabase } = await requireLandlord();
  const thisMonth = monthStart(istToday());

  let query = supabase
    .from("tenants")
    .select("id, name, unit, monthly_rent_paise, opted_out_at, rent_cycles(period, status, amount_due_paise, amount_paid_paise)")
    .eq("rent_cycles.period", thisMonth)
    .order("unit");
  query = showArchived ? query.not("archived_at", "is", null) : query.is("archived_at", null);
  const { data: tenants, error } = await query;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-xl font-semibold">{showArchived ? "Archived tenants" : "Tenants"}</h1>
        <Link href={showArchived ? "/" : "/?archived=1"} className="text-sm text-muted-foreground underline underline-offset-4">
          {showArchived ? "Show current" : "Show archived"}
        </Link>
      </div>

      {error ? (
        <p className="text-sm text-destructive">Couldn&apos;t load tenants. Refresh to try again.</p>
      ) : !tenants?.length ? (
        <div className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
          {showArchived ? "No archived tenants." : "No tenants yet. Add your first one below."}
        </div>
      ) : (
        <ul className="space-y-2">
          {tenants.map((t) => {
            const cycle = t.rent_cycles[0];
            return (
              <li key={t.id}>
                <Link
                  href={`/tenants/${t.id}`}
                  className="flex items-start justify-between gap-3 rounded-lg border p-3 active:bg-muted"
                >
                  <div className="min-w-0">
                    <p className="truncate font-medium">{t.name}</p>
                    <p className="text-sm text-muted-foreground">
                      {t.unit} · {formatINR(t.monthly_rent_paise)}/month
                    </p>
                    {cycle && cycle.status !== "paid" && cycle.amount_paid_paise > 0 ? (
                      <p className="text-sm">
                        {formatINR(cycle.amount_paid_paise)} of {formatINR(cycle.amount_due_paise)} paid
                      </p>
                    ) : null}
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1">
                    {cycle ? <StatusBadge status={cycle.status} /> : null}
                    {t.opted_out_at ? <span className="text-xs text-muted-foreground">Paused</span> : null}
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}

      {!showArchived ? (
        <div className="fixed inset-x-0 bottom-0 z-10 border-t bg-background/95 backdrop-blur">
          <div className="mx-auto max-w-md px-4 py-3">
            <Link href="/tenants/new" className={buttonVariants({ size: "lg", className: "h-11 w-full" })}>
              Add tenant
            </Link>
          </div>
        </div>
      ) : null}
    </div>
  );
}
