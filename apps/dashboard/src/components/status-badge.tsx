import { RENT_STATUS_LABELS, type RentStatus } from "@kiraya/shared";
import { cn } from "cn";
import { Badge } from "@/components/ui/badge";

const STATUS_CLASSES: Record<RentStatus, string> = {
  paid: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300",
  partly_paid: "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-300",
  promised: "bg-sky-100 text-sky-900 dark:bg-sky-950 dark:text-sky-300",
  pending: "bg-secondary text-secondary-foreground",
  overdue: "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300",
  needs_check: "bg-violet-100 text-violet-900 dark:bg-violet-950 dark:text-violet-300",
};

export function StatusBadge({ status, className }: { status: RentStatus; className?: string }) {
  return <Badge className={cn(STATUS_CLASSES[status], className)}>{RENT_STATUS_LABELS[status]}</Badge>;
}
