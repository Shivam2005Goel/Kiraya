"use client";

import { ArchiveIcon, BellOffIcon, BellRingIcon, Trash2Icon } from "lucide-react";
import { useState, useTransition } from "react";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { deleteTenant, setArchived, setContactPaused, type ActionResult } from "../actions";

export function TenantActions({
  id,
  name,
  paused,
  archived,
}: {
  id: string;
  name: string;
  paused: boolean;
  archived: boolean;
}) {
  const [pending, startTransition] = useTransition();

  function run(action: () => Promise<ActionResult>, success: string) {
    startTransition(async () => {
      const result = await action();
      if (result.ok) toast.success(success);
      else toast.error(result.error);
    });
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col justify-between gap-4 rounded-2xl bg-card p-5 shadow-soft ring-1 ring-foreground/[0.06]">
          <div className="space-y-1">
            <h3 className="flex items-center gap-2 font-semibold">
              {paused ? <BellRingIcon aria-hidden className="size-4 text-primary" /> : <BellOffIcon aria-hidden className="size-4 text-muted-foreground" />}
              Automated reminders &amp; calls
            </h3>
            <p className="text-sm text-muted-foreground">
              {paused
                ? "Reminders and AI voice calls are currently paused for this tenant."
                : "Pause WhatsApp reminders and scheduled AI voice calls without archiving the tenant."}
            </p>
          </div>
          <Button
            variant="outline"
            size="lg"
            className="h-10.5 w-full rounded-xl"
            disabled={pending}
            onClick={() =>
              run(() => setContactPaused(id, !paused), paused ? "Reminders and calls resumed" : "Reminders and calls paused")
            }
          >
            {paused ? "Resume reminders and calls" : "Pause reminders and calls"}
          </Button>
        </div>

        <div className="flex flex-col justify-between gap-4 rounded-2xl bg-card p-5 shadow-soft ring-1 ring-foreground/[0.06]">
          <div className="space-y-1">
            <h3 className="flex items-center gap-2 font-semibold">
              <ArchiveIcon aria-hidden className="size-4 text-muted-foreground" />
              Tenant lifecycle
            </h3>
            <p className="text-sm text-muted-foreground">
              {archived
                ? "Restore this tenant to your active rent roll and generate this month's cycle."
                : "Archive when the tenant moves out. All rent, call, and payment records stay intact."}
            </p>
          </div>
          <Button
            variant="outline"
            size="lg"
            className="h-10.5 w-full rounded-xl"
            disabled={pending}
            onClick={() => run(() => setArchived(id, !archived), archived ? "Tenant restored" : "Tenant archived")}
          >
            {archived ? "Unarchive tenant" : "Archive (moved out)"}
          </Button>
        </div>
      </div>

      <div className="flex flex-col justify-between gap-4 rounded-2xl border border-destructive/25 bg-destructive/[0.03] p-5 sm:flex-row sm:items-center">
        <div className="space-y-1">
          <h3 className="flex items-center gap-2 font-semibold text-destructive">
            <Trash2Icon aria-hidden className="size-4" />
            Danger zone
          </h3>
          <p className="text-sm text-muted-foreground">
            Permanently delete {name} and all their rent cycles, payments, calls, and WhatsApp history.
          </p>
        </div>
        <DeleteTenant id={id} name={name} />
      </div>
    </div>
  );
}

function DeleteTenant({ id, name }: { id: string; name: string }) {
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [pending, startTransition] = useTransition();
  const matches = typed.trim().toLowerCase() === name.trim().toLowerCase();

  function confirm() {
    startTransition(async () => {
      const result = await deleteTenant(id, typed);
      if (!result.ok) toast.error(result.error);
    });
  }

  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setTyped("");
      }}
    >
      <AlertDialogTrigger render={<Button variant="destructive" size="lg" className="h-10.5 shrink-0 rounded-xl px-5" />}>
        Delete permanently
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete {name} permanently?</AlertDialogTitle>
          <AlertDialogDescription>
            This removes the tenant and all their rent, payment, call and message records. It can&apos;t be undone. To
            keep the history, archive instead.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <div className="space-y-1.5">
          <Label htmlFor="confirm-name">Type the tenant&apos;s name to confirm</Label>
          <Input
            id="confirm-name"
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            autoComplete="off"
            placeholder={name}
            className="h-11"
          />
        </div>
        <AlertDialogFooter>
          <AlertDialogCancel size="lg" className="h-11">
            Cancel
          </AlertDialogCancel>
          <Button variant="destructive" size="lg" className="h-11" disabled={!matches || pending} onClick={confirm}>
            {pending ? "Deleting…" : "Delete"}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
