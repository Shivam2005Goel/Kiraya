import type { TranscriptEntry } from "./relay-session.ts";

// The landlord's short summary of a call, written after it ends. specs/09-call-records.md
// Best-effort: the transcript and the outcome rows are the record; this is a convenience.

const GEMINI_BASE = "https://generativelanguage.googleapis.com/v1beta";
const RETRY_AFTER_MS = 1000;

export const SUMMARY_PROMPT = `You summarise a phone call between a landlord's AI assistant ("agent") and a tenant, for the landlord.
Write one to three short sentences in plain English: what the tenant said and what was agreed or saved.
Use only what is in the transcript. Never add an amount, date or name that is not in it. Lines marked "saved" are what was recorded.
If the tenant said they won't pay or can't pay, always include that, even if they later agreed to a date.
Call the tenant "the tenant" and never use he, she, him or her: you do not know their gender.
No greeting, no lists, no markdown.`;

/** The transcript as plain lines for the model. */
export function transcriptText(transcript: TranscriptEntry[]): string {
  return transcript.map((t) => (t.role === "tool" ? `(saved) ${t.text}` : `${t.role}: ${t.text}`)).join("\n");
}

export interface SummaryOptions {
  apiKey: string;
  model: string;
  fetchFn?: typeof fetch;
}

/** One Gemini request, retried once on 429/503. Null if it fails or comes back empty. */
export async function summarizeCall({ apiKey, model, fetchFn = fetch }: SummaryOptions, transcript: TranscriptEntry[]): Promise<string | null> {
  const request = () =>
    fetchFn(`${GEMINI_BASE}/models/${encodeURIComponent(model)}:generateContent`, {
      method: "POST",
      headers: { "x-goog-api-key": apiKey, "content-type": "application/json" },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: SUMMARY_PROMPT }] },
        contents: [{ role: "user", parts: [{ text: transcriptText(transcript) }] }],
        generationConfig: { maxOutputTokens: 200, thinkingConfig: { thinkingLevel: "minimal" } },
      }),
    });
  try {
    let res = await request();
    if (res.status === 429 || res.status === 503) {
      await new Promise((resolve) => setTimeout(resolve, RETRY_AFTER_MS));
      res = await request();
    }
    if (!res.ok) return null;
    const data = (await res.json()) as { candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] } }[] };
    const text = (data.candidates?.[0]?.content?.parts ?? [])
      .filter((p) => !p.thought)
      .map((p) => p.text ?? "")
      .join("")
      .replace(/\s+/g, " ")
      .trim();
    return text ? text.slice(0, 500) : null;
  } catch {
    return null;
  }
}
