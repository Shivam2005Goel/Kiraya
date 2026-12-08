"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Drawer, DrawerContent, DrawerDescription, DrawerHeader, DrawerTitle, DrawerTrigger } from "@/components/ui/drawer";
import { sendReminder } from "../actions";

/** Send reminder on WhatsApp, with a preview (specs/10-whatsapp.md). `preview` null means it can't be sent; `reason` says why. */
export function ReminderDrawer({ tenantId, preview, reason, withLink }: { tenantId: string; preview: string | null; reason: string | null; withLink: boolean }) {
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();

  if (!preview) {
    return (
      <div className="space-y-1">
        <Button size="lg" variant="outline" className="h-11 w-full" disabled>
          Send WhatsApp reminder
        </Button>
        <p className="text-center text-xs text-muted-foreground">{reason}</p>
      </div>
    );
  }

  return (
    <Drawer open={open} onOpenChange={setOpen}>
      <DrawerTrigger render={<Button size="lg" variant="outline" className="h-11 w-full" />}>Send WhatsApp reminder</DrawerTrigger>
      <DrawerContent>
        <div className="mx-auto w-full max-w-md overflow-y-auto px-4 pb-6">
          <DrawerHeader className="px-0">
            <DrawerTitle>Send reminder</DrawerTitle>
            <DrawerDescription>The tenant gets this on WhatsApp.</DrawerDescription>
          </DrawerHeader>
          <p className="whitespace-pre-wrap rounded-lg bg-muted px-3 py-2 text-sm">{preview}</p>
          {withLink ? <p className="mt-2 text-xs text-muted-foreground">A payment link for the balance is added at the end.</p> : null}
          <Button
            size="lg"
            className="mt-4 h-11 w-full"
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
            {pending ? "Sending…" : "Send"}
          </Button>
        </div>
      </DrawerContent>
    </Drawer>
  );
}
