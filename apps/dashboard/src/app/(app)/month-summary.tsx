import { formatINR, formatMonth, type MonthSummary as Summary } from "@kiraya/shared";
import { Card, CardContent } from "@/components/ui/card";

/** This month's totals (specs/04-dashboard-home.md). */
export function MonthSummary({ period, summary }: { period: string; summary: Summary }) {
  const percent = summary.expected > 0 ? Math.round((summary.collected / summary.expected) * 100) : 0;
  const plural = (n: number) => `${n} ${n === 1 ? "tenant" : "tenants"}`;

  return (
    <Card>
      <CardContent className="space-y-3">
        <div className="space-y-1">
          <p className="text-sm text-muted-foreground">{formatMonth(period)}</p>
          <p className="text-2xl font-semibold tracking-tight">
            {formatINR(summary.collected)}{" "}
            <span className="text-base font-normal text-muted-foreground">collected of {formatINR(summary.expected)}</span>
          </p>
        </div>
        <div
          role="progressbar"
          aria-label="Rent collected this month"
          aria-valuenow={percent}
          aria-valuemin={0}
          aria-valuemax={100}
          className="h-2 overflow-hidden rounded-full bg-muted"
        >
          <div className="h-full rounded-full bg-emerald-500" style={{ width: `${percent}%` }} />
        </div>
        <dl className="grid grid-cols-2 gap-3 text-sm">
          <div className="rounded-lg bg-red-50 p-2.5 dark:bg-red-950/40">
            <dt className="text-red-800 dark:text-red-300">Overdue</dt>
            <dd className="text-lg font-semibold">{formatINR(summary.overdue)}</dd>
            <dd className="text-muted-foreground">{plural(summary.overdueTenants)}</dd>
          </div>
          <div className="rounded-lg bg-muted p-2.5">
            <dt className="text-muted-foreground">Pending</dt>
            <dd className="text-lg font-semibold">{formatINR(summary.pending)}</dd>
            <dd className="text-muted-foreground">{plural(summary.pendingTenants)}</dd>
          </div>
        </dl>
      </CardContent>
    </Card>
  );
}
