import { describe, expect, it, vi } from "vitest";
import { createReplyFn, MAX_TOOL_ROUNDS, RETRY_AFTER_MS, SECOND_MODEL, toGeminiContents } from "./agent.ts";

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

  it("retries once after overload (503) or a rate limit (429), then gives up", async () => {
    vi.useFakeTimers();
    try {
      let calls = 0;
      const limitedOnce = (async (...args: Parameters<typeof fetch>) => (calls++ === 0 ? sseFetch([], 503) : sseFetch([part("Ji.")]))(...args)) as typeof fetch;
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

  it("asks two models at once, uses the one that answers and cancels the other", async () => {
    const asked: { url: string; signal: AbortSignal }[] = [];
    const mainStalls = ((url: string, init: RequestInit) => {
      asked.push({ url, signal: init.signal! });
      if (url.includes(SECOND_MODEL)) return sseFetch([part("Ji.")])(url, init);
      return new Promise((_, reject) => init.signal!.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError"))));
    }) as typeof fetch;
    expect(await createReplyFn({ apiKey: "k", model: "m", secondModel: SECOND_MODEL, fetchFn: mainStalls })(history, new AbortController().signal, () => {})).toEqual({ outcome: "ok", text: "Ji." });
    expect(asked.map((a) => a.signal.aborted)).toEqual([true, false]);
  });

  it("waits for the slower model when the faster one returns an error", async () => {
    const secondRefused = (async (url: string, init: RequestInit) => {
      if (url.includes(SECOND_MODEL)) return sseFetch([], 503)(url, init);
      await new Promise((resolve) => setTimeout(resolve, 20));
      return sseFetch([part("Ji.")])(url, init);
    }) as typeof fetch;
    expect(await createReplyFn({ apiKey: "k", model: "m", secondModel: SECOND_MODEL, fetchFn: secondRefused })(history, new AbortController().signal, () => {})).toEqual({ outcome: "ok", text: "Ji." });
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

describe("tool calls (phase 7)", () => {
  const history = [{ role: "user" as const, content: "12 tak de dunga" }];
  const call = { functionCall: { name: "record_promise", args: { date: "2026-12-12" }, id: "c1" }, thoughtSignature: "SIG" };

  /** Serves one SSE response per request and records each request body. */
  function rounds(responses: object[][]) {
    const bodies: { contents: { role: string; parts: Record<string, unknown>[] }[]; toolConfig?: { functionCallingConfig: { mode: string } } }[] = [];
    let i = 0;
    const fetchFn = (async (url: string, init?: RequestInit) => {
      const seen: { body?: unknown } = {};
      const res = await sseFetch(responses[i++] ?? [], 200, seen)(url, init);
      bodies.push(seen.body as (typeof bodies)[number]);
      return res;
    }) as typeof fetch;
    return { fetchFn, bodies };
  }

  it("runs the tool, sends the call back with its signature, then streams the read-back", async () => {
    const { fetchFn, bodies } = rounds([[{ candidates: [{ content: { parts: [call] } }] }], [part("Theek hai, "), part("note kar liya.")]]);
    const run = vi.fn(async () => ({ response: { result: "Saved: ₹7,000" } }));
    const tokens: string[] = [];
    const result = await createReplyFn({ apiKey: "k", model: "m", fetchFn })(history, new AbortController().signal, (t) => tokens.push(t), "S", { declarations: [{ name: "record_promise" }], run });

    expect(run).toHaveBeenCalledWith("record_promise", { date: "2026-12-12" });
    expect(tokens.join("")).toBe("Theek hai, note kar liya.");
    expect(result).toMatchObject({ outcome: "ok", finalText: "Theek hai, note kar liya." });
    expect(result.turns).toEqual([
      { role: "tool_call", parts: [call] },
      { role: "tool_result", parts: [{ functionResponse: { name: "record_promise", response: { result: "Saved: ₹7,000" }, id: "c1" } }] },
    ]);
    expect(bodies[1]!.contents.slice(1)).toEqual([
      { role: "model", parts: [call] },
      { role: "user", parts: [{ functionResponse: { name: "record_promise", response: { result: "Saved: ₹7,000" }, id: "c1" } }] },
    ]);
  });

  it("stops after the round limit, with tools switched off in the last round", async () => {
    const callChunk = [{ candidates: [{ content: { parts: [call] } }] }];
    const { fetchFn, bodies } = rounds([callChunk, callChunk, [part("Landlord aapse baat karenge.")]]);
    const run = vi.fn(async () => ({ response: { result: "ok" } }));
    const result = await createReplyFn({ apiKey: "k", model: "m", fetchFn })(history, new AbortController().signal, () => {}, "S", { declarations: [], run });
    expect(run).toHaveBeenCalledTimes(MAX_TOOL_ROUNDS - 1);
    expect(bodies.map((b) => b.toolConfig?.functionCallingConfig.mode)).toEqual(["AUTO", "AUTO", "NONE"]);
    expect(result.outcome).toBe("ok");
  });

  it("ends without another round when the goodbye came with end_call", async () => {
    const end = { functionCall: { name: "end_call", args: { reason: "done" } } };
    const { fetchFn, bodies } = rounds([[{ candidates: [{ content: { parts: [{ text: "Dhanyavaad!" }, end] } }] }]]);
    const result = await createReplyFn({ apiKey: "k", model: "m", fetchFn })(history, new AbortController().signal, () => {}, "S", {
      declarations: [],
      run: async () => ({ response: { result: "Call ending." }, end: true }),
    });
    expect(bodies).toHaveLength(1);
    expect(result).toMatchObject({ outcome: "ok", text: "Dhanyavaad!", finalText: "", end: true });
  });

  it("keeps history parts intact when merging", () => {
    expect(
      toGeminiContents([
        { role: "tool_call", parts: [{ text: "Achha." }, call] },
        { role: "tool_result", parts: [{ functionResponse: { name: "x", response: {} } }] },
        { role: "user", content: "aur?" },
      ]),
    ).toEqual([
      { role: "model", parts: [{ text: "Achha." }, call] },
      { role: "user", parts: [{ functionResponse: { name: "x", response: {} } }, { text: "aur?" }] },
    ]);
  });
});
