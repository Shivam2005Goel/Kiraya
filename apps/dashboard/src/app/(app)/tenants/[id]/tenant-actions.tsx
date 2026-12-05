"use client";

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
    <div className="grid gap-2">
      <Button
        variant="outline"
        size="lg"
        className="h-11"
        disabled={pending}
        onClick={() =>
          run(() => setContactPaused(id, !paused), paused ? "Reminders and calls resumed" : "Reminders and calls paused")
        }
      >
        {paused ? "Resume reminders and calls" : "Pause reminders and calls"}
      </Button>
      <Button
        variant="outline"
        size="lg"
        className="h-11"
        disabled={pending}
        onClick={() => run(() => setArchived(id, !archived), archived ? "Tenant restored" : "Tenant archived")}
      >
        {archived ? "Unarchive" : "Archive (moved out)"}
      </Button>
      <DeleteTenant id={id} name={name} />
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
      // Redirects to the tenant list on success.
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
      <AlertDialogTrigger render={<Button variant="destructive" size="lg" className="h-11" />}>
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
