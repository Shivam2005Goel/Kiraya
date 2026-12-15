import { describe, expect, it } from "vitest";
import { mapTwilioCallStatus } from "./call-store.ts";
import { checkCallAllowed } from "./calls.ts";
import { buildRelayTwiml, publicUrl } from "./twilio.ts";

const active = { is_demo: false, archived_at: null, opted_out_at: null };
const at = (istTime: string) => new Date(`2026-12-07T${istTime}:00+05:30`);

describe("checkCallAllowed", () => {
  it.each([
    ["08:59", false],
    ["09:00", true],
    ["13:30", true],
    ["19:59", true],
    ["20:00", false],
    ["23:30", false],
    ["02:00", false],
  ])("at %s IST allowed=%s", (time, allowed) => {
    expect(checkCallAllowed(active, at(time), false).ok).toBe(allowed);
  });

  it("refuses missing, archived and paused tenants", () => {
    expect(checkCallAllowed(null, at("10:00"), false)).toEqual({ ok: false, reason: "Tenant not found." });
    expect(checkCallAllowed({ ...active, archived_at: "2026-11-01T00:00:00Z" }, at("10:00"), false).ok).toBe(false);
    expect(checkCallAllowed({ ...active, is_demo: true }, at("10:00"), false)).toEqual({ ok: false, reason: "Demo tenants are never called." });
    expect(checkCallAllowed({ ...active, opted_out_at: "2026-11-01T00:00:00Z" }, at("10:00"), false)).toEqual({
      ok: false,
      reason: "Contact is paused for this tenant.",
    });
  });

  it("refuses a second call while one is active", () => {
    expect(checkCallAllowed(active, at("10:00"), true).ok).toBe(false);
  });

  it("refuses a tenant whose rent needs the landlord's check, allows the other statuses", () => {
    expect(checkCallAllowed(active, at("10:00"), false, "needs_check").ok).toBe(false);
    for (const status of ["pending", "overdue", "partly_paid", "promised", "paid"] as const) expect(checkCallAllowed(active, at("10:00"), false, status).ok).toBe(true);
  });
});

describe("buildRelayTwiml", () => {
  it("connects to the relay with the interaction ID and escapes text", () => {
    const xml = buildRelayTwiml({
      wsUrl: "wss://voice.example.com/relay",
      interactionId: "11111111-1111-1111-1111-111111111111",
      greeting: `Hi <there> & "you"`,
    });
    expect(xml).toContain('<ConversationRelay url="wss://voice.example.com/relay"');
    expect(xml).toContain('welcomeGreeting="Hi &lt;there&gt; &amp; &quot;you&quot;"');
    expect(xml).toContain('ttsLanguage="en-IN"');
    expect(xml).toContain('transcriptionLanguage="multi"');
    expect(xml).toContain('<Language code="hi-IN" ttsProvider="ElevenLabs" voice="EaBs7G1VibMrNAuz2Na7-v4_turbo"/><Language code="en-IN" ttsProvider="ElevenLabs" voice="EaBs7G1VibMrNAuz2Na7-v4_turbo"/>');
    expect(xml).toContain('transcriptionProvider="Deepgram"');
    expect(xml).toContain('interruptible="any"');
    expect(xml).toContain('<Parameter name="interactionId" value="11111111-1111-1111-1111-111111111111"/>');
    expect(xml.indexOf("<Connect>")).toBeLessThan(xml.indexOf("</Connect>"));
  });
});

describe("publicUrl", () => {
  it("joins paths and switches to wss", () => {
    expect(publicUrl("https://x.ngrok-free.app", "/relay", "wss")).toBe("wss://x.ngrok-free.app/relay");
    expect(publicUrl("https://x.ngrok-free.app/", "/twilio/call-status")).toBe("https://x.ngrok-free.app/twilio/call-status");
  });
});

describe("mapTwilioCallStatus", () => {
  it.each([
    ["completed", "completed"],
    ["no-answer", "no_answer"],
    ["busy", "busy"],
    ["failed", "failed"],
    ["canceled", "failed"],
    ["ringing", null],
    ["in-progress", null],
  ])("%s → %s", (twilio, ours) => {
    expect(mapTwilioCallStatus(twilio)).toBe(ours);
  });
});
