/**
 * Checks that Supabase is reachable with the anon key, using the auth health endpoint.
 * Works before any tables exist. Returns "ok" or a short error, never a key.
 */
export async function checkSupabaseHealth(
  url: string,
  anonKey: string,
  fetchImpl: typeof fetch = fetch,
  timeoutMs = 5_000,
): Promise<"ok" | `error: ${string}`> {
  try {
    const res = await fetchImpl(new URL("/auth/v1/health", url), {
      headers: { apikey: anonKey },
      signal: AbortSignal.timeout(timeoutMs),
      cache: "no-store",
    });
    return res.ok ? "ok" : `error: HTTP ${res.status}`;
  } catch (err) {
    const name = err instanceof Error ? err.name : "";
    return name === "TimeoutError" ? "error: timeout" : "error: unreachable";
  }
}
