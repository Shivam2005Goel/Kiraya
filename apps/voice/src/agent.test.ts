import { describe, expect, it, vi } from "vitest";
import { createReplyFn, RETRY_AFTER_MS, toGeminiContents } from "./agent.ts";

/** A fake fetch that streams the given SSE chunks (split oddly, to test buffering). */
function sseFetch(chunks: object[], status = 200, seen?: { url?: string; body?: unknown }): typeof fetch {
  return (async (url: string | URL | Request, init?: RequestInit) => {
    if (seen) {
      seen.url = String(url);
      seen.body = JSON.parse(String(init?.body));
    }
    const text = chunks.map((c) => `data: ${JSON.stringify(c)}\r\n\r\n`).join("");
    const bytes = new TextEncoder().encode(text);
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        for (let i = 0; i < bytes.length; i += 7) controller.enqueue(bytes.slice(i, i + 7));
        controller.close();
      },
    });
    return new Response(status === 200 ? body : "error", { status });
  }) as typeof fetch;
}

const part = (text: string, thought = false) => ({ candidates: [{ content: { parts: [{ text, thought }] } }] });

describe("toGeminiContents", () => {
  it("maps assistant to model and merges neighbours", () => {
    expect(
      toGeminiContents([
        { role: "user", content: "a" },
        { role: "user", content: "b" },
        { role: "assistant", content: "c" },
      ]),
    ).toEqual([
      { role: "user", parts: [{ text: "a\nb" }] },
      { role: "model", parts: [{ text: "c" }] },
    ]);
  });
});

describe("createReplyFn (Gemini)", () => {
  const history = [{ role: "user" as const, content: "Hi" }];

  it("streams text parts, skipping thoughts, and sends minimal thinking", async () => {
    const seen: { url?: string; body?: { generationConfig: { thinkingConfig: unknown }; contents: unknown } } = {};
    const reply = createReplyFn({ apiKey: "k", model: "gemini-test", fetchFn: sseFetch([part("plan", true), part("Hello, "), part("this is the assistant."), { candidates: [{ finishReason: "STOP" }] }], 200, seen) });
    const tokens: string[] = [];
    const result = await reply(history, new AbortController().signal, (t) => tokens.push(t));
    expect(result).toEqual({ outcome: "ok", text: "Hello, this is the assistant." });
    expect(tokens).toEqual(["Hello, ", "this is the assistant."]);
    expect(seen.url).toContain("/models/gemini-test:streamGenerateContent?alt=sse");
    expect(seen.body?.generationConfig.thinkingConfig).toEqual({ thinkingLevel: "minimal" });
    expect(seen.body?.contents).toEqual([{ role: "user", parts: [{ text: "Hi" }] }]);
  });

  it("fails on HTTP errors, blocks and empty replies", async () => {
    const run = (f: typeof fetch) => createReplyFn({ apiKey: "k", model: "m", fetchFn: f })(history, new AbortController().signal, () => {});
    expect((await run(sseFetch([], 500))).outcome).toBe("failed");
    expect((await run(sseFetch([{ promptFeedback: { blockReason: "SAFETY" } }]))).outcome).toBe("failed");
    expect((await run(sseFetch([part("Partial"), { candidates: [{ finishReason: "SAFETY" }] }]))).outcome).toBe("failed");
    expect((await run(sseFetch([{ candidates: [{ finishReason: "STOP" }] }]))).outcome).toBe("failed");
  });

  it("retries once after a rate limit (429), then gives up", async () => {
    vi.useFakeTimers();
    try {
      let calls = 0;
      const limitedOnce = (async (...args: Parameters<typeof fetch>) => (calls++ === 0 ? sseFetch([], 429) : sseFetch([part("Ji.")]))(...args)) as typeof fetch;
      const run = (f: typeof fetch) => createReplyFn({ apiKey: "k", model: "m", fetchFn: f })(history, new AbortController().signal, () => {});
      const first = run(limitedOnce);
      await vi.advanceTimersByTimeAsync(RETRY_AFTER_MS);
      expect(await first).toEqual({ outcome: "ok", text: "Ji." });
      expect(calls).toBe(2);

      const always = run(sseFetch([], 429));
      await vi.advanceTimersByTimeAsync(RETRY_AFTER_MS);
      expect((await always).outcome).toBe("failed");
    } finally {
      vi.useRealTimers();
    }
  });

  it("reports aborted when cancelled", async () => {
    const controller = new AbortController();
    const hanging = (async (_u: unknown, init?: RequestInit) =>
      new Promise((_, reject) => init?.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError"))))) as typeof fetch;
    const pending = createReplyFn({ apiKey: "k", model: "m", fetchFn: hanging })(history, controller.signal, () => {});
    controller.abort();
    expect(await pending).toEqual({ outcome: "aborted", text: "" });
  });
});
