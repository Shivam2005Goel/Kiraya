import { describe, expect, it } from "vitest";
import { checkSupabaseHealth } from "./supabase-health.ts";

describe("checkSupabaseHealth", () => {
  it("returns ok when the auth health endpoint answers 200 and sends the anon key", async () => {
    let calledUrl = "";
    let sentKey: string | null = null;
    const fakeFetch = (async (input: URL, init?: RequestInit) => {
      calledUrl = input.toString();
      sentKey = new Headers(init?.headers).get("apikey");
      return new Response("{}", { status: 200 });
    }) as typeof fetch;

    expect(await checkSupabaseHealth("https://abc.supabase.co", "anon", fakeFetch)).toBe("ok");
    expect(calledUrl).toBe("https://abc.supabase.co/auth/v1/health");
    expect(sentKey).toBe("anon");
  });

  it("reports the HTTP status on failure", async () => {
    const fakeFetch = (async () => new Response("no", { status: 401 })) as typeof fetch;
    expect(await checkSupabaseHealth("https://abc.supabase.co", "bad", fakeFetch)).toBe("error: HTTP 401");
  });

  it("reports unreachable on network errors", async () => {
    const fakeFetch = (async () => {
      throw new TypeError("fetch failed");
    }) as typeof fetch;
    expect(await checkSupabaseHealth("https://abc.supabase.co", "anon", fakeFetch)).toBe("error: unreachable");
  });
});
