"use client";

import { cn } from "cn";
import { MessageCircleIcon } from "lucide-react";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Drawer, DrawerContent, DrawerDescription, DrawerHeader, DrawerTitle, DrawerTrigger } from "@/components/ui/drawer";
import { sendReminder } from "../actions";

/** Send reminder by SMS, with a preview (specs/16-sms.md). `preview` null means it can't be sent; `reason` says why. */
export function ReminderDrawer({
  tenantId,
  preview,
  reason,
  withLink,
  className,
  showReason = true,
}: {
  tenantId: string;
  preview: string | null;
  reason: string | null;
  withLink: boolean;
  className?: string;
  showReason?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();

  if (!preview) {
    return (
      <div className={cn("space-y-1", className)}>
        <Button size="lg" variant="outline" className="h-10 w-full gap-1.5 rounded-xl px-4" disabled title={reason ?? undefined}>
          <MessageCircleIcon aria-hidden className="size-4" />
          Send reminder
        </Button>
        {showReason && reason ? <p className="text-center text-xs text-muted-foreground">{reason}</p> : null}
      </div>
    );
  }

  return (
    <Drawer open={open} onOpenChange={setOpen}>
      <DrawerTrigger render={<Button size="lg" variant="outline" className={cn("h-10 gap-1.5 rounded-xl px-4", className)} />}>
        <MessageCircleIcon aria-hidden className="size-4" />
        Send reminder
      </DrawerTrigger>
      <DrawerContent>
        <div className="mx-auto w-full max-w-md overflow-y-auto px-4 pb-6">
          <DrawerHeader className="px-0">
            <DrawerTitle>Send reminder</DrawerTitle>
            <DrawerDescription>The tenant gets this as an SMS. They can&apos;t reply to it.</DrawerDescription>
          </DrawerHeader>
          <p className="whitespace-pre-wrap rounded-2xl bg-muted p-3.5 text-sm leading-relaxed">{preview}</p>
          {withLink ? <p className="mt-2.5 text-xs text-muted-foreground">A payment link for the balance is added at the end.</p> : null}
          <Button
            size="lg"
            className="mt-4 h-11 w-full rounded-xl"
            disabled={pending}
            onClick={() =>
              startTransition(async () => {
                const result = await sendReminder(tenantId);
                if (result.ok) {
                  toast.success("Reminder sent");
                  setOpen(false);
                } else toast.error(result.error);
              })
            }
          >
            {pending ? "Sending…" : "Send SMS"}
          </Button>
        </div>
      </DrawerContent>
    </Drawer>
  );
}
