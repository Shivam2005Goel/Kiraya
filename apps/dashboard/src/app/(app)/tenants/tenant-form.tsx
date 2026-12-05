"use client";

import { TENANT_LANGUAGES, TENANT_LANGUAGE_LABELS } from "@kiraya/shared";
import Link from "next/link";
import { useActionState } from "react";
import { Field, FormMessage, NativeSelect, SubmitButton, controlClass, describedBy } from "@/components/form";
import { buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { TenantFormState } from "./actions";

type Values = Partial<Record<"name" | "phone" | "unit" | "rent" | "due_day" | "language" | "move_in_date" | "notes", string>>;

const DUE_DAYS = Array.from({ length: 31 }, (_, i) => i + 1);

export function TenantForm({
  action,
  initialValues = {},
  submitLabel,
  cancelHref,
  rentHint,
}: {
  action: (prev: TenantFormState, formData: FormData) => Promise<TenantFormState>;
  initialValues?: Values;
  submitLabel: string;
  cancelHref: string;
  rentHint?: string;
}) {
  const [state, formAction] = useActionState(action, {});
  const v: Values = state.values ?? initialValues;
  const e = state.errors ?? {};
  const dueDayHint = "Days after the 28th become the last day in shorter months.";

  return (
    <form action={formAction} className="space-y-5" noValidate>
      <FormMessage message={state.error} />

      <Field id="name" label="Name" error={e.name}>
        <Input id="name" name="name" defaultValue={v.name} autoComplete="off" required maxLength={80}
          className={controlClass} {...describedBy("name", e.name)} />
      </Field>

      <Field id="phone" label="Mobile number" error={e.phone} hint="Indian numbers without +91 are fine.">
        <Input id="phone" name="phone" type="tel" inputMode="tel" defaultValue={v.phone} placeholder="98765 43210"
          autoComplete="off" required className={controlClass}
          {...describedBy("phone", e.phone, "Indian numbers without +91 are fine.")} />
      </Field>

      <Field id="unit" label="Flat or unit" error={e.unit}>
        <Input id="unit" name="unit" defaultValue={v.unit} placeholder="Flat 302" required maxLength={40}
          className={controlClass} {...describedBy("unit", e.unit)} />
      </Field>

      <div className="grid grid-cols-2 gap-3">
        <Field id="rent" label="Monthly rent (₹)" error={e.rent} hint={rentHint}>
          <Input id="rent" name="rent" inputMode="numeric" defaultValue={v.rent} placeholder="12500" required
            className={controlClass} {...describedBy("rent", e.rent, rentHint)} />
        </Field>
        <Field id="due_day" label="Due day" error={e.due_day}>
          <NativeSelect id="due_day" name="due_day" defaultValue={v.due_day ?? "5"} {...describedBy("due_day", e.due_day, dueDayHint)}>
            {DUE_DAYS.map((d) => (
              <option key={d} value={d}>
                {ordinal(d)} of the month
              </option>
            ))}
          </NativeSelect>
        </Field>
      </div>
      <p id="due_day-hint" className="-mt-3 text-sm text-muted-foreground">
        {dueDayHint}
      </p>

      <Field id="language" label="Language for messages and calls" error={e.language}>
        <NativeSelect id="language" name="language" defaultValue={v.language ?? "hinglish"} {...describedBy("language", e.language)}>
          {TENANT_LANGUAGES.map((l) => (
            <option key={l} value={l}>
              {TENANT_LANGUAGE_LABELS[l]}
            </option>
          ))}
        </NativeSelect>
      </Field>

      <Field id="move_in_date" label="Move-in date (optional)" error={e.move_in_date} hint="No rent is due for months before this.">
        <Input id="move_in_date" name="move_in_date" type="date" defaultValue={v.move_in_date} className={controlClass}
          {...describedBy("move_in_date", e.move_in_date, "No rent is due for months before this.")} />
      </Field>

      <Field id="notes" label="Notes (optional)" error={e.notes} hint="Only you see these.">
        <Textarea id="notes" name="notes" defaultValue={v.notes} rows={3} maxLength={1000} className="text-base"
          {...describedBy("notes", e.notes, "Only you see these.")} />
      </Field>

      <div className="fixed inset-x-0 bottom-0 z-10 border-t bg-background/95 backdrop-blur">
        <div className="mx-auto flex max-w-md gap-3 px-4 py-3">
          <Link href={cancelHref} className={buttonVariants({ variant: "outline", size: "lg", className: "h-11 flex-1" })}>
            Cancel
          </Link>
          <SubmitButton pendingText="Saving…" className="flex-1">
            {submitLabel}
          </SubmitButton>
        </div>
      </div>
    </form>
  );
}

function ordinal(n: number) {
  const suffix = n % 10 === 1 && n !== 11 ? "st" : n % 10 === 2 && n !== 12 ? "nd" : n % 10 === 3 && n !== 13 ? "rd" : "th";
  return `${n}${suffix}`;
}
