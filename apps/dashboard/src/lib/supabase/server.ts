import { createServerClient } from "@supabase/ssr";
import type { Database } from "@kiraya/shared";
import { cookies } from "next/headers";
import { getEnv } from "@/lib/env.ts";

/**
 * Supabase client for Server Components, Server Actions and Route Handlers.
 * Uses the anon key and the landlord's session cookies, so RLS applies.
 * Create one per request.
 */
export async function createClient() {
  // cookies() first: it marks the page as per-request, so `next build` never runs this without real env.
  const cookieStore = await cookies();
  const env = getEnv();

  return createServerClient<Database>(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) cookieStore.set(name, value, options);
        } catch {
          // Server Components can't set cookies; the proxy refreshes the session instead.
        }
      },
    },
  });
}

export type Supabase = Awaited<ReturnType<typeof createClient>>;
