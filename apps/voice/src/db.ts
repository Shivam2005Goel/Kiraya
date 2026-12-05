import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database, VoiceEnv } from "@kiraya/shared";

export type Db = SupabaseClient<Database>;

/**
 * Service-role client for the voice server. Bypasses RLS, so it must stay on the server,
 * and code using it must follow the same rules as the policies (specs/02-database.md).
 */
export function createServiceClient(env: Pick<VoiceEnv, "NEXT_PUBLIC_SUPABASE_URL" | "SUPABASE_SERVICE_ROLE_KEY">): Db {
  return createClient<Database>(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

// Compile-time check that the schema types work with supabase-js (no runtime effect).
export async function _typecheckExample(db: Db) {
  const { data } = await db.from("rent_cycles").select("id, status, amount_due_paise").eq("status", "overdue");
  const status: Database["public"]["Enums"]["rent_status"] | undefined = data?.[0]?.status;
  await db.from("promises").insert({ tenant_id: "t", rent_cycle_id: "c", amount_paise: 100, promised_date: "2026-03-01" });
  // @ts-expect-error source must be a payment_source
  await db.from("payments").insert({ rent_cycle_id: "c", tenant_id: "t", amount_paise: 1, source: "cash" });
  await db.rpc("create_rent_cycles", { p_period: "2026-03-01" });
  return status;
}
