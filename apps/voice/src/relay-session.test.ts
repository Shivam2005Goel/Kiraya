import { afterEach, describe, expect, it, vi } from "vitest";
import type { ReplyFn } from "./agent.ts";
import { FALLBACK_LINE_EN } from "./relay-config.ts";
import { RelaySession, type CallStore, type RelayOutbound } from "./relay-session.ts";

const ID = "11111111-1111-1111-1111-111111111111";
const setup = (interactionId = ID, callSid = "CA1") => JSON.stringify({ type: "setup", callSid, customParameters: { interactionId } });
const prompt = (voicePrompt: string) => JSON.stringify({ type: "prompt", voicePrompt, last: true });
const interrupt = (utteranceUntilInterrupt: string) => JSON.stringify({ type: "interrupt", utteranceUntilInterrupt, durationUntilInterruptMs: 500 });

/** A reply that emits `tokens` one per tick, or waits for abort if `hang` is set. */
function scriptedReply(script: { tokens?: string[]; hang?: boolean; outcome?: "ok" | "failed" }[]): ReplyFn & { calls: number } {
  const fn = (async (_history, signal, onToken) => {
    const step = script[fn.calls++] ?? { tokens: ["ok"] };
    let text = "";
    for (const t of step.tokens ?? []) {
      if (signal.aborted) return { outcome: "aborted", text };
      text += t;
      onToken(t);
      await Promise.resolve();
    }
    if (step.hang) {
      await new Promise<void>((resolve) => signal.addEventListener("abort", () => resolve()));
      return { outcome: "aborted", text };
    }
    return { outcome: step.outcome ?? "ok", text };
  }) as ReplyFn & { calls: number };
  fn.calls = 0;
  return fn;
}

function makeSession(reply: ReplyFn, store: Partial<CallStore> = {}, maxCallMs?: number) {
  const sent: RelayOutbound[] = [];
  const close = vi.fn();
  const finish = vi.fn(async () => {});
  const session = new RelaySession({
    reply,
    store: { claim: async (id, sid) => id === ID && sid === "CA1", finish, ...store },
    send: (m) => sent.push(m),
    close,
    log: () => {},
    maxCallMs,
  });
  return { session, sent, close, finish };
}

const texts = (sent: RelayOutbound[]) => sent.filter((m) => m.type === "text");

afterEach(() => {
  vi.useRealTimers();
});

describe("RelaySession", () => {
  it("streams reply tokens in order, then last:true", async () => {
    const { session, sent } = makeSession(scriptedReply([{ tokens: ["Hello", " there", "."] }]));
    await session.receive(setup());
    await session.receive(prompt("Hi, who is this?"));
    await session.idle();
    expect(texts(sent)).toEqual([
      { type: "text", token: "Hello", last: false },
      { type: "text", token: " there", last: false },
      { type: "text", token: ".", last: false },
      { type: "text", token: "", last: true },
    ]);
    expect(session.history).toEqual([
      { role: "user", content: "Hi, who is this?" },
      { role: "assistant", content: "Hello there." },
    ]);
  });

  it("an interrupt mid-reply aborts it and keeps only what was heard", async () => {
    const { session, sent } = makeSession(scriptedReply([{ tokens: ["Your rent ", "is due "], hang: true }, { tokens: ["Sure."] }]));
    await session.receive(setup());
    await session.receive(prompt("Tell me about rent"));
    await new Promise((r) => setTimeout(r, 0));
    await session.receive(interrupt("Your rent"));
    await session.receive(prompt("Wait, call me later"));
    await session.idle();
    expect(session.history).toEqual([
      { role: "user", content: "Tell me about rent" },
      { role: "assistant", content: "Your rent" },
      { role: "user", content: "Wait, call me later" },
      { role: "assistant", content: "Sure." },
    ]);
    // the aborted reply never sent last:true
    expect(texts(sent).filter((m) => m.last)).toHaveLength(1);
  });

  it("an interrupt after the reply finished trims the spoken turn", async () => {
    const { session } = makeSession(scriptedReply([{ tokens: ["One. ", "Two. ", "Three."] }]));
    await session.receive(setup());
    await session.receive(prompt("Count"));
    await session.idle();
    await session.receive(interrupt("One. Two."));
    expect(session.history.at(-1)).toEqual({ role: "assistant", content: "One. Two." });
    await session.receive(interrupt(""));
    expect(session.history).toEqual([{ role: "user", content: "Count" }]);
  });

  it("a new prompt during a reply aborts the old one", async () => {
    const reply = scriptedReply([{ tokens: ["Let me "], hang: true }, { tokens: ["Okay."] }]);
    const { session } = makeSession(reply);
    await session.receive(setup());
    await session.receive(prompt("First"));
    await new Promise((r) => setTimeout(r, 0));
    await session.receive(prompt("Second"));
    await session.idle();
    expect(reply.calls).toBe(2);
    expect(session.history.map((m) => m.content)).toEqual(["First", "Let me", "Second", "Okay."]);
  });

  it("speaks the fallback line when the reply fails", async () => {
    const { session, sent } = makeSession(scriptedReply([{ tokens: [], outcome: "failed" }]));
    await session.receive(setup());
    await session.receive(prompt("Hello?"));
    await session.idle();
    expect(texts(sent)).toEqual([{ type: "text", token: FALLBACK_LINE_EN, last: true }]);
    expect(session.history.at(-1)).toEqual({ role: "assistant", content: FALLBACK_LINE_EN });
  });

  it("closes the socket when setup doesn't match a queued call", async () => {
    for (const bad of [setup("22222222-2222-2222-2222-222222222222"), setup(ID, "CA-other"), setup("not-a-uuid"), JSON.stringify({ type: "setup", callSid: "CA1" })]) {
      const reply = scriptedReply([]);
      const { session, close, sent } = makeSession(reply);
      await session.receive(bad);
      await session.receive(prompt("Hello"));
      await session.idle();
      expect(close).toHaveBeenCalledOnce();
      expect(reply.calls).toBe(0);
      expect(sent).toEqual([]);
    }
  });

  it("ignores prompts before setup", async () => {
    const reply = scriptedReply([]);
    const { session } = makeSession(reply);
    await session.receive(prompt("Hello"));
    await session.idle();
    expect(reply.calls).toBe(0);
  });

  it("ends the call at the time cap", async () => {
    vi.useFakeTimers();
    const { session, sent } = makeSession(scriptedReply([]), {}, 60_000);
    await session.receive(setup());
    vi.advanceTimersByTime(59_999);
    expect(sent.some((m) => m.type === "end")).toBe(false);
    vi.advanceTimersByTime(1);
    expect(sent.at(-1)).toMatchObject({ type: "end" });
  });

  it("on close: aborts the reply, records the end, and stops the timer", async () => {
    vi.useFakeTimers();
    const reply = scriptedReply([{ tokens: ["Hmm"], hang: true }]);
    const { session, sent, finish } = makeSession(reply, {}, 60_000);
    await session.receive(setup());
    await session.receive(prompt("Bye"));
    await session.closeSession();
    expect(finish).toHaveBeenCalledWith(ID);
    vi.advanceTimersByTime(120_000);
    expect(sent.some((m) => m.type === "end")).toBe(false);
  });
});
