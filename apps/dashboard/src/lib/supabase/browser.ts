"use client";

import { createBrowserClient } from "@supabase/ssr";
import type { Database } from "@kiraya/shared";

let client: ReturnType<typeof createBrowserClient<Database>> | undefined;

/** Browser client for Realtime only (the landlord's session cookie, so RLS applies). specs/13-realtime-alerts.md */
export function browserClient(url: string, anonKey: string) {
  client ??= createBrowserClient<Database>(url, anonKey);
  return client;
}
