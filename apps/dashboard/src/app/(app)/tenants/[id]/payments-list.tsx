"use client";

import { formatDate, formatINR, formatMonth, istToday } from "@kiraya/shared";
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
  if (!payments.length) return <p className="text-sm text-muted-foreground">No payments yet.</p>;

  return (
    <ul className="divide-y rounded-lg border">
      {payments.map((p) => (
        <li key={p.id} className="flex items-center justify-between gap-3 px-3 py-2.5 text-sm">
          <div className="min-w-0">
            <p className="font-medium">
              {formatINR(p.amount_paise)}
              {p.period ? <span className="font-normal text-muted-foreground"> · {formatMonth(p.period)}</span> : null}
            </p>
            <p className="truncate text-muted-foreground">
              {formatDate(istToday(new Date(p.paid_at)))} · {p.source === "razorpay" ? `Razorpay${p.razorpay_payment_id ? ` · ${p.razorpay_payment_id}` : ""}` : p.note || "Cash"}
            </p>
          </div>
          {p.source === "manual" ? <DeletePayment tenantId={tenantId} payment={p} /> : null}
        </li>
      ))}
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
      <AlertDialogTrigger render={<Button variant="ghost" size="sm" className="shrink-0 text-destructive" disabled={pending} />}>
        Delete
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
