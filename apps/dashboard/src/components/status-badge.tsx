import { RENT_STATUS_LABELS, type RentStatus } from "@kiraya/shared";
import { cn } from "cn";
import { Badge } from "@/components/ui/badge";

const STATUS_CLASSES: Record<RentStatus, string> = {
  paid: "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-600/20 dark:bg-emerald-950 dark:text-emerald-300",
  partly_paid: "bg-amber-50 text-amber-800 ring-1 ring-amber-600/20 dark:bg-amber-950 dark:text-amber-300",
  promised: "bg-sky-50 text-sky-800 ring-1 ring-sky-600/20 dark:bg-sky-950 dark:text-sky-300",
  pending: "bg-slate-100 text-slate-700 ring-1 ring-slate-600/15",
  overdue: "bg-red-50 text-red-700 ring-1 ring-red-600/20 dark:bg-red-950 dark:text-red-300",
  needs_check: "bg-violet-50 text-violet-800 ring-1 ring-violet-600/20 dark:bg-violet-950 dark:text-violet-300",
};

export function StatusBadge({ status, className }: { status: RentStatus; className?: string }) {
  return <Badge className={cn(STATUS_CLASSES[status], className)}>{RENT_STATUS_LABELS[status]}</Badge>;
}
