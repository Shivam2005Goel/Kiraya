import { PERSONA } from "./relay-config.ts";
import { istToday, normalizePhone, type SendResult, smsErrorReason } from "@kiraya/shared";
import type { History, ReplyFn, ToolKit } from "./agent.ts";
import { buildWhatsAppPrompt, promisesUsedUp, type CallContext, type TenantLanguage } from "./call-context.ts";

// Incoming WhatsApp messages: matched to the tenant, answered by the AI agent. specs/10-whatsapp.md

export interface WhatsAppMessage {
  direction: "inbound" | "outbound";
  body: string;
}

export interface WhatsAppStore {
  /** Active, non-demo tenant with this phone number. */
  findTenant(phone: string): Promise<{ id: string; language: TenantLanguage } | null>;
  /** Saves the incoming message; null if this MessageSid was already saved (a Twilio retry). */
  saveInbound(tenantId: string, msg: { sid: string; body: string; language: TenantLanguage | null }): Promise<string | null>;
  saveOutbound(tenantId: string, msg: { sid: string | null; body: string; reason: string | null; language: TenantLanguage | null }): Promise<void>;
  pause(tenantId: string, why: string): Promise<void>;
  noteIssue(tenantId: string, interactionId: string, text: string): Promise<void>;
  countOutboundSince(tenantId: string, since: Date): Promise<number>;
  lastOutboundAt(tenantId: string): Promise<Date | null>;
  /** WhatsApp messages since `since`, oldest first, at most `limit`. */
  recent(tenantId: string, since: Date, limit: number): Promise<WhatsAppMessage[]>;
  lastCallSummary(tenantId: string): Promise<string | null>;
  applyStatus(sid: string, status: "completed" | "failed", reason: string | null): Promise<void>;
}

export interface WhatsAppDeps {
  store: WhatsAppStore;
  loadContext: (tenantId: string) => Promise<CallContext | null>;
  reply: ReplyFn;
  tools: (scope: { tenantId: string; cycleId: string | null; interactionId: string; noMorePromises?: boolean }) => ToolKit;
  send: (to: string, body: string) => Promise<SendResult>;
  log: (msg: string) => void;
  now?: () => Date;
}

export const MAX_REPLIES_PER_DAY = 10;
const DAY_MS = 86_400_000;
const STOP_WORDS = new Set(["stop", "unsubscribe", "band karo", "band", "बंद करो", "बंद"]);
const LINES = {
  hi: { stopped: "ठीक है, अब आपको Kiraya से कोई reminder नहीं आएगा।", fallback: "माफ़ कीजिए, अभी जवाब नहीं दे पा रही। मकान मालिक आपसे बात कर लेंगे।" },
  en: { stopped: "Okay, you won't get any more reminders from Kiraya.", fallback: "Sorry, I can't reply right now. Your landlord will get back to you." },
};
const SIGNATURE = `— ${PERSONA.name} (AI assistant)`;

/** What the AI is told about attachments; the files themselves aren't saved yet. */
export function mediaNote(params: Record<string, string>): string | null {
  if (!Number(params.NumMedia)) return null;
  const type = params.MediaContentType0 ?? "";
  if (type.startsWith("image/")) return "[The tenant sent an image]";
  if (type.startsWith("audio/")) return "[voice note]";
  return "[document]";
}

export function isStop(body: string): boolean {
  return STOP_WORDS.has(body.toLowerCase().replace(/[^\p{L}\p{M}\s]/gu, "").replace(/\s+/g, " ").trim());
}

export function createWhatsAppHandler(deps: WhatsAppDeps) {
  const now = () => deps.now?.() ?? new Date();
  const queues = new Map<string, Promise<void>>();

  async function answer(tenant: { id: string; language: TenantLanguage }, params: Record<string, string>) {
    const { store } = deps;
    const body = (params.Body ?? "").trim();
    const media = mediaNote(params);
    const devanagari = /[ऀ-ॿ]/.test(body);
    const lines = devanagari || (!/[A-Za-z]/.test(body) && tenant.language !== "en") ? LINES.hi : LINES.en;
    const interactionId = await store.saveInbound(tenant.id, { sid: params.MessageSid ?? "", body: body || media || "", language: devanagari ? "hi" : null });
    if (!interactionId) return;

    const reply = async (text: string) => {
      const sent = await deps.send(`+${(params.From ?? "").replace(/^whatsapp:\+?/, "")}`, text);
      await store.saveOutbound(tenant.id, { sid: sent.ok ? sent.sid : null, body: text, reason: sent.ok ? null : sent.reason, language: lines === LINES.hi ? "hi" : "en" });
      if (!sent.ok) deps.log(`whatsapp: reply to tenant ${tenant.id} not sent: ${sent.reason}`);
    };

    // Opt-out never depends on the model.
    if (isStop(body)) {
      await store.pause(tenant.id, "Sent STOP on WhatsApp. Contact paused.");
      return reply(`${lines.stopped}\n${SIGNATURE}`);
    }

    const dayStart = new Date(`${istToday(now())}T00:00:00+05:30`);
    if ((await store.countOutboundSince(tenant.id, dayStart)) >= MAX_REPLIES_PER_DAY) {
      return deps.log(`whatsapp: daily reply limit reached for tenant ${tenant.id}`);
    }
    if (media && media !== "[voice note]") await store.noteIssue(tenant.id, interactionId, `Sent ${media === "[document]" ? "a document" : "an image"} on WhatsApp.`);

    const ctx = await deps.loadContext(tenant.id);
    if (!ctx) return;
    const [recent, lastCall, lastOut] = await Promise.all([
      store.recent(tenant.id, new Date(now().getTime() - 7 * DAY_MS), 10),
      store.lastCallSummary(tenant.id),
      store.lastOutboundAt(tenant.id),
    ]);
    const history: History = recent.map((m) => ({ role: m.direction === "inbound" ? "user" : "assistant", content: m.body }));
    if (history.at(-1)?.role !== "user") history.push({ role: "user", content: body || media || "" });
    else if (body && media) history[history.length - 1] = { role: "user", content: `${body}\n${media}` };

    const result = await deps.reply(history, AbortSignal.timeout(30_000), () => {}, buildWhatsAppPrompt(ctx, lastCall), deps.tools({ tenantId: tenant.id, cycleId: ctx.current?.cycleId ?? null, interactionId, noMorePromises: promisesUsedUp(ctx) }));
    let text = (result.outcome === "ok" ? result.text : "").replace(/\s+\n/g, "\n").trim() || lines.fallback;
    // The first message of a conversation says it's the AI (reminders are already signed).
    if (!lastOut || now().getTime() - lastOut.getTime() > DAY_MS) text += `\n${SIGNATURE}`;
    await reply(text);
  }

  return {
    /** Handles one incoming webhook. Never throws. */
    async handle(params: Record<string, string>): Promise<void> {
      const from = params.From ?? "";
      const phone = from.startsWith("whatsapp:") ? normalizePhone(from.slice("whatsapp:".length)) : null;
      if (!phone || /^join\s+\S+/i.test((params.Body ?? "").trim())) return;
      const tenant = await deps.store.findTenant(phone);
      if (!tenant) return deps.log("whatsapp: ignored a message from an unknown number");
      // One message at a time per tenant, in order.
      const run = (queues.get(tenant.id) ?? Promise.resolve()).then(() => answer(tenant, params)).catch((err: unknown) => {
        deps.log(`whatsapp: handling failed for tenant ${tenant.id}: ${err instanceof Error ? err.name : "unknown"}`);
      });
      queues.set(tenant.id, run);
      await run;
      if (queues.get(tenant.id) === run) queues.delete(tenant.id);
    },

    /** Delivery status for a message we sent. */
    async applyStatus(params: Record<string, string>): Promise<void> {
      const sid = params.MessageSid;
      const status = params.MessageStatus;
      if (!sid) return;
      if (status === "sent" || status === "delivered" || status === "read") await deps.store.applyStatus(sid, "completed", null);
      else if (status === "failed" || status === "undelivered") await deps.store.applyStatus(sid, "failed", smsErrorReason(params.ErrorCode ? Number(params.ErrorCode) : null));
    },
  };
}
