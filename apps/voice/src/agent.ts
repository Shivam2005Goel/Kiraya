// The call agent's brain: Google Gemini over its streaming REST API (no SDK). specs/05-voice-call.md
// Phase 6 adds the tenant's record; phase 7 adds tools (specs/07-agent-tools.md).

export const SYSTEM_PROMPT_EN = `You are the AI assistant of a landlord in India, speaking to their tenant on a phone call about rent.

How you speak:
- This is a voice call. Reply in plain spoken English, in one or two short sentences.
- No lists, markdown, emoji, or symbols. Write numbers the way you would say them.
- Be warm, polite and calm. Never threaten, pressure, or shame the tenant.

What you know:
- You do not have the tenant's rent amounts, dates, or payment history on this call. Never guess or invent amounts, dates, names, or promises. If asked, say the landlord will follow up with the details.
- If asked who you are, say you are the landlord's AI assistant.

Ending:
- If the tenant asks you to stop calling or says they are busy, apologise briefly and say goodbye.`;

/** A raw Gemini content part, kept as received so thought signatures go back unchanged. */
export type GeminiPart = Record<string, unknown> & { text?: string; thought?: boolean; functionCall?: { name: string; args?: Record<string, unknown>; id?: string } };

export type Turn =
  | { role: "user" | "assistant"; content: string }
  /** A model round that called tools, then the results we sent back. */
  | { role: "tool_call"; parts: GeminiPart[] }
  | { role: "tool_result"; parts: GeminiPart[] };
export type History = Turn[];

export type ReplyOutcome = "ok" | "aborted" | "failed";

export interface ToolResult {
  response: Record<string, unknown>;
  /** The call should end once the goodbye has been spoken; "transfer" puts it through to the landlord (specs/14-call-handling.md). */
  end?: boolean | "transfer";
  /** What happened, for the landlord's transcript ("Promise saved: ₹7,000 by Friday, 11 December"). */
  note?: string;
}
export interface ToolKit {
  declarations: object[];
  run(name: string, args: Record<string, unknown>): Promise<ToolResult>;
}

export interface ReplyResult {
  outcome: ReplyOutcome;
  /** Everything spoken, across tool rounds. */
  text: string;
  /** Set only when tools ran: the tool turns to keep in history, and the text spoken after the last one. */
  turns?: Turn[];
  finalText?: string;
  end?: boolean | "transfer";
}

/** Streams one reply. Calls `onToken` for each text delta and runs any tools in between. Never throws. */
export type ReplyFn = (
  history: History,
  signal: AbortSignal,
  onToken: (token: string) => void,
  systemPrompt?: string,
  tools?: ToolKit,
) => Promise<ReplyResult>;

/** Model rounds per reply; the last one can't call tools. */
export const MAX_TOOL_ROUNDS = 3;

/** Wait before retrying a rate-limited request. */
export const RETRY_AFTER_MS = 1000;

/** Asked at the same time as the main model. Must be a Gemini 3 model too, so thought signatures on tool calls stay valid. */
export const SECOND_MODEL = "gemini-3.1-flash-lite";

/** Sends the request to both models; the first to start answering wins and the other is cancelled. On the free tier each one
 * stalls for 4-15 s at random times (measured 2026-12-16). shortcut: doubles requests, drop it if a paid tier is fast alone. */
async function fastest(send: (model: string, signal: AbortSignal) => Promise<Response>, models: string[], signal: AbortSignal): Promise<Response> {
  const tries = models.map((model) => {
    const controller = new AbortController();
    return { controller, res: send(model, AbortSignal.any([signal, controller.signal])) };
  });
  try {
    const winner = await Promise.any(tries.map(async (t) => {
      const res = await t.res;
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return { t, res };
    }));
    for (const t of tries) if (t !== winner.t) t.controller.abort();
    return winner.res;
  } catch {
    return tries[0]!.res; // both failed: report the main model's error as usual
  }
}

const GEMINI_BASE = "https://generativelanguage.googleapis.com/v1beta";

/** Finish reasons that mean the model declined or was blocked. */
const BLOCKED = new Set(["SAFETY", "RECITATION", "BLOCKLIST", "PROHIBITED_CONTENT", "SPII", "OTHER"]);

/** Gemini `contents`: assistant and tool-call turns are role "model"; same-role neighbours are merged. */
export function toGeminiContents(history: History) {
  const contents: { role: "user" | "model"; parts: GeminiPart[] }[] = [];
  for (const turn of history) {
    const role = turn.role === "assistant" || turn.role === "tool_call" ? "model" : "user";
    const parts = "parts" in turn ? turn.parts.map((p) => ({ ...p })) : [{ text: turn.content }];
    const prev = contents.at(-1);
    if (prev?.role !== role) {
      contents.push({ role, parts });
      continue;
    }
    const tail = prev.parts.at(-1)!;
    if ("content" in turn && typeof tail.text === "string" && Object.keys(tail).length === 1) tail.text += `\n${turn.content}`;
    else prev.parts.push(...parts);
  }
  return contents;
}

/** Joins streamed text fragments; keeps function calls and signed parts as they came. */
function pushPart(parts: GeminiPart[], part: GeminiPart) {
  const tail = parts.at(-1);
  const plain = (p: GeminiPart | undefined) => p && typeof p.text === "string" && Object.keys(p).length === 1;
  if (plain(part) && plain(tail)) tail!.text += part.text!;
  else parts.push({ ...part });
}

interface GeminiChunk {
  candidates?: { content?: { parts?: GeminiPart[] }; finishReason?: string }[];
  promptFeedback?: { blockReason?: string };
}

export interface GeminiOptions {
  apiKey: string;
  model: string;
  /** Asked at the same time; whichever starts answering first is used. */
  secondModel?: string;
  log?: (msg: string) => void;
  fetchFn?: typeof fetch;
}

export function createReplyFn({ apiKey, model, secondModel, log, fetchFn = fetch }: GeminiOptions): ReplyFn {
  return async (history, signal, onToken, systemPrompt = SYSTEM_PROMPT_EN, tools) => {
    let text = "";
    let roundText = "";
    const turns: Turn[] = [];
    let end: boolean | "transfer" = false;
    const result = (outcome: ReplyOutcome): ReplyResult =>
      turns.length ? { outcome, text, turns, finalText: roundText, ...(end ? { end } : {}) } : { outcome, text };

    try {
      for (let round = 1; ; round++) {
        const canCall = !!tools && round < MAX_TOOL_ROUNDS && !end;
        const askedAt = performance.now();
        const send = (model: string, signal: AbortSignal) =>
          fetchFn(`${GEMINI_BASE}/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`, {
            method: "POST",
            headers: { "x-goog-api-key": apiKey, "content-type": "application/json" },
            body: JSON.stringify({
              systemInstruction: { parts: [{ text: systemPrompt }] },
              contents: toGeminiContents([...history, ...turns]),
              ...(tools ? { tools: [{ functionDeclarations: tools.declarations }], toolConfig: { functionCallingConfig: { mode: canCall ? "AUTO" : "NONE" } } } : {}),
              generationConfig: { maxOutputTokens: 200, thinkingConfig: { thinkingLevel: "minimal" } }, // lowest time to first word
            }),
            signal,
          });
        const request = () => fastest(send, secondModel && secondModel !== model ? [model, secondModel] : [model], signal);
        let res = await request();
        // Free-tier rate limit (429) or overloaded (503): one quick retry; the session's filler covers the wait.
        if ((res.status === 429 || res.status === 503) && !signal.aborted) {
          await res.body?.cancel();
          await new Promise((resolve) => setTimeout(resolve, RETRY_AFTER_MS));
          if (!signal.aborted) res = await request();
        }
        if (!res.ok || !res.body) {
          log?.(`reply failed: HTTP ${res.status}`);
          return result("failed");
        }

        log?.(`reply started after ${Math.round(performance.now() - askedAt)} ms (round ${round})`);

        let blocked: string | undefined;
        const parts: GeminiPart[] = [];
        roundText = "";
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split(/\r?\n/);
          buffer = lines.pop() ?? "";
          for (const line of lines) {
            if (!line.startsWith("data:")) continue;
            const chunk = JSON.parse(line.slice(5)) as GeminiChunk;
            blocked ??= chunk.promptFeedback?.blockReason;
            const candidate = chunk.candidates?.[0];
            if (candidate?.finishReason && BLOCKED.has(candidate.finishReason)) blocked ??= candidate.finishReason;
            if (candidate?.finishReason && !BLOCKED.has(candidate.finishReason) && candidate.finishReason !== "STOP") log?.(`reply finished: ${candidate.finishReason}`);
            for (const part of candidate?.content?.parts ?? []) {
              if (part.thought || signal.aborted) continue;
              pushPart(parts, part);
              if (!part.text) continue;
              text += part.text;
              roundText += part.text;
              onToken(part.text);
            }
          }
        }

        if (signal.aborted) return result("aborted");
        const calls = canCall ? parts.filter((p) => p.functionCall) : [];
        if (blocked || (!calls.length && !roundText.trim())) {
          log?.(`reply ${blocked ? `blocked (${blocked})` : "was empty"}`);
          return result(end && !blocked ? "ok" : "failed");
        }
        if (!calls.length) return result("ok");

        turns.push({ role: "tool_call", parts });
        const responses: GeminiPart[] = [];
        for (const { functionCall: call } of calls) {
          const out = await tools!.run(call!.name, call!.args ?? {});
          end ||= out.end ?? false;
          responses.push({ functionResponse: { name: call!.name, response: out.response, ...(call!.id ? { id: call!.id } : {}) } });
        }
        turns.push({ role: "tool_result", parts: responses });
        // Ending: the goodbye was spoken with the call; nothing more to say.
        if (end && roundText.trim()) {
          roundText = "";
          return result("ok");
        }
        if (signal.aborted) return result("aborted");
      }
    } catch (err) {
      if (signal.aborted) return result("aborted");
      log?.(`reply failed: ${err instanceof Error ? err.name : "unknown"}`);
      return result("failed");
    }
  };
}
