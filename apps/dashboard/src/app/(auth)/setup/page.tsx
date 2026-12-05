import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth.ts";
import { SetupForm } from "../forms";

export const metadata: Metadata = { title: "Set up · Kiraya" };

export default async function SetupPage() {
  const { supabase, user } = await requireUser();
  const { data: landlord } = await supabase.from("landlord").select("id").eq("id", user.id).maybeSingle();
  if (landlord) redirect("/");

  return (
    <>
      <div className="space-y-1">
        <h1 className="text-xl font-semibold">Welcome to Kiraya</h1>
        <p className="text-sm text-muted-foreground">One quick step before you add your tenants.</p>
      </div>
      <SetupForm />
    </>
  );
}
