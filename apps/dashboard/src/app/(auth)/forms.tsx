"use client";

import Link from "next/link";
import { useActionState } from "react";
import { Field, FormMessage, SubmitButton, controlClass, describedBy } from "@/components/form";
import { Input } from "@/components/ui/input";
import { completeSetup, requestPasswordReset, signIn, updatePassword, type FormState } from "./actions";

const initial: FormState = {};

export function LoginForm({ next, notice }: { next?: string; notice?: string }) {
  const [state, action] = useActionState(signIn, initial);
  return (
    <form action={action} className="space-y-4">
      <FormMessage message={state.error ?? notice} tone={state.error ? "error" : "info"} />
      <input type="hidden" name="next" value={next ?? "/"} />
      <Field id="email" label="Email">
        <Input id="email" name="email" type="email" autoComplete="email" inputMode="email" required
          defaultValue={state.fields?.email} className={controlClass} />
      </Field>
      <Field id="password" label="Password">
        <Input id="password" name="password" type="password" autoComplete="current-password" required className={controlClass} />
      </Field>
      <SubmitButton pendingText="Logging in…">Log in</SubmitButton>
      <p className="text-center text-sm">
        <Link href="/login/forgot" className="text-muted-foreground underline underline-offset-4">
          Forgot password?
        </Link>
      </p>
    </form>
  );
}

export function ForgotPasswordForm() {
  const [state, action] = useActionState(requestPasswordReset, initial);
  return (
    <form action={action} className="space-y-4">
      <FormMessage message={state.error ?? state.info} tone={state.error ? "error" : "info"} />
      <Field id="email" label="Email">
        <Input id="email" name="email" type="email" autoComplete="email" inputMode="email" required className={controlClass} />
      </Field>
      <SubmitButton pendingText="Sending…">Send reset link</SubmitButton>
      <p className="text-center text-sm">
        <Link href="/login" className="text-muted-foreground underline underline-offset-4">
          Back to log in
        </Link>
      </p>
    </form>
  );
}

export function NewPasswordForm() {
  const [state, action] = useActionState(updatePassword, initial);
  return (
    <form action={action} className="space-y-4">
      <FormMessage message={state.error} />
      <Field id="password" label="New password" hint="At least 8 characters">
        <Input id="password" name="password" type="password" autoComplete="new-password" minLength={8} required
          className={controlClass} {...describedBy("password", undefined, "At least 8 characters")} />
      </Field>
      <Field id="confirm" label="Type it again">
        <Input id="confirm" name="confirm" type="password" autoComplete="new-password" required className={controlClass} />
      </Field>
      <SubmitButton pendingText="Saving…">Save password</SubmitButton>
    </form>
  );
}

export function SetupForm() {
  const [state, action] = useActionState(completeSetup, initial);
  const nameHint = "Kiraya says it's calling on your behalf, e.g. “calling for Asha Rao”.";
  const phoneHint = "Optional. Used if a tenant asks to talk to you.";
  return (
    <form action={action} className="space-y-4">
      <FormMessage message={state.error} />
      <Field id="name" label="Your name" hint={nameHint}>
        <Input id="name" name="name" autoComplete="name" required defaultValue={state.fields?.name}
          className={controlClass} {...describedBy("name", undefined, nameHint)} />
      </Field>
      <Field id="phone" label="Your mobile number" hint={phoneHint}>
        <Input id="phone" name="phone" type="tel" autoComplete="tel" inputMode="tel" placeholder="98765 43210"
          defaultValue={state.fields?.phone} className={controlClass} {...describedBy("phone", undefined, phoneHint)} />
      </Field>
      <SubmitButton pendingText="Saving…">Continue</SubmitButton>
    </form>
  );
}
