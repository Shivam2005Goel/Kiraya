"use client";

import { formatDate, formatINR, istToday } from "@kiraya/shared";
import { CopyIcon, ExternalLinkIcon, Link2Icon, SendIcon } from "lucide-react";
import { useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { sendPaymentLink } from "../actions";

export type OpenLink = { short_url: string; amount_paise: number; amount_paid_paise: number; expires_at: string };

/** This month's Razorpay link, and sending it on WhatsApp (specs/11-payments.md). */
export function PaymentLink({ tenantId, link, blocked }: { tenantId: string; link: OpenLink | null; blocked: string | null }) {
  const [pending, startTransition] = useTransition();

  return (
    <div className="space-y-3 rounded-2xl bg-card p-4 shadow-soft ring-1 ring-foreground/[0.06]">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
            <Link2Icon aria-hidden className="size-4" />
          </span>
          <div>
            <p className="text-sm font-semibold">Razorpay payment link</p>
            <p className="text-xs text-muted-foreground">
              {link
                ? `${formatINR(link.amount_paise)}${link.amount_paid_paise ? ` · ${formatINR(link.amount_paid_paise)} paid` : ""} · Open until ${formatDate(istToday(new Date(link.expires_at)))}`
                : "Generate and send a direct UPI/card link via WhatsApp."}
            </p>
          </div>
        </div>
      </div>

      {link ? (
        <div className="flex items-center gap-2 rounded-xl bg-muted/60 px-3 py-2 text-xs ring-1 ring-foreground/[0.05]">
          <a
            href={link.short_url}
            target="_blank"
            rel="noreferrer"
            className="inline-flex min-w-0 flex-1 items-center gap-1.5 truncate font-medium text-foreground hover:text-primary"
          >
            <span className="truncate">{link.short_url}</span>
            <ExternalLinkIcon aria-hidden className="size-3 shrink-0 text-muted-foreground" />
          </a>
          <Button
            size="xs"
            variant="outline"
            className="shrink-0 gap-1 rounded-lg"
            onClick={() =>
              navigator.clipboard.writeText(link.short_url).then(
                () => toast.success("Link copied"),
                () => toast.error("Couldn't copy"),
              )
            }
          >
            <CopyIcon aria-hidden className="size-3" />
            Copy
          </Button>
        </div>
      ) : null}

      <div className="flex flex-col gap-1.5 sm:flex-row sm:items-center">
        <Button
          size="sm"
          variant="outline"
          className="h-9 gap-1.5 rounded-xl px-3.5"
          disabled={pending || Boolean(blocked)}
          onClick={() =>
            startTransition(async () => {
              const result = await sendPaymentLink(tenantId);
              if (result.ok) toast.success("Payment link sent");
              else toast.error(result.error);
            })
          }
        >
          <SendIcon aria-hidden className="size-3.5" />
          {pending ? "Sending…" : "Send payment link"}
        </Button>
        {blocked ? <p className="text-xs text-muted-foreground">{blocked}</p> : null}
      </div>
    </div>
  );
}
