import { redirect } from "next/navigation";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server.ts";

/**
 * The signed-in user, verified with Supabase (not just the cookie). Redirects to /login otherwise.
 * Every page and Server Action calls this or requireLandlord(); the proxy is only a convenience.
 */
export const requireUser = cache(async () => {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) redirect("/login");
  return { supabase, user: data.user };
});

/** The signed-in landlord. Redirects to /login or to /setup (first login). */
export const requireLandlord = cache(async () => {
  const { supabase, user } = await requireUser();
  const { data: landlord, error } = await supabase.from("landlord").select("*").eq("id", user.id).maybeSingle();
  if (error) throw new Error("Couldn't load the landlord profile");
  if (!landlord) redirect("/setup");
  return { supabase, user, landlord };
});
