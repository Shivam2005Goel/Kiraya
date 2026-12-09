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
    <form action={formAction} className="space-y-6" noValidate>
      <FormMessage message={state.error} />

      <div className="space-y-4">
        <h2 className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">Tenant &amp; unit</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="name" label="Name" error={e.name}>
            <Input
              id="name"
              name="name"
              defaultValue={v.name}
              autoComplete="off"
              required
              maxLength={80}
              className={controlClass}
              {...describedBy("name", e.name)}
            />
          </Field>

          <Field id="unit" label="Flat or unit" error={e.unit}>
            <Input
              id="unit"
              name="unit"
              defaultValue={v.unit}
              placeholder="Flat 302"
              required
              maxLength={40}
              className={controlClass}
              {...describedBy("unit", e.unit)}
            />
          </Field>
        </div>

        <Field id="phone" label="Mobile number" error={e.phone} hint="Indian numbers without +91 are fine.">
          <Input
            id="phone"
            name="phone"
            type="tel"
            inputMode="tel"
            defaultValue={v.phone}
            placeholder="98765 43210"
            autoComplete="off"
            required
            className={controlClass}
            {...describedBy("phone", e.phone, "Indian numbers without +91 are fine.")}
          />
        </Field>
      </div>

      <div className="space-y-4 border-t border-border/60 pt-5">
        <h2 className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">Rent &amp; schedule</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="rent" label="Monthly rent (₹)" error={e.rent} hint={rentHint}>
            <Input
              id="rent"
              name="rent"
              inputMode="numeric"
              defaultValue={v.rent}
              placeholder="12500"
              required
              className={controlClass}
              {...describedBy("rent", e.rent, rentHint)}
            />
          </Field>
          <Field id="due_day" label="Due day" error={e.due_day} hint={dueDayHint}>
            <NativeSelect id="due_day" name="due_day" defaultValue={v.due_day ?? "5"} {...describedBy("due_day", e.due_day, dueDayHint)}>
              {DUE_DAYS.map((d) => (
                <option key={d} value={d}>
                  {ordinal(d)} of the month
                </option>
              ))}
            </NativeSelect>
          </Field>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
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
            <Input
              id="move_in_date"
              name="move_in_date"
              type="date"
              defaultValue={v.move_in_date}
              className={controlClass}
              {...describedBy("move_in_date", e.move_in_date, "No rent is due for months before this.")}
            />
          </Field>
        </div>
      </div>

      <div className="space-y-4 border-t border-border/60 pt-5">
        <Field id="notes" label="Notes (optional)" error={e.notes} hint="Only you see these.">
          <Textarea
            id="notes"
            name="notes"
            defaultValue={v.notes}
            rows={3}
            maxLength={1000}
            className="text-base"
            {...describedBy("notes", e.notes, "Only you see these.")}
          />
        </Field>
      </div>

      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-border/70 bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl md:static md:border-t md:border-border/60 md:bg-transparent md:pt-5 md:pb-0 md:backdrop-blur-none">
        <div className="mx-auto flex max-w-md items-center gap-3 px-4 py-3 md:mx-0 md:max-w-none md:justify-end md:p-0">
          <Link
            href={cancelHref}
            className={buttonVariants({
              variant: "outline",
              size: "lg",
              className: "h-11 flex-1 rounded-xl md:w-auto md:flex-none md:px-6",
            })}
          >
            Cancel
          </Link>
          <SubmitButton pendingText="Saving…" className="flex-1 rounded-xl md:w-auto md:flex-none md:px-8">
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
