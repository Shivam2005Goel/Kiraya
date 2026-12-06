import Anthropic from "@anthropic-ai/sdk";

// specs/05-voice-call.md. Phase 6 adds the tenant's record; phase 7 adds tools.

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

export type History = Anthropic.Beta.BetaMessageParam[];

export type ReplyOutcome = "ok" | "aborted" | "failed";

/** Streams one reply. Calls `onToken` for each text delta. Never throws. */
export type ReplyFn = (history: History, signal: AbortSignal, onToken: (token: string) => void) => Promise<{ outcome: ReplyOutcome; text: string }>;

export function createReplyFn(client: Anthropic, model: string, log?: (msg: string) => void): ReplyFn {
  return async (history, signal, onToken) => {
    let text = "";
    try {
      const stream = client.beta.messages.stream(
        {
          model,
          max_tokens: 300,
          system: SYSTEM_PROMPT_EN,
          messages: history,
          thinking: { type: "between_tools" }, // no thinking before the first word: lowest latency
          output_config: { effort: "low" },
          betas: ["server-side-fallback-2026-07-01"],
          fallbacks: "default", // if the model declines, the API retries on a fallback model
        },
        { signal },
      );
      stream.on("text", (delta) => {
        if (signal.aborted) return;
        text += delta;
        onToken(delta);
      });
      const message = await stream.finalMessage();
      if (message.stop_reason === "refusal") {
        log?.(`reply refused (${message.stop_details?.category ?? "unknown"})`);
        return { outcome: "failed", text };
      }
      return { outcome: "ok", text };
    } catch (err) {
      if (signal.aborted) return { outcome: "aborted", text };
      log?.(`reply failed: ${err instanceof Anthropic.APIError ? `HTTP ${err.status}` : err instanceof Error ? err.name : "unknown"}`);
      return { outcome: "failed", text };
    }
  };
}
