"use client";

import { formatDate, formatINR, formatMonth, istToday } from "@kiraya/shared";
import { cn } from "cn";
import { BanknoteIcon, CreditCardIcon, Trash2Icon } from "lucide-react";
import { useTransition } from "react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { deletePayment } from "../actions";

export type PaymentRow = {
  id: string;
  amount_paise: number;
  source: "razorpay" | "manual";
  note: string | null;
  razorpay_payment_id?: string | null;
  paid_at: string;
  period: string | null;
};

export function PaymentsList({ tenantId, payments }: { tenantId: string; payments: PaymentRow[] }) {
  if (!payments.length) {
    return (
      <div className="rounded-2xl border border-dashed bg-card/60 px-6 py-10 text-center text-sm text-muted-foreground">
        No payments recorded yet.
      </div>
    );
  }

  return (
    <ul className="space-y-2.5">
      {payments.map((p) => {
        const online = p.source === "razorpay";
        const Icon = online ? CreditCardIcon : BanknoteIcon;
        return (
          <li
            key={p.id}
            className="flex items-center justify-between gap-3 rounded-2xl bg-card p-3.5 text-sm shadow-soft ring-1 ring-foreground/[0.06]"
          >
            <div className="flex min-w-0 items-center gap-3">
              <span
                aria-hidden
                className={cn(
                  "grid size-10 shrink-0 place-items-center rounded-xl ring-1",
                  online
                    ? "bg-blue-50 text-blue-700 ring-blue-600/15"
                    : "bg-emerald-50 text-emerald-700 ring-emerald-600/15",
                )}
              >
                <Icon className="size-4" />
              </span>
              <div className="min-w-0">
                <p className="font-semibold tabular-nums">
                  {formatINR(p.amount_paise)}
                  {p.period ? <span className="font-normal text-muted-foreground"> · {formatMonth(p.period)}</span> : null}
                </p>
                <p className="truncate text-xs text-muted-foreground">
                  {formatDate(istToday(new Date(p.paid_at)))} ·{" "}
                  {online ? `Razorpay${p.razorpay_payment_id ? ` · ${p.razorpay_payment_id}` : ""}` : p.note || "Cash"}
                </p>
              </div>
            </div>
            {p.source === "manual" ? <DeletePayment tenantId={tenantId} payment={p} /> : null}
          </li>
        );
      })}
    </ul>
  );
}

function DeletePayment({ tenantId, payment }: { tenantId: string; payment: PaymentRow }) {
  const [pending, startTransition] = useTransition();

  function confirm() {
    startTransition(async () => {
      const result = await deletePayment(tenantId, payment.id);
      if (result.ok) toast.success("Payment deleted");
      else toast.error(result.error);
    });
  }

  return (
    <AlertDialog>
      <AlertDialogTrigger
        render={
          <Button
            variant="ghost"
            size="sm"
            className="shrink-0 gap-1 rounded-xl text-destructive hover:bg-destructive/10 hover:text-destructive"
            disabled={pending}
          />
        }
      >
        <Trash2Icon aria-hidden className="size-3.5" />
        <span className="max-sm:sr-only">Delete</span>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete this {formatINR(payment.amount_paise)} payment?</AlertDialogTitle>
          <AlertDialogDescription>
            Use this if it was recorded by mistake. The month&apos;s status will update.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel size="lg" className="h-11">
            Keep it
          </AlertDialogCancel>
          <AlertDialogCancel size="lg" variant="destructive" className="h-11" onClick={confirm}>
            Delete
          </AlertDialogCancel>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
