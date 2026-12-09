import { formatINR, formatMonth, type MonthSummary as Summary } from "@kiraya/shared";

/** This month's totals (specs/04-dashboard-home.md). */
export function MonthSummary({ period, summary }: { period: string; summary: Summary }) {
  const percent = summary.expected > 0 ? Math.round((summary.collected / summary.expected) * 100) : 0;
  const plural = (n: number) => `${n} ${n === 1 ? "tenant" : "tenants"}`;

  return (
    <section className="relative overflow-hidden rounded-3xl bg-linear-to-br from-slate-950 via-slate-900 to-blue-950 p-5 text-white shadow-lift sm:p-6">
      <div aria-hidden className="pointer-events-none absolute -top-24 -right-12 size-64 rounded-full bg-blue-500/25 blur-3xl" />
      <div aria-hidden className="pointer-events-none absolute -bottom-28 left-1/4 size-56 rounded-full bg-violet-500/20 blur-3xl" />
      <div className="relative grid gap-5 lg:grid-cols-[1.25fr_1fr] lg:items-center lg:gap-8">
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <span aria-hidden className="size-2 rounded-full bg-emerald-400 shadow-[0_0_8px_rgb(52_211_153/0.8)]" />
              <p className="text-sm font-medium text-white/80">{formatMonth(period)}</p>
            </div>
            <p className="rounded-full bg-white/10 px-3 py-1 text-xs font-semibold tabular-nums ring-1 ring-white/15">
              {percent}% collected
            </p>
          </div>

          <div>
            <p className="text-3xl font-semibold tracking-tight tabular-nums sm:text-4xl">
              {formatINR(summary.collected)}
              <span className="mt-1 block text-sm font-normal tracking-normal text-white/70">
                collected of {formatINR(summary.expected)}
              </span>
            </p>
          </div>

          <div
            role="progressbar"
            aria-label="Rent collected this month"
            aria-valuenow={percent}
            aria-valuemin={0}
            aria-valuemax={100}
            className="h-2.5 overflow-hidden rounded-full bg-white/15 ring-1 ring-white/10"
          >
            <div
              className="h-full rounded-full bg-linear-to-r from-emerald-400 via-teal-300 to-sky-300 transition-[width] duration-700"
              style={{ width: `${percent}%` }}
            />
          </div>
        </div>

        <dl className="grid grid-cols-2 gap-3 text-sm">
          <div className="rounded-2xl bg-white/[0.07] p-4 ring-1 ring-white/12 backdrop-blur-sm">
            <dt className="flex items-center gap-2 text-xs font-medium tracking-wide text-white/75 uppercase">
              <span aria-hidden className="size-2 rounded-full bg-red-400" />
              Overdue
            </dt>
            <dd className="mt-2 text-xl font-semibold tracking-tight tabular-nums sm:text-2xl">{formatINR(summary.overdue)}</dd>
            <dd className="mt-0.5 text-xs text-white/65">{plural(summary.overdueTenants)}</dd>
          </div>
          <div className="rounded-2xl bg-white/[0.07] p-4 ring-1 ring-white/12 backdrop-blur-sm">
            <dt className="flex items-center gap-2 text-xs font-medium tracking-wide text-white/75 uppercase">
              <span aria-hidden className="size-2 rounded-full bg-amber-300" />
              Pending
            </dt>
            <dd className="mt-2 text-xl font-semibold tracking-tight tabular-nums sm:text-2xl">{formatINR(summary.pending)}</dd>
            <dd className="mt-0.5 text-xs text-white/65">{plural(summary.pendingTenants)}</dd>
          </div>
        </dl>
      </div>
    </section>
  );
}
