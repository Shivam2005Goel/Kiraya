import { dashboardEnvSchema, EnvError, parseEnv } from "@kiraya/shared";
import { checkSupabaseHealth } from "@/lib/supabase-health.ts";

export const dynamic = "force-dynamic";

export async function GET() {
  let env;
  try {
    env = parseEnv(dashboardEnvSchema);
  } catch (err) {
    if (err instanceof EnvError) {
      return Response.json({ ok: false, env: err.problems }, { status: 500 });
    }
    throw err;
  }

  const supabase = await checkSupabaseHealth(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
  return Response.json({ ok: supabase === "ok", supabase }, { status: supabase === "ok" ? 200 : 503 });
}
