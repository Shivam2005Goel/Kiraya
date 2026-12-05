"use server";

import { normalizePhone } from "@kiraya/shared";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireUser } from "@/lib/auth.ts";
import { getEnv } from "@/lib/env.ts";
import { safeNext } from "@/lib/safe-next.ts";
import { createClient } from "@/lib/supabase/server.ts";

export type FormState = { error?: string; info?: string; fields?: Record<string, string> };

const emailSchema = z.email("Enter a valid email").transform((e) => e.trim().toLowerCase());

export async function signIn(_prev: FormState, formData: FormData): Promise<FormState> {
  const email = emailSchema.safeParse(String(formData.get("email") ?? "").trim());
  const password = String(formData.get("password") ?? "");
  if (!email.success || !password) {
    return { error: "Enter your email and password", fields: { email: String(formData.get("email") ?? "") } };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email: email.data, password });
  if (error) {
    // One message for wrong email or wrong password, so it doesn't reveal which accounts exist.
    const message = error.status === 429 ? "Too many attempts. Wait a minute and try again." : "Wrong email or password";
    return { error: message, fields: { email: email.data } };
  }
  redirect(safeNext(formData.get("next")));
}

export async function requestPasswordReset(_prev: FormState, formData: FormData): Promise<FormState> {
  const email = emailSchema.safeParse(String(formData.get("email") ?? "").trim());
  if (!email.success) return { error: "Enter a valid email" };

  const supabase = await createClient();
  await supabase.auth.resetPasswordForEmail(email.data, {
    redirectTo: `${getEnv().DASHBOARD_URL}/auth/confirm?next=/account/password`,
  });
  // Same answer whether or not the account exists.
  return { info: "If that email has an account, we've sent a link to reset the password. Check your inbox." };
}

const passwordSchema = z
  .object({
    password: z.string().min(8, "Use at least 8 characters").max(72, "Use at most 72 characters"),
    confirm: z.string(),
  })
  .refine((v) => v.password === v.confirm, { message: "The passwords don't match", path: ["confirm"] });

export async function updatePassword(_prev: FormState, formData: FormData): Promise<FormState> {
  const { supabase } = await requireUser();
  const parsed = passwordSchema.safeParse({ password: formData.get("password"), confirm: formData.get("confirm") });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };

  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) return { error: error.code === "same_password" ? "Choose a different password from your current one" : "Couldn't update the password. Try again." };
  redirect("/?saved=password");
}

const setupSchema = z.object({
  name: z.string().trim().min(1, "Enter your name").max(80, "Keep your name under 80 characters"),
  phone: z.string().trim(),
});

export async function completeSetup(_prev: FormState, formData: FormData): Promise<FormState> {
  const { supabase } = await requireUser();
  const fields = { name: String(formData.get("name") ?? ""), phone: String(formData.get("phone") ?? "") };
  const parsed = setupSchema.safeParse(fields);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message, fields };

  let phone: string | undefined;
  if (parsed.data.phone) {
    phone = normalizePhone(parsed.data.phone) ?? undefined;
    if (!phone) return { error: "Enter a valid mobile number, e.g. 98765 43210", fields };
  }

  const { error } = await supabase.rpc("claim_landlord", { p_name: parsed.data.name, p_phone: phone });
  // claim_landlord's own messages are written for the landlord (see the migration).
  if (error) return { error: error.code === "42501" ? error.message : "Couldn't finish setup. Try again.", fields };
  redirect("/");
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}
