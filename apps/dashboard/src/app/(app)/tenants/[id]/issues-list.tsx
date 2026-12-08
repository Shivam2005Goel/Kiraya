"use client";

import { formatDate, istToday } from "@kiraya/shared";
import { useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { resolveIssue } from "../actions";

export type IssueRow = {
  id: string;
  kind: "payment_claim" | "dispute" | "maintenance" | "complaint" | "other";
  description: string;
  created_at: string;
};

const KIND_LABELS: Record<IssueRow["kind"], string> = {
  payment_claim: "Says paid",
  dispute: "Dispute",
  maintenance: "Repair",
  complaint: "Complaint",
  other: "Other",
};

export function IssuesList({ tenantId, issues }: { tenantId: string; issues: IssueRow[] }) {
  return (
    <ul className="divide-y rounded-lg border">
      {issues.map((i) => (
        <li key={i.id} className="flex items-start justify-between gap-3 px-3 py-2.5 text-sm">
          <div className="min-w-0">
            <p className="font-medium">
              {KIND_LABELS[i.kind]}
              <span className="font-normal text-muted-foreground"> · {formatDate(istToday(new Date(i.created_at)))}</span>
            </p>
            <p className="break-words text-muted-foreground">{i.description}</p>
          </div>
          <ResolveIssue tenantId={tenantId} issue={i} />
        </li>
      ))}
    </ul>
  );
}

function ResolveIssue({ tenantId, issue }: { tenantId: string; issue: IssueRow }) {
  const [pending, startTransition] = useTransition();

  function resolve() {
    startTransition(async () => {
      const result = await resolveIssue(tenantId, issue.id);
      if (result.ok) toast.success("Marked resolved");
      else toast.error(result.error);
    });
  }

  return (
    <Button variant="outline" size="sm" className="h-9 shrink-0" disabled={pending} onClick={resolve} aria-label={`Mark ${KIND_LABELS[issue.kind]} as resolved`}>
      {pending ? "Saving…" : "Mark resolved"}
    </Button>
  );
}
