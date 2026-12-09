"use client";

import { RENT_STATUS_LABELS, formatINR, matchesSearch, sortByUrgency, type RentStatus } from "@kiraya/shared";
import { cn } from "cn";
import { ChevronRightIcon, PauseCircleIcon, SearchIcon, XIcon } from "lucide-react";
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

const CHIP_DOT: Record<StatusFilter, string> = {
  all: "bg-foreground/40",
  overdue: "bg-red-500",
  needs_check: "bg-violet-500",
  promised: "bg-sky-500",
  partly_paid: "bg-amber-500",
  pending: "bg-slate-400",
  paid: "bg-emerald-500",
};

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
    window.history.replaceState(null, "", params.size ? `?${params}` : window.location.pathname);
  }

  function clear() {
    setQuery("");
    setStatus("all");
    syncUrl({ q: "", status: "all" });
  }

  return (
    <div className="space-y-4">
      {showFilters ? (
        <div className="space-y-3 rounded-2xl bg-card/80 p-3.5 shadow-soft ring-1 ring-foreground/[0.05] backdrop-blur-sm sm:p-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative flex-1">
              <SearchIcon className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                type="search"
                aria-label="Search tenants"
                placeholder="Search name, flat or number"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  syncUrl({ q: e.target.value });
                }}
                className="h-10.5 rounded-xl border-border/70 bg-background/80 pr-9 pl-10 transition-colors focus-visible:bg-background"
              />
              {query ? (
                <button
                  type="button"
                  aria-label="Clear search"
                  onClick={() => {
                    setQuery("");
                    syncUrl({ q: "" });
                  }}
                  className="absolute top-1/2 right-2.5 grid size-6 -translate-y-1/2 place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                  <XIcon className="size-3.5" />
                </button>
              ) : null}
            </div>
            <p className="hidden text-xs font-medium text-muted-foreground tabular-nums sm:block">
              Showing {visible.length} of {tenants.length}
            </p>
          </div>

          <div
            role="group"
            aria-label="Filter by status"
            className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-0.5 [scrollbar-width:none] sm:flex-wrap"
          >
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
                    "inline-flex h-8.5 shrink-0 items-center gap-1.5 rounded-xl border px-3 text-xs font-medium whitespace-nowrap transition-all active:scale-[0.97]",
                    active
                      ? "border-foreground bg-foreground text-background shadow-soft"
                      : "border-border/70 bg-background/80 text-foreground/80 hover:border-foreground/25 hover:bg-background",
                    !active && count === 0 && "text-muted-foreground opacity-55",
                  )}
                >
                  <span
                    aria-hidden
                    className={cn("size-1.5 rounded-full", active ? "bg-background/80" : CHIP_DOT[chip])}
                  />
                  <span>{chip === "all" ? "All" : RENT_STATUS_LABELS[chip]}</span>
                  <span
                    className={cn(
                      "rounded-md px-1 py-0.2 text-[0.6875rem] tabular-nums",
                      active ? "bg-background/15 text-background" : "bg-muted text-muted-foreground",
                    )}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      ) : null}

      {visible.length === 0 ? (
        <div className="space-y-3 rounded-3xl border border-dashed bg-card/70 p-10 text-center text-sm text-muted-foreground">
          <p className="font-medium text-foreground/80">{tenants.length === 0 ? "No tenants here yet." : "No tenants match."}</p>
          {tenants.length > 0 ? (
            <Button variant="outline" size="sm" onClick={clear} className="rounded-xl">
              Clear filters
            </Button>
          ) : null}
        </div>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {visible.map((t) => {
            const pct =
              t.amount_due_paise > 0 ? Math.min(100, Math.round((t.amount_paid_paise / t.amount_due_paise) * 100)) : 0;
            const showPartPaid = t.status && t.status !== "paid" && t.amount_paid_paise > 0;
            return (
              <li key={t.id}>
                <Link
                  href={`/tenants/${t.id}`}
                  className="group flex h-full items-center gap-3.5 rounded-2xl bg-card p-4 shadow-soft ring-1 ring-foreground/[0.06] transition-all motion-safe:hover:-translate-y-0.5 hover:shadow-lift hover:ring-primary/20 active:scale-[0.99]"
                >
                  <span
                    aria-hidden
                    className={cn("grid size-11 shrink-0 place-items-center rounded-2xl text-sm font-semibold", avatarClass(t.status))}
                  >
                    {initials(t.name)}
                  </span>
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center gap-2">
                      <p className="truncate font-semibold tracking-tight text-foreground">{t.name}</p>
                      <span className="shrink-0 rounded-md bg-muted px-1.5 py-0.5 text-[0.6875rem] font-medium text-muted-foreground">
                        {t.unit}
                      </span>
                    </div>
                    <p className="truncate text-sm text-muted-foreground tabular-nums">
                      {formatINR(t.monthly_rent_paise)}/month
                    </p>
                    {showPartPaid ? (
                      <div className="space-y-1 pt-0.5">
                        <p className="text-xs font-medium text-foreground/80 tabular-nums">
                          {formatINR(t.amount_paid_paise)} of {formatINR(t.amount_due_paise)} paid
                        </p>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                          <div className="h-full rounded-full bg-amber-500" style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                    ) : null}
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1.5">
                    {t.status ? <StatusBadge status={t.status} /> : null}
                    {t.paused ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[0.6875rem] font-medium text-muted-foreground">
                        <PauseCircleIcon aria-hidden className="size-3" />
                        Paused
                      </span>
                    ) : null}
                  </div>
                  <ChevronRightIcon
                    aria-hidden
                    className="size-4 shrink-0 text-muted-foreground/50 transition-transform group-hover:translate-x-0.5 group-hover:text-foreground"
                  />
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function initials(name: string) {
  const parts = name.trim().split(/\s+/);
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? (parts.at(-1)?.[0] ?? "") : "")).toUpperCase();
}

function avatarClass(status: RentStatus | null) {
  if (status === "paid") return "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-600/15";
  if (status === "overdue") return "bg-red-50 text-red-700 ring-1 ring-red-600/15";
  if (status === "needs_check") return "bg-violet-50 text-violet-700 ring-1 ring-violet-600/15";
  if (status === "promised") return "bg-sky-50 text-sky-700 ring-1 ring-sky-600/15";
  if (status === "partly_paid") return "bg-amber-50 text-amber-700 ring-1 ring-amber-600/15";
  return "bg-slate-100 text-slate-700 ring-1 ring-slate-600/10";
}
