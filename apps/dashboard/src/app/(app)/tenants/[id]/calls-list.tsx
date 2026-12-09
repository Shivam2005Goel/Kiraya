import type { Enums } from "@kiraya/shared";
import { cn } from "cn";
import { ChevronRightIcon, PhoneCallIcon, PhoneMissedIcon } from "lucide-react";
import Link from "next/link";
import { CALL_STATUS_LABELS, callDuration, callLanguage, callOutcomes, callWhen, type CallOutcomeRows } from "./call-format";

export type CallRow = CallOutcomeRows & {
  id: string;
  status: Enums<"interaction_status">;
  created_at: string;
  started_at: string | null;
  ended_at: string | null;
  language: Enums<"tenant_language"> | null;
  summary: string | null;
};

export function CallsList({ tenantId, calls }: { tenantId: string; calls: CallRow[] }) {
  if (!calls.length) {
    return (
      <div className="rounded-2xl border border-dashed bg-card/60 px-6 py-10 text-center text-sm text-muted-foreground">
        No calls yet.
      </div>
    );
  }

  return (
    <ul className="space-y-2.5">
      {calls.map((c) => {
        const outcomes = callOutcomes(c);
        const duration = callDuration(c);
        const lang = callLanguage(c.language);
        const ok = c.status === "completed";
        const Icon = ok ? PhoneCallIcon : PhoneMissedIcon;
        return (
          <li key={c.id}>
            <Link
              href={`/tenants/${tenantId}/calls/${c.id}`}
              className="group flex items-start gap-3.5 rounded-2xl bg-card p-4 text-sm shadow-soft ring-1 ring-foreground/[0.06] transition-all hover:shadow-lift hover:ring-primary/20"
            >
              <span
                aria-hidden
                className={cn(
                  "grid size-10 shrink-0 place-items-center rounded-xl ring-1",
                  ok
                    ? "bg-emerald-50 text-emerald-700 ring-emerald-600/15"
                    : "bg-slate-100 text-slate-600 ring-slate-600/10",
                )}
              >
                <Icon className="size-4" />
              </span>
              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-foreground">{callWhen(c)}</span>
                  <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                    <span className="rounded-md bg-muted px-2 py-0.5 font-medium text-foreground/80">
                      {CALL_STATUS_LABELS[c.status]}
                    </span>
                    {duration ? <span className="tabular-nums">{duration}</span> : null}
                    {lang ? <span>· {lang}</span> : null}
                  </div>
                </div>
                {c.summary ? <p className="line-clamp-2 leading-relaxed text-muted-foreground">{c.summary}</p> : null}
                {outcomes.length ? <OutcomeChips outcomes={outcomes} /> : null}
              </div>
              <ChevronRightIcon
                aria-hidden
                className="mt-1 size-4 shrink-0 text-muted-foreground/50 transition-transform group-hover:translate-x-0.5 group-hover:text-foreground"
              />
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

export function OutcomeChips({ outcomes }: { outcomes: string[] }) {
  return (
    <ul className="flex flex-wrap gap-1.5 pt-0.5" aria-label="Outcome">
      {outcomes.map((o, i) => (
        <li key={i} className="rounded-full bg-primary/8 px-2.5 py-0.5 text-xs font-medium text-primary ring-1 ring-primary/15">
          {o}
        </li>
      ))}
    </ul>
  );
}
