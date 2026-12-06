import { RENT_STATUSES, istToday, monthStart, summarizeMonth, type RentStatus } from "@kiraya/shared";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { requireLandlord } from "@/lib/auth.ts";
import { MonthSummary } from "./month-summary";
import { TenantList, type StatusFilter, type TenantRow } from "./tenant-list";

// specs/04-dashboard-home.md
export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ archived?: string; q?: string; status?: string }>;
}) {
  const { archived, q, status } = await searchParams;
  const showArchived = archived === "1";
  const { supabase } = await requireLandlord();
  const thisMonth = monthStart(istToday());

  let query = supabase
    .from("tenants")
    .select("id, name, unit, phone, monthly_rent_paise, opted_out_at, rent_cycles(period, status, amount_due_paise, amount_paid_paise)")
    .eq("rent_cycles.period", thisMonth)
    .order("unit");
  query = showArchived ? query.not("archived_at", "is", null) : query.is("archived_at", null);
  const { data, error } = await query;

  const tenants: TenantRow[] = (data ?? []).map((t) => {
    const cycle = t.rent_cycles[0];
    return {
      id: t.id,
      name: t.name,
      unit: t.unit,
      phone: t.phone,
      monthly_rent_paise: t.monthly_rent_paise,
      paused: Boolean(t.opted_out_at),
      status: cycle?.status ?? null,
      amount_due_paise: cycle?.amount_due_paise ?? 0,
      amount_paid_paise: cycle?.amount_paid_paise ?? 0,
    };
  });
  const summary = summarizeMonth(data?.flatMap((t) => t.rent_cycles) ?? []);
  const initialStatus: StatusFilter = RENT_STATUSES.includes(status as RentStatus) ? (status as RentStatus) : "all";

  return (
    <div className="space-y-4">
      {error ? (
        <p className="text-sm text-destructive">Couldn&apos;t load tenants. Refresh to try again.</p>
      ) : showArchived ? (
        <h1 className="text-xl font-semibold">Archived tenants</h1>
      ) : (
        <>
          <h1 className="sr-only">Rent this month</h1>
          <MonthSummary period={thisMonth} summary={summary} />
        </>
      )}

      {!error ? (
        <TenantList
          tenants={tenants}
          counts={summary.counts}
          initialQuery={q ?? ""}
          initialStatus={initialStatus}
          showFilters={!showArchived && tenants.length > 0}
        />
      ) : null}

      <p className="text-center text-sm">
        <Link href={showArchived ? "/" : "/?archived=1"} className="text-muted-foreground underline underline-offset-4">
          {showArchived ? "Back to current tenants" : "Show archived tenants"}
        </Link>
      </p>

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
