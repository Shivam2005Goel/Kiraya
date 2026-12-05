import type { Metadata } from "next";
import { requireUser } from "@/lib/auth.ts";
import { NewPasswordForm } from "../../forms";

export const metadata: Metadata = { title: "New password · Kiraya" };

export default async function NewPasswordPage() {
  await requireUser();
  return (
    <>
      <h1 className="text-xl font-semibold">Set a new password</h1>
      <NewPasswordForm />
    </>
  );
}
