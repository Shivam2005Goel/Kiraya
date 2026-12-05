/** Returns `next` if it's a same-site path (e.g. "/tenants/1"), otherwise `fallback`. Prevents open redirects. */
export function safeNext(next: unknown, fallback = "/"): string {
  if (typeof next !== "string" || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) {
    return fallback;
  }
  return next;
}
