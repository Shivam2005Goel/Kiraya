import { describe, expect, it, vi } from "vitest";
import { SUMMARY_PROMPT, summarizeCall, transcriptText } from "./summary.ts";

const transcript = [
  { role: "agent" as const, text: "Hello, am I speaking with Ravi ji?", at: "t" },
  { role: "tenant" as const, text: "Yes, I'll pay Friday.", at: "t" },
  { role: "tool" as const, text: "Promise saved: ₹7,000 by Friday, 11 December", at: "t" },
];
const ok = (text: string) => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: "plan", thought: true }, { text }] } }] }));

describe("summarizeCall", () => {
  it("sends the transcript with saved lines marked, and returns the reply text", async () => {
    let body: { systemInstruction: { parts: { text: string }[] }; contents: { parts: { text: string }[] }[] } | undefined;
    const fetchFn = (async (_u: string, init: RequestInit) => ((body = JSON.parse(String(init.body))), ok("  Ravi promised ₹7,000 by Friday.\n"))) as unknown as typeof fetch;
    expect(await summarizeCall({ apiKey: "k", model: "m", fetchFn }, transcript)).toBe("Ravi promised ₹7,000 by Friday.");
    expect(body!.systemInstruction.parts[0]!.text).toBe(SUMMARY_PROMPT);
    expect(body!.contents[0]!.parts[0]!.text).toBe(transcriptText(transcript));
    expect(transcriptText(transcript)).toContain("(saved) Promise saved: ₹7,000");
  });

  it("retries once on 503, and returns null on failure or empty text", async () => {
    vi.useFakeTimers();
    try {
      let calls = 0;
      const flaky = (async () => (calls++ ? ok("Done.") : new Response("", { status: 503 }))) as unknown as typeof fetch;
      const first = summarizeCall({ apiKey: "k", model: "m", fetchFn: flaky }, transcript);
      await vi.advanceTimersByTimeAsync(1000);
      expect(await first).toBe("Done.");
    } finally {
      vi.useRealTimers();
    }
    expect(await summarizeCall({ apiKey: "k", model: "m", fetchFn: (async () => new Response("", { status: 400 })) as unknown as typeof fetch }, transcript)).toBeNull();
    expect(await summarizeCall({ apiKey: "k", model: "m", fetchFn: (async () => ok("   ")) as unknown as typeof fetch }, transcript)).toBeNull();
    expect(await summarizeCall({ apiKey: "k", model: "m", fetchFn: (async () => Promise.reject(new Error("net"))) as unknown as typeof fetch }, transcript)).toBeNull();
  });
});
