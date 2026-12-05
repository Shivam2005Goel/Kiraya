import type { Metadata } from "next";
import { ForgotPasswordForm } from "../../forms";

export const metadata: Metadata = { title: "Reset password · Kiraya" };

export default function ForgotPasswordPage() {
  return (
    <>
      <div className="space-y-1">
        <h1 className="text-xl font-semibold">Reset your password</h1>
        <p className="text-sm text-muted-foreground">We&apos;ll email you a link to set a new one.</p>
      </div>
      <ForgotPasswordForm />
    </>
  );
}
