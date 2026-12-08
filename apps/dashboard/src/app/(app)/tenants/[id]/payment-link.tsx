"use client";

import { formatDate, formatINR, istToday } from "@kiraya/shared";
import { useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { sendPaymentLink } from "../actions";

export type OpenLink = { short_url: string; amount_paise: number; amount_paid_paise: number; expires_at: string };

/** This month's Razorpay link, and sending it on WhatsApp (specs/11-payments.md). */
export function PaymentLink({ tenantId, link, blocked }: { tenantId: string; link: OpenLink | null; blocked: string | null }) {
  const [pending, startTransition] = useTransition();

  return (
    <div className="space-y-2">
      {link ? (
        <div className="rounded-lg border px-3 py-2.5 text-sm">
          <p className="font-medium">
            Payment link · {formatINR(link.amount_paise)}
            {link.amount_paid_paise ? <span className="font-normal text-muted-foreground"> · {formatINR(link.amount_paid_paise)} paid</span> : null}
          </p>
          <p className="text-muted-foreground">Open until {formatDate(istToday(new Date(link.expires_at)))}</p>
          <div className="mt-2 flex items-center gap-2">
            <a href={link.short_url} target="_blank" rel="noreferrer" className="min-w-0 truncate underline underline-offset-4">
              {link.short_url}
            </a>
            <Button
              size="sm"
              variant="outline"
              className="ml-auto shrink-0"
              onClick={() => navigator.clipboard.writeText(link.short_url).then(() => toast.success("Link copied"), () => toast.error("Couldn't copy"))}
            >
              Copy
            </Button>
          </div>
        </div>
      ) : null}
      <Button
        size="lg"
        variant="outline"
        className="h-11 w-full"
        disabled={pending || Boolean(blocked)}
        onClick={() =>
          startTransition(async () => {
            const result = await sendPaymentLink(tenantId);
            if (result.ok) toast.success("Payment link sent");
            else toast.error(result.error);
          })
        }
      >
        {pending ? "Sending…" : "Send payment link"}
      </Button>
      {blocked ? <p className="text-center text-xs text-muted-foreground">{blocked}</p> : null}
    </div>
  );
}
