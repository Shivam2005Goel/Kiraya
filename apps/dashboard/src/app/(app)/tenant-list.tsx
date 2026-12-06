"use client";

import { RENT_STATUS_LABELS, formatINR, matchesSearch, sortByUrgency, type RentStatus } from "@kiraya/shared";
import { cn } from "cn";
import { SearchIcon } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export type TenantRow = {
  id: string;
  name: string;
  unit: string;
  phone: string;
  monthly_rent_paise: number;
  paused: boolean;
  status: RentStatus | null;
  amount_due_paise: number;
  amount_paid_paise: number;
};

export type StatusFilter = RentStatus | "all";

const CHIPS: StatusFilter[] = ["all", "overdue", "needs_check", "promised", "partly_paid", "pending", "paid"];

/**
 * Search, status chips and the tenant cards. Filtering runs in the browser on the loaded list;
 * the URL keeps `?q=` and `?status=` so refresh and Back work (specs/04-dashboard-home.md).
 */
export function TenantList({
  tenants,
  counts,
  initialQuery,
  initialStatus,
  showFilters,
}: {
  tenants: TenantRow[];
  counts: Record<RentStatus, number>;
  initialQuery: string;
  initialStatus: StatusFilter;
  showFilters: boolean;
}) {
  const [query, setQuery] = useState(initialQuery);
  const [status, setStatus] = useState<StatusFilter>(initialStatus);

  const visible = useMemo(
    () => sortByUrgency(tenants.filter((t) => (status === "all" || t.status === status) && matchesSearch(t, query))),
    [tenants, status, query],
  );

  function syncUrl(next: { q?: string; status?: StatusFilter }) {
    const params = new URLSearchParams(window.location.search);
    const q = next.q ?? query;
    const s = next.status ?? status;
    if (q.trim()) params.set("q", q);
    else params.delete("q");
    if (s !== "all") params.set("status", s);
    else params.delete("status");
    // Next.js integrates history.replaceState with its router: no server round-trip.
    window.history.replaceState(null, "", params.size ? `?${params}` : window.location.pathname);
  }

  function clear() {
    setQuery("");
    setStatus("all");
    syncUrl({ q: "", status: "all" });
  }

  return (
    <div className="space-y-3">
      {showFilters ? (
        <>
          <div className="relative">
            <SearchIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              type="search"
              aria-label="Search tenants"
              placeholder="Search name, flat or number"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                syncUrl({ q: e.target.value });
              }}
              className="h-11 pl-9"
            />
          </div>

          <div role="group" aria-label="Filter by status" className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
            {CHIPS.map((chip) => {
              const count = chip === "all" ? tenants.length : counts[chip];
              const active = status === chip;
              return (
                <button
                  key={chip}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    setStatus(chip);
                    syncUrl({ status: chip });
                  }}
                  className={cn(
                    "flex h-9 shrink-0 items-center gap-1.5 rounded-full border px-3 text-sm whitespace-nowrap transition-colors",
                    active ? "border-primary bg-primary text-primary-foreground" : "bg-background",
                    !active && count === 0 && "text-muted-foreground opacity-60",
                  )}
                >
                  {chip === "all" ? "All" : RENT_STATUS_LABELS[chip]}
                  <span className={cn("text-xs tabular-nums", active ? "opacity-80" : "text-muted-foreground")}>{count}</span>
                </button>
              );
            })}
          </div>
        </>
      ) : null}

      {visible.length === 0 ? (
        <div className="space-y-3 rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
          <p>{tenants.length === 0 ? "No tenants here yet." : "No tenants match."}</p>
          {tenants.length > 0 ? (
            <Button variant="outline" size="sm" onClick={clear}>
              Clear filters
            </Button>
          ) : null}
        </div>
      ) : (
        <ul className="space-y-2">
          {visible.map((t) => (
            <li key={t.id}>
              <Link href={`/tenants/${t.id}`} className="flex items-start justify-between gap-3 rounded-lg border p-3 active:bg-muted">
                <div className="min-w-0">
                  <p className="truncate font-medium">{t.name}</p>
                  <p className="text-sm text-muted-foreground">
                    {t.unit} · {formatINR(t.monthly_rent_paise)}/month
                  </p>
                  {t.status && t.status !== "paid" && t.amount_paid_paise > 0 ? (
                    <p className="text-sm">
                      {formatINR(t.amount_paid_paise)} of {formatINR(t.amount_due_paise)} paid
                    </p>
                  ) : null}
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1">
                  {t.status ? <StatusBadge status={t.status} /> : null}
                  {t.paused ? <span className="text-xs text-muted-foreground">Paused</span> : null}
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
