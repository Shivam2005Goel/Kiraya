"use client";

import { formatINR, formatMonth } from "@kiraya/shared";
import { useActionState, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Field, FormMessage, NativeSelect, SubmitButton, controlClass, describedBy } from "@/components/form";
import { Button } from "@/components/ui/button";
import { Drawer, DrawerContent, DrawerDescription, DrawerHeader, DrawerTitle, DrawerTrigger } from "@/components/ui/drawer";
import { Input } from "@/components/ui/input";
import { recordPayment, type PaymentFormState } from "../actions";

export type OpenCycle = { id: string; period: string; balance: number };

const NOTE_HINT = "For example “Cash” or “UPI to my account”.";

/** "Record cash/UPI payment" (specs/04-dashboard-home.md). `cycles`: months with a balance, oldest first. */
export function PaymentDrawer({ tenantId, cycles, today }: { tenantId: string; cycles: OpenCycle[]; today: string }) {
  const [open, setOpen] = useState(false);
  // Remount the form each time the drawer opens, so it starts fresh.
  const [formKey, setFormKey] = useState(0);

  return (
    <Drawer
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) setFormKey((k) => k + 1);
      }}
    >
      <DrawerTrigger render={<Button size="lg" variant="secondary" className="h-11 w-full" />}>
        Record cash/UPI payment
      </DrawerTrigger>
      <DrawerContent>
        <div className="mx-auto w-full max-w-md overflow-y-auto px-4 pb-6">
          <DrawerHeader className="px-0">
            <DrawerTitle>Record a payment</DrawerTitle>
            <DrawerDescription>Money the tenant paid you directly, in cash or by UPI.</DrawerDescription>
          </DrawerHeader>
          <PaymentForm key={formKey} tenantId={tenantId} cycles={cycles} today={today} onDone={() => setOpen(false)} />
        </div>
      </DrawerContent>
    </Drawer>
  );
}

function PaymentForm({
  tenantId,
  cycles,
  today,
  onDone,
}: {
  tenantId: string;
  cycles: OpenCycle[];
  today: string;
  onDone: () => void;
}) {
  const [state, action] = useActionState<PaymentFormState, FormData>(recordPayment.bind(null, tenantId), {});
  const [cycleId, setCycleId] = useState(state.values?.cycle_id ?? cycles[0]?.id ?? "");
  const selected = cycles.find((c) => c.id === cycleId);
  const e = state.errors ?? {};

  // Act once per successful submission (state is a new object each time the action returns).
  const handled = useRef<PaymentFormState | null>(null);
  useEffect(() => {
    if (state.ok && handled.current !== state) {
      handled.current = state;
      toast.success("Payment recorded");
      onDone();
    }
  }, [state, onDone]);

  return (
    <form action={action} className="space-y-4" noValidate>
      <FormMessage message={state.error} />

      <Field id="cycle_id" label="For the month" error={e.cycle_id}>
        <NativeSelect id="cycle_id" name="cycle_id" value={cycleId} onChange={(ev) => setCycleId(ev.target.value)}
          {...describedBy("cycle_id", e.cycle_id)}>
          {cycles.map((c) => (
            <option key={c.id} value={c.id}>
              {formatMonth(c.period)} · {formatINR(c.balance)} left
            </option>
          ))}
        </NativeSelect>
      </Field>

      <Field id="amount" label="Amount received (₹)" error={e.amount}>
        {/* key: switching month resets the amount to that month's balance */}
        <Input key={cycleId} id="amount" name="amount" inputMode="decimal" required className={controlClass}
          defaultValue={state.values?.cycle_id === cycleId ? state.values.amount : selected ? String(selected.balance / 100) : ""}
          {...describedBy("amount", e.amount)} />
      </Field>

      <Field id="paid_on" label="Date received" error={e.paid_on}>
        <Input id="paid_on" name="paid_on" type="date" max={today} required className={controlClass}
          defaultValue={state.values?.paid_on ?? today} {...describedBy("paid_on", e.paid_on)} />
      </Field>

      <Field id="note" label="Note (optional)" error={e.note} hint={NOTE_HINT}>
        <Input id="note" name="note" placeholder="Cash" maxLength={200} className={controlClass}
          defaultValue={state.values?.note} {...describedBy("note", e.note, NOTE_HINT)} />
      </Field>

      <SubmitButton pendingText="Saving…">Record payment</SubmitButton>
    </form>
  );
}
