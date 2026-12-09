import { RENT_STATUSES, istToday, monthStart, summarizeMonth, type RentStatus } from "@kiraya/shared";
import { cn } from "cn";
import { ArchiveIcon, PlusIcon, UsersIcon } from "lucide-react";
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
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
            {showArchived ? "Archived tenants" : "Rent overview"}
          </h1>
          <p className="mt-0.5 text-sm text-muted-foreground">
            {showArchived
              ? "Moved-out tenants kept for your historical payment and call records."
              : "Track this month's collections, follow-ups, and tenant statuses."}
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          <div
            role="navigation"
            aria-label="Tenant directory view"
            className="inline-flex items-center gap-1 rounded-2xl bg-muted/80 p-1 ring-1 ring-foreground/[0.05]"
          >
            <Link
              href="/"
              className={cn(
                "inline-flex h-8.5 items-center gap-1.5 rounded-xl px-3 text-xs font-medium transition-all",
                !showArchived
                  ? "bg-card text-foreground shadow-soft ring-1 ring-foreground/[0.06]"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              <UsersIcon aria-hidden className="size-3.5" />
              Active
            </Link>
            <Link
              href="/?archived=1"
              className={cn(
                "inline-flex h-8.5 items-center gap-1.5 rounded-xl px-3 text-xs font-medium transition-all",
                showArchived
                  ? "bg-card text-foreground shadow-soft ring-1 ring-foreground/[0.06]"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              <ArchiveIcon aria-hidden className="size-3.5" />
              Archived
            </Link>
          </div>
          {!showArchived ? (
            <Link
              href="/tenants/new"
              className={buttonVariants({
                size: "sm",
                className: "hidden h-10 gap-1.5 rounded-xl px-4 sm:inline-flex lg:hidden",
              })}
            >
              <PlusIcon aria-hidden className="size-4" />
              Add tenant
            </Link>
          ) : null}
        </div>
      </div>

      {error ? (
        <div className="rounded-2xl border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive">
          Couldn&apos;t load tenants. Refresh to try again.
        </div>
      ) : (
        <>
          {!showArchived ? <MonthSummary period={thisMonth} summary={summary} /> : null}
          <TenantList
            tenants={tenants}
            counts={summary.counts}
            initialQuery={q ?? ""}
            initialStatus={initialStatus}
            showFilters={!showArchived && tenants.length > 0}
          />
        </>
      )}
    </div>
  );
}
