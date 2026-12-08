import type { Enums } from "@kiraya/shared";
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
  if (!calls.length) return <p className="text-sm text-muted-foreground">No calls yet.</p>;

  return (
    <ul className="divide-y rounded-lg border">
      {calls.map((c) => {
        const outcomes = callOutcomes(c);
        const meta = [CALL_STATUS_LABELS[c.status], callDuration(c), callLanguage(c.language)].filter(Boolean).join(" · ");
        return (
          <li key={c.id}>
            <Link href={`/tenants/${tenantId}/calls/${c.id}`} className="block space-y-1 px-3 py-2.5 text-sm hover:bg-muted/50">
              <p className="flex justify-between gap-2">
                <span className="font-medium">{callWhen(c)}</span>
                <span className="text-muted-foreground">{meta}</span>
              </p>
              {c.summary ? <p className="line-clamp-2 text-muted-foreground">{c.summary}</p> : null}
              {outcomes.length ? <OutcomeChips outcomes={outcomes} /> : null}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

export function OutcomeChips({ outcomes }: { outcomes: string[] }) {
  return (
    <ul className="flex flex-wrap gap-1.5" aria-label="Outcome">
      {outcomes.map((o, i) => (
        <li key={i} className="rounded-full bg-muted px-2 py-0.5 text-xs">
          {o}
        </li>
      ))}
    </ul>
  );
}
