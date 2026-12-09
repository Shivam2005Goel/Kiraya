"use client";

import { formatDate, istToday } from "@kiraya/shared";
import { cn } from "cn";
import { CheckIcon } from "lucide-react";
import Link from "next/link";
import { useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { resolveIssue } from "../actions";

export type IssueRow = {
  id: string;
  kind: "payment_claim" | "dispute" | "maintenance" | "complaint" | "other";
  description: string;
  created_at: string;
  /** Set on the Alerts page, which lists every tenant's issues. */
  tenant_id?: string;
  tenants?: { name: string; unit: string } | null;
};

const KIND_LABELS: Record<IssueRow["kind"], string> = {
  payment_claim: "Says paid",
  dispute: "Dispute",
  maintenance: "Repair",
  complaint: "Complaint",
  other: "Other",
};

const KIND_CLASSES: Record<IssueRow["kind"], string> = {
  payment_claim: "bg-violet-50 text-violet-800 ring-violet-600/20",
  dispute: "bg-red-50 text-red-700 ring-red-600/20",
  maintenance: "bg-amber-50 text-amber-800 ring-amber-600/20",
  complaint: "bg-orange-50 text-orange-800 ring-orange-600/20",
  other: "bg-slate-100 text-slate-700 ring-slate-600/15",
};

export function IssuesList({ tenantId, issues }: { tenantId?: string; issues: IssueRow[] }) {
  return (
    <ul className="space-y-2.5">
      {issues.map((i) => (
        <li
          key={i.id}
          className="flex flex-col gap-3 rounded-2xl bg-card p-4 text-sm shadow-soft ring-1 ring-foreground/[0.06] sm:flex-row sm:items-start sm:justify-between"
        >
          <div className="min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className={cn("inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ring-1", KIND_CLASSES[i.kind])}>
                {KIND_LABELS[i.kind]}
              </span>
              <span className="text-xs text-muted-foreground">{formatDate(istToday(new Date(i.created_at)))}</span>
              {i.tenants && i.tenant_id ? (
                <Link
                  href={`/tenants/${i.tenant_id}`}
                  className="font-medium text-foreground underline decoration-border underline-offset-4 transition-colors hover:text-primary hover:decoration-primary"
                >
                  {i.tenants.name} · {i.tenants.unit}
                </Link>
              ) : null}
            </div>
            <p className="break-words text-foreground/80 leading-relaxed">{i.description}</p>
          </div>
          <ResolveIssue tenantId={tenantId ?? i.tenant_id ?? ""} issue={i} />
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
    <Button
      variant="outline"
      size="sm"
      className="h-9 shrink-0 gap-1.5 rounded-xl px-3.5"
      disabled={pending}
      onClick={resolve}
      aria-label={`Mark ${KIND_LABELS[issue.kind]} as resolved`}
    >
      <CheckIcon aria-hidden className="size-3.5 text-emerald-600" />
      {pending ? "Saving…" : "Mark resolved"}
    </Button>
  );
}
