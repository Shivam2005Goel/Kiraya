import { describe, expect, it } from "vitest";
import type { ReplyFn, ToolKit } from "./agent.ts";
import { buildCallContext, buildWhatsAppPrompt } from "./call-context.ts";
import { createWhatsAppHandler, isStop, MAX_REPLIES_PER_DAY, mediaNote, type WhatsAppStore } from "./whatsapp.ts";

const NOW = new Date("2026-12-08T06:00:00Z"); // 11:30 IST
const ctx = buildCallContext(
  {
    tenant: { id: "t1", name: "Ravi Kumar", unit: "Flat 2B", language: "hinglish" },
    landlordName: "Rajesh Sharma",
    cycles: [{ id: "c1", period: "2026-12-01", due_date: "2026-12-05", amount_due_paise: 700000, amount_paid_paise: 0, status: "overdue" }],
    openPromise: null,
  },
  NOW,
);

function setup(opts: { tenant?: boolean; outboundToday?: number; lastOut?: Date | null; replyText?: string; sendOk?: boolean } = {}) {
  const calls: string[] = [];
  const sent: { to: string; body: string }[] = [];
  const saved: { dir: string; body: string; reason?: string | null }[] = [];
  const prompts: { history: unknown; system?: string }[] = [];
  const order: string[] = [];
  let inboundSids = new Set<string>();
  const store: WhatsAppStore = {
    findTenant: async (phone) => (opts.tenant === false || phone !== "+919812345678" ? null : { id: "t1", language: "hinglish" }),
    saveInbound: async (_t, m) => {
      if (inboundSids.has(m.sid)) return null;
      inboundSids = new Set([...inboundSids, m.sid]);
      saved.push({ dir: "in", body: m.body });
      return `i-${m.sid}`;
    },
    saveOutbound: async (_t, m) => void saved.push({ dir: "out", body: m.body, reason: m.reason }),
    pause: async (_t, why) => void calls.push(`pause:${why}`),
    noteIssue: async (_t, _i, text) => void calls.push(`issue:${text}`),
    countOutboundSince: async () => opts.outboundToday ?? 0,
    lastOutboundAt: async () => (opts.lastOut === undefined ? null : opts.lastOut),
    recent: async () => saved.map((s) => ({ direction: s.dir === "in" ? ("inbound" as const) : ("outbound" as const), body: s.body })),
    lastCallSummary: async () => null,
    applyStatus: async (sid, status, reason) => void calls.push(`status:${sid}:${status}:${reason ?? ""}`),
  };
  const reply: ReplyFn = async (history, _signal, _onToken, system) => {
    prompts.push({ history: structuredClone(history), system });
    const turn = history.at(-1);
    const last = turn && "content" in turn ? String(turn.content) : "";
    order.push(`start:${last}`);
    await new Promise((r) => setTimeout(r, last === "slow" ? 30 : 1));
    order.push(`end:${last}`);
    return { outcome: "ok", text: opts.replyText ?? "ठीक है, 15 December note कर लिया।" };
  };
  const handler = createWhatsAppHandler({
    store,
    loadContext: async () => ctx,
    reply,
    tools: () => ({ declarations: [], run: async () => ({ response: {} }) }) as ToolKit,
    send: async (to, body) => {
      sent.push({ to, body });
      return opts.sendOk === false ? { ok: false, code: 63016, reason: "Not delivered: the tenant hasn't messaged in the last 24 hours" } : { ok: true, sid: `SM${sent.length}` };
    },
    log: () => {},
    now: () => NOW,
  });
  const msg = (Body: string, extra: Record<string, string> = {}) => ({ From: "whatsapp:+919812345678", Body, MessageSid: `SM-${Body}`, NumMedia: "0", ...extra });
  return { handler, msg, calls, sent, saved, prompts, order };
}

describe("isStop and mediaNote", () => {
  it("recognises opt-out words only on their own", () => {
    for (const w of ["STOP", "stop.", " Band karo ", "बंद करो", "Unsubscribe"]) expect(isStop(w)).toBe(true);
    for (const w of ["don't stop", "stop calling me at night", "kal"]) expect(isStop(w)).toBe(false);
  });
  it("describes attachments", () => {
    expect(mediaNote({ NumMedia: "1", MediaContentType0: "image/jpeg" })).toBe("[The tenant sent an image]");
    expect(mediaNote({ NumMedia: "1", MediaContentType0: "audio/ogg" })).toBe("[voice note]");
    expect(mediaNote({ NumMedia: "1", MediaContentType0: "application/pdf" })).toBe("[document]");
    expect(mediaNote({ NumMedia: "0" })).toBeNull();
  });
});

describe("WhatsApp handler", () => {
  it("answers with the AI, signs the first reply, and saves both messages", async () => {
    const t = setup();
    await t.handler.handle(t.msg("15 tak de dunga"));
    expect(t.sent).toEqual([{ to: "+919812345678", body: "ठीक है, 15 December note कर लिया।\n— Kiran (AI assistant)" }]);
    expect(t.saved.map((s) => s.dir)).toEqual(["in", "out"]);
    expect(t.prompts[0]!.system).toContain("WhatsApp");
    expect(t.prompts[0]!.history).toEqual([{ role: "user", content: "15 tak de dunga" }]);
  });

  it("doesn't repeat the signature inside a 24-hour conversation", async () => {
    const t = setup({ lastOut: new Date(NOW.getTime() - 3_600_000) });
    await t.handler.handle(t.msg("ok"));
    expect(t.sent[0]!.body).not.toContain("— Kiran");
  });

  it("ignores unknown numbers, Sandbox joins and Twilio retries", async () => {
    const t = setup({ tenant: false });
    await t.handler.handle(t.msg("hello"));
    const u = setup();
    await u.handler.handle(u.msg("join silver-tiger"));
    await u.handler.handle(u.msg("hi"));
    await u.handler.handle(u.msg("hi")); // same MessageSid again
    expect(t.sent).toEqual([]);
    expect(u.sent).toHaveLength(1);
  });

  it("pauses contact on STOP without the AI", async () => {
    const t = setup();
    await t.handler.handle(t.msg("बंद करो"));
    expect(t.calls).toEqual(["pause:Sent STOP on WhatsApp. Contact paused."]);
    expect(t.prompts).toEqual([]);
    expect(t.sent[0]!.body).toContain("कोई reminder नहीं");
  });

  it("stops replying after the daily limit", async () => {
    const t = setup({ outboundToday: MAX_REPLIES_PER_DAY });
    await t.handler.handle(t.msg("hello?"));
    expect(t.sent).toEqual([]);
    expect(t.saved.map((s) => s.dir)).toEqual(["in"]);
  });

  it("logs an issue for an image and tells the AI about it", async () => {
    const t = setup();
    await t.handler.handle(t.msg("payment kar diya", { NumMedia: "1", MediaContentType0: "image/jpeg" }));
    expect(t.calls).toEqual(["issue:Sent an image on WhatsApp."]);
    expect(t.prompts[0]!.history).toEqual([{ role: "user", content: "payment kar diya\n[The tenant sent an image]" }]);
  });

  it("handles one tenant's messages in order", async () => {
    const t = setup();
    await Promise.all([t.handler.handle(t.msg("slow")), t.handler.handle(t.msg("fast"))]);
    expect(t.order).toEqual(["start:slow", "end:slow", "start:fast", "end:fast"]);
  });

  it("saves the plain reason when a reply can't be sent, and uses a fixed line if the AI fails", async () => {
    const t = setup({ sendOk: false, replyText: "" });
    await t.handler.handle(t.msg("hello"));
    expect(t.saved[1]).toEqual({ dir: "out", body: "Sorry, I can't reply right now. Your landlord will get back to you.\n— Kiran (AI assistant)", reason: "Not delivered: the tenant hasn't messaged in the last 24 hours" });
  });

  it("maps delivery statuses", async () => {
    const t = setup();
    for (const [MessageStatus, ErrorCode] of [["queued", ""], ["delivered", ""], ["read", ""], ["undelivered", "63016"]])
      await t.handler.applyStatus({ MessageSid: `SM-${MessageStatus}`, MessageStatus: MessageStatus!, ErrorCode: ErrorCode! });
    expect(t.calls).toEqual(["status:SM-delivered:completed:", "status:SM-read:completed:", "status:SM-undelivered:failed:Not delivered: the tenant hasn't messaged in the last 24 hours"]);
  });
});

describe("buildWhatsAppPrompt", () => {
  it("gives the facts, the disclosure and the writing rules, without an identity check", () => {
    const p = buildWhatsAppPrompt(ctx, "The tenant promised to pay by 15 December.");
    expect(p).toContain("AI assistant of Sharma ji");
    expect(p).toContain("₹7,000");
    expect(p).toContain("Hinglish in Roman letters");
    expect(p).toContain("stop_contact");
    expect(p).toContain("Last call with the tenant: The tenant promised");
    expect(p).not.toContain("end_call");
  });
});
