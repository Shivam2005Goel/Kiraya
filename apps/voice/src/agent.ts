// The call agent's brain: Google Gemini over its streaming REST API (no SDK). specs/05-voice-call.md
// Phase 6 adds the tenant's record; phase 7 adds tools.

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

export interface Turn {
  role: "user" | "assistant";
  content: string;
}
export type History = Turn[];

export type ReplyOutcome = "ok" | "aborted" | "failed";

/** Streams one reply. Calls `onToken` for each text delta. Never throws. */
export type ReplyFn = (
  history: History,
  signal: AbortSignal,
  onToken: (token: string) => void,
  systemPrompt?: string,
) => Promise<{ outcome: ReplyOutcome; text: string }>;

/** Wait before retrying a rate-limited request. */
export const RETRY_AFTER_MS = 1000;

const GEMINI_BASE = "https://generativelanguage.googleapis.com/v1beta";

/** Finish reasons that mean the model declined or was blocked. */
const BLOCKED = new Set(["SAFETY", "RECITATION", "BLOCKLIST", "PROHIBITED_CONTENT", "SPII", "OTHER"]);

/** Gemini `contents`: assistant turns are role "model"; same-role neighbours are merged. */
export function toGeminiContents(history: History) {
  const contents: { role: "user" | "model"; parts: { text: string }[] }[] = [];
  for (const turn of history) {
    const role = turn.role === "assistant" ? "model" : "user";
    const prev = contents.at(-1);
    if (prev?.role === role) prev.parts[0]!.text += `\n${turn.content}`;
    else contents.push({ role, parts: [{ text: turn.content }] });
  }
  return contents;
}

interface GeminiChunk {
  candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] }; finishReason?: string }[];
  promptFeedback?: { blockReason?: string };
}

export interface GeminiOptions {
  apiKey: string;
  model: string;
  log?: (msg: string) => void;
  fetchFn?: typeof fetch;
}

export function createReplyFn({ apiKey, model, log, fetchFn = fetch }: GeminiOptions): ReplyFn {
  return async (history, signal, onToken, systemPrompt = SYSTEM_PROMPT_EN) => {
    let text = "";
    let blocked: string | undefined;
    try {
      const request = () =>
        fetchFn(`${GEMINI_BASE}/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`, {
          method: "POST",
          headers: { "x-goog-api-key": apiKey, "content-type": "application/json" },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemPrompt }] },
            contents: toGeminiContents(history),
            generationConfig: { maxOutputTokens: 120, thinkingConfig: { thinkingLevel: "minimal" } }, // lowest time to first word
          }),
          signal,
        });
      let res = await request();
      // Free-tier rate limit (HTTP 429): one quick retry; the session's filler covers the wait.
      if (res.status === 429 && !signal.aborted) {
        await res.body?.cancel();
        await new Promise((resolve) => setTimeout(resolve, RETRY_AFTER_MS));
        if (!signal.aborted) res = await request();
      }
      if (!res.ok || !res.body) {
        log?.(`reply failed: HTTP ${res.status}`);
        return { outcome: "failed", text };
      }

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
          for (const part of candidate?.content?.parts ?? []) {
            if (!part.text || part.thought || signal.aborted) continue;
            text += part.text;
            onToken(part.text);
          }
        }
      }

      if (signal.aborted) return { outcome: "aborted", text };
      if (blocked || !text.trim()) {
        log?.(`reply ${blocked ? `blocked (${blocked})` : "was empty"}`);
        return { outcome: "failed", text };
      }
      return { outcome: "ok", text };
    } catch (err) {
      if (signal.aborted) return { outcome: "aborted", text };
      log?.(`reply failed: ${err instanceof Error ? err.name : "unknown"}`);
      return { outcome: "failed", text };
    }
  };
}
