import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import twilio from "twilio";
import { runServiceChecks } from "./health.ts";
import { buildCallContext } from "./call-context.ts";
import { buildServer, type CallRoutesOptions } from "./server.ts";

describe("voice server", () => {
  it("GET /health returns ok", async () => {
    const app = await buildServer();
    const res = await app.inject({ method: "GET", url: "/health" });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ ok: true });
    await app.close();
  });

  it("/health/services is absent when no checks are given (production)", async () => {
    const app = await buildServer();
    const res = await app.inject({ method: "GET", url: "/health/services" });
    expect(res.statusCode).toBe(404);
    await app.close();
  });

  it("/health/services reports each service", async () => {
    const app = await buildServer({
      serviceChecks: {
        good: async () => {},
        bad: async () => {
          throw Object.assign(new Error("Unauthorized"), { status: 401 });
        },
      },
    });
    const res = await app.inject({ method: "GET", url: "/health/services" });
    expect(res.json()).toEqual({ good: "ok", bad: "error: HTTP 401" });
    await app.close();
  });
});

describe("runServiceChecks", () => {
  it("times out slow checks", async () => {
    const result = await runServiceChecks({ slow: () => new Promise(() => {}) }, 20);
    expect(result).toEqual({ slow: "error: timeout" });
  });
});

describe("call routes", () => {
  const authToken = "test-auth-token";
  const base = "https://voice.example.com";
  const sign = (url: string, params: Record<string, string> = {}) => twilio.getExpectedTwilioSignature(authToken, url, params);

  async function build() {
    const applied: [string, string][] = [];
    const claims: string[] = [];
    const app = await buildServer({
      calls: {
        authToken,
        publicVoiceUrl: base,
        reply: async () => ({ outcome: "ok", text: "" }),
        store: {
          claim: async (id) => {
            claims.push(id);
            return false;
          },
          finish: async () => {},
          applyTwilioStatus: async (sid, status) => {
            applied.push([sid, status]);
          },
        },
      },
    });
    await app.ready();
    return { app, applied, claims };
  }

  it("rejects status callbacks without a valid signature", async () => {
    const { app, applied } = await build();
    const params = { CallSid: "CA1", CallStatus: "completed" };
    for (const headers of [{}, { "x-twilio-signature": "bogus" }, { "x-twilio-signature": sign(`${base}/other`, params) }]) {
      const res = await app.inject({ method: "POST", url: "/twilio/call-status", payload: new URLSearchParams(params).toString(), headers: { "content-type": "application/x-www-form-urlencoded", ...headers } });
      expect(res.statusCode).toBe(403);
    }
    expect(applied).toEqual([]);
    await app.close();
  });

  it("applies signed status callbacks", async () => {
    const { app, applied } = await build();
    const params = { CallSid: "CA1", CallStatus: "no-answer", AccountSid: "AC1" };
    const res = await app.inject({
      method: "POST",
      url: "/twilio/call-status",
      payload: new URLSearchParams(params).toString(),
      headers: { "content-type": "application/x-www-form-urlencoded", "x-twilio-signature": sign(`${base}/twilio/call-status`, params) },
    });
    expect(res.statusCode).toBe(204);
    expect(applied).toEqual([["CA1", "no-answer"]]);
    await app.close();
  });

  it("refuses the relay WebSocket without a valid signature", async () => {
    const { app } = await build();
    await expect(app.injectWS("/relay")).rejects.toThrow();
    await expect(app.injectWS("/relay", { headers: { "x-twilio-signature": "bogus" } })).rejects.toThrow();
    await app.close();
  });

  it("accepts a signed relay WebSocket and hands messages to the session", async () => {
    const { app, claims } = await build();
    const ws = await app.injectWS("/relay", { headers: { "x-twilio-signature": sign("wss://voice.example.com/relay") } });
    const closed = new Promise<number>((resolve) => ws.on("close", (code: number) => resolve(code)));
    ws.send(JSON.stringify({ type: "setup", callSid: "CA1", customParameters: { interactionId: "11111111-1111-1111-1111-111111111111" } }));
    expect(await closed).toBe(1008); // the fake store refuses the claim, so the session closes the socket
    expect(claims).toEqual(["11111111-1111-1111-1111-111111111111"]);
    await app.close();
  });
});

describe("TwiML route", () => {
  const authToken = "test-auth-token";
  const base = "https://voice.example.com";
  const id = "11111111-1111-1111-1111-111111111111";
  const params = { CallSid: "CA1", AccountSid: "AC1", CallStatus: "in-progress" };

  async function post(path: string, signedUrl: string | null, callContext?: CallRoutesOptions["callContext"]) {
    const app = await buildServer({
      calls: {
        callContext,
        authToken,
        publicVoiceUrl: base,
        reply: async () => ({ outcome: "ok", text: "" }),
        store: { claim: async () => false, finish: async () => {}, applyTwilioStatus: async () => {} },
      },
    });
    const headers: Record<string, string> = { "content-type": "application/x-www-form-urlencoded" };
    if (signedUrl) headers["x-twilio-signature"] = twilio.getExpectedTwilioSignature(authToken, signedUrl, params);
    const res = await app.inject({ method: "POST", url: path, payload: new URLSearchParams(params).toString(), headers });
    await app.close();
    return res;
  }

  it("returns relay TwiML for a signed request, signed over the URL with its query string", async () => {
    const path = `/twilio/twiml?interactionId=${id}`;
    const res = await post(path, `${base}${path}`);
    expect(res.statusCode).toBe(200);
    expect(res.headers["content-type"]).toContain("text/xml");
    expect(res.body).toContain('<ConversationRelay url="wss://voice.example.com/relay"');
    expect(res.body).toContain('ttsProvider="ElevenLabs" voice="EaBs7G1VibMrNAuz2Na7-v4_turbo"');
    expect(res.body).toContain(`<Parameter name="interactionId" value="${id}"/>`);
  });

  it("greets the tenant by name, and falls back to the basic greeting if the context fails", async () => {
    const path = `/twilio/twiml?interactionId=${id}`;
    const ctx = buildCallContext({ tenant: { id: "t1", name: "Ravi & Co", unit: "1", language: "hinglish" }, landlordName: null, cycles: [], openPromise: null }, new Date());
    expect((await post(path, `${base}${path}`, async () => ctx)).body).toContain('welcomeGreeting="हेलो, क्या मेरी बात रवि जी से हो रही है?" ttsLanguage="hi-IN" ttsProvider="ElevenLabs" voice="EaBs7G1VibMrNAuz2Na7-v4_turbo"');
    expect((await post(path, `${base}${path}`, async () => Promise.reject(new Error("db down")))).body).toContain("AI assistant");
  });

  it("rejects unsigned requests and signatures for another URL", async () => {
    const path = `/twilio/twiml?interactionId=${id}`;
    expect((await post(path, null)).statusCode).toBe(403);
    expect((await post(path, `${base}/twilio/twiml?interactionId=22222222-2222-2222-2222-222222222222`)).statusCode).toBe(403);
  });

  it("hangs up when the interaction ID is missing or malformed", async () => {
    for (const path of ["/twilio/twiml", "/twilio/twiml?interactionId=nope"]) {
      const res = await post(path, `${base}${path}`);
      expect(res.statusCode).toBe(200);
      expect(res.body).toContain("<Hangup/>");
    }
  });
});

describe("unsigned Twilio requests (trial accounts)", () => {
  const base = "https://voice.example.com";
  const id = "11111111-1111-1111-1111-111111111111";
  const callSid = "CA" + "a".repeat(32);

  async function build(verdict: boolean) {
    const verifyCalls: [string, string, string | undefined][] = [];
    const app = await buildServer({
      calls: {
        authToken: "test-auth-token",
        publicVoiceUrl: base,
        reply: async () => ({ outcome: "ok", text: "" }),
        store: { claim: async () => true, finish: async () => {}, applyTwilioStatus: async () => {} },
        verifyUnsignedCall: async (i, s, a) => {
          verifyCalls.push([i, s, a]);
          return verdict;
        },
      },
    });
    await app.ready();
    return { app, verifyCalls };
  }
  const form = new URLSearchParams({ CallSid: callSid, AccountSid: "AC1", CallStatus: "in-progress" }).toString();
  const unsignedTwiml = (app: Awaited<ReturnType<typeof build>>["app"]) =>
    app.inject({ method: "POST", url: `/twilio/twiml?interactionId=${id}`, payload: form, headers: { "content-type": "application/x-www-form-urlencoded" } });

  it("serves TwiML to an unsigned request only after the call is verified", async () => {
    const ok = await build(true);
    const res = await unsignedTwiml(ok.app);
    expect(res.statusCode).toBe(200);
    expect(res.body).toContain("<ConversationRelay");
    expect(ok.verifyCalls).toEqual([[id, callSid, "AC1"]]);
    await ok.app.close();

    const no = await build(false);
    expect((await unsignedTwiml(no.app)).statusCode).toBe(403);
    await no.app.close();
  });

  it("still rejects a request with a bad signature, without consulting the verifier", async () => {
    const { app, verifyCalls } = await build(true);
    const res = await app.inject({ method: "POST", url: `/twilio/twiml?interactionId=${id}`, payload: form, headers: { "content-type": "application/x-www-form-urlencoded", "x-twilio-signature": "bogus" } });
    expect(res.statusCode).toBe(403);
    expect(verifyCalls).toEqual([]);
    await expect(app.injectWS("/relay", { headers: { "x-twilio-signature": "bogus" } })).rejects.toThrow();
    await app.close();
  });

  it("an unsigned relay connection is closed when the call can't be verified", async () => {
    const { app, verifyCalls } = await build(false);
    const ws = await app.injectWS("/relay");
    const closed = new Promise<number>((resolve) => ws.on("close", (code: number) => resolve(code)));
    ws.send(JSON.stringify({ type: "setup", callSid, customParameters: { interactionId: id } }));
    expect(await closed).toBe(1008);
    expect(verifyCalls).toEqual([[id, callSid, undefined]]);
    await app.close();
  });
});

describe("WhatsApp routes", () => {
  const authToken = "test-auth-token";
  const base = "https://voice.example.com";
  const form = (params: Record<string, string>) => new URLSearchParams(params).toString();

  it("checks the signature, answers at once, and hands the message over", async () => {
    const handled: Record<string, string>[] = [];
    const statuses: Record<string, string>[] = [];
    const app = await buildServer({
      whatsapp: { authToken, publicVoiceUrl: base, handle: async (p) => void handled.push(p), applyStatus: async (p) => void statuses.push(p) },
    });
    await app.ready();
    const params = { From: "whatsapp:+919812345678", Body: "hi", MessageSid: "SM1" };
    const post = (url: string, signature: string) =>
      app.inject({ method: "POST", url, payload: form(params), headers: { "content-type": "application/x-www-form-urlencoded", "x-twilio-signature": signature } });

    expect((await post("/twilio/whatsapp", "bogus")).statusCode).toBe(403);
    expect((await post("/twilio/message-status", "bogus")).statusCode).toBe(403);
    expect(handled).toEqual([]);

    const res = await post("/twilio/whatsapp", twilio.getExpectedTwilioSignature(authToken, `${base}/twilio/whatsapp`, params));
    expect(res.statusCode).toBe(200);
    expect(res.body).toBe("<Response/>");
    expect(handled).toEqual([params]);
    expect((await post("/twilio/message-status", twilio.getExpectedTwilioSignature(authToken, `${base}/twilio/message-status`, params))).statusCode).toBe(204);
    expect(statuses).toEqual([params]);
    await app.close();
  });
});

describe("Razorpay webhook route", () => {
  it("accepts only correctly signed bodies and passes the parsed event on", async () => {
    const applied: string[] = [];
    const app = await buildServer({ razorpay: { webhookSecret: "whsec", apply: async (e) => void applied.push(`${e.event}:${e.payment?.id}`) } });
    await app.ready();
    const body = JSON.stringify({
      event: "payment_link.paid",
      payload: { payment_link: { entity: { id: "plink_1", status: "paid", amount_paid: 700000, notes: {} } }, payment: { entity: { id: "pay_1", amount: 700000, status: "captured", method: "upi", created_at: 1765180800 } } },
    });
    const post = (signature: string, payload = body) => app.inject({ method: "POST", url: "/razorpay/webhook", payload, headers: { "content-type": "application/json", "x-razorpay-signature": signature } });
    const sign = (b: string) => createHmac("sha256", "whsec").update(b).digest("hex");

    expect((await post("bogus")).statusCode).toBe(400);
    expect((await post(sign(body), body.replace("700000", "1"))).statusCode).toBe(400); // body changed after signing
    expect(applied).toEqual([]);
    expect((await post(sign(body))).statusCode).toBe(200);
    expect(applied).toEqual(["payment_link.paid:pay_1"]);
    const other = JSON.stringify({ event: "payment.captured", payload: {} });
    expect((await post(sign(other), other)).statusCode).toBe(200); // not ours: acknowledged, ignored
    expect(applied).toHaveLength(1);
    await app.close();
  });
});

describe("call handling routes", () => {
  const authToken = "test-auth-token";
  const base = "https://voice.example.com";
  const ID = "11111111-1111-1111-1111-111111111111";
  const sign = (url: string, params: Record<string, string>) => twilio.getExpectedTwilioSignature(authToken, url, params);
  const form = (params: Record<string, string>) => new URLSearchParams(params).toString();

  async function build(landlordPhone: string | null = "+919800000001") {
    const log: string[] = [];
    const app = await buildServer({
      calls: {
        authToken,
        publicVoiceUrl: base,
        reply: async () => ({ outcome: "ok", text: "" }),
        store: { claim: async () => false, finish: async () => {}, applyTwilioStatus: async () => {} },
        callContext: async () => ({ ...buildCallContext({ tenant: { id: "t1", name: "Ravi Kumar", unit: "2B", language: "hinglish" }, landlordName: "Rajesh Sharma", cycles: [], openPromise: null }, new Date("2026-12-08T06:00:00Z")), inbound: true }),
        handling: {
          twilioNumber: "+14155550100",
          landlordPhone: landlordPhone ?? undefined,
          markVoicemail: async (sid) => (log.push(`voicemail:${sid}`), true),
          hangup: async (sid) => void log.push(`hangup:${sid}`),
          findTenant: async (phone) => (phone === "+919812345678" ? { id: "t1" } : null),
          createInbound: async (t, sid) => (log.push(`inbound:${t}:${sid}`), ID),
          interactionLanguage: async () => "hinglish",
          transferMissed: async (id) => void log.push(`missed:${id}`),
        },
      },
    });
    await app.ready();
    const post = (path: string, params: Record<string, string>, signed = true) =>
      app.inject({ method: "POST", url: path, payload: form(params), headers: { "content-type": "application/x-www-form-urlencoded", ...(signed ? { "x-twilio-signature": sign(`${base}${path}`, params) } : {}) } });
    return { app, log, post };
  }

  it("hangs up on voicemail and fax, not on people", async () => {
    const t = await build();
    expect((await t.post("/twilio/amd", { CallSid: "CA1", AnsweredBy: "machine_start" }, false)).statusCode).toBe(403);
    await t.post("/twilio/amd", { CallSid: "CA1", AnsweredBy: "machine_start" });
    await t.post("/twilio/amd", { CallSid: "CA2", AnsweredBy: "human" });
    await t.post("/twilio/amd", { CallSid: "CA3", AnsweredBy: "unknown" });
    await t.post("/twilio/amd", { CallSid: "CA4", AnsweredBy: "fax" });
    expect(t.log).toEqual(["voicemail:CA1", "hangup:CA1", "voicemail:CA4", "hangup:CA4"]);
    await t.app.close();
  });

  it("puts a transfer through to the landlord, and hangs up on a normal end", async () => {
    const t = await build();
    const transfer = await t.post(`/twilio/relay-end?interactionId=${ID}`, { CallSid: "CA1", HandoffData: JSON.stringify({ reason: "transfer" }) });
    expect(transfer.body).toContain('<Dial timeout="25" callerId="+14155550100" action="https://voice.example.com/twilio/dial-end?interactionId=');
    expect(transfer.body).toContain("<Number>+919800000001</Number>");
    const normal = await t.post(`/twilio/relay-end?interactionId=${ID}`, { CallSid: "CA1", HandoffData: JSON.stringify({ reason: "agent_ended" }) });
    expect(normal.body).toContain("<Hangup/>");
    const noPhone = await build(null);
    expect((await noPhone.post(`/twilio/relay-end?interactionId=${ID}`, { CallSid: "CA1", HandoffData: JSON.stringify({ reason: "transfer" }) })).body).toContain("<Hangup/>");
    expect((await t.post(`/twilio/relay-end?interactionId=${ID}`, { CallSid: "CA1" }, false)).statusCode).toBe(403);
    await t.app.close();
    await noPhone.app.close();
  });

  it("tells the tenant when the landlord didn't answer, and logs it", async () => {
    const t = await build();
    const missed = await t.post(`/twilio/dial-end?interactionId=${ID}`, { CallSid: "CA1", DialCallStatus: "no-answer" });
    expect(missed.body).toContain("मकान मालिक अभी phone नहीं उठा पाए");
    expect(t.log).toEqual([`missed:${ID}`]);
    expect((await t.post(`/twilio/dial-end?interactionId=${ID}`, { CallSid: "CA1", DialCallStatus: "completed" })).body).toContain("<Hangup/>");
    await t.app.close();
  });

  it("answers a known tenant with the agent and an unknown caller with a short message", async () => {
    const t = await build();
    const known = await t.post("/twilio/incoming", { CallSid: "CA9", From: "+919812345678", To: "+14155550100" });
    expect(known.body).toContain("<ConversationRelay");
    expect(known.body).toContain("AI assistant");
    expect(known.body).toContain('action="https://voice.example.com/twilio/relay-end?interactionId=');
    expect(t.log).toEqual(["inbound:t1:CA9"]);
    const unknown = await t.post("/twilio/incoming", { CallSid: "CA8", From: "+919999999999", To: "+14155550100" });
    expect(unknown.body).toContain("only sends rent reminders");
    expect(unknown.body).not.toContain("ConversationRelay");
    expect(t.log).toHaveLength(1);
    expect((await t.post("/twilio/incoming", { CallSid: "CA7", From: "+919812345678" }, false)).statusCode).toBe(403);
    await t.app.close();
  });
});

describe("error handler", () => {
  it("answers 500 without the error's details", async () => {
    const app = await buildServer({
      whatsapp: {
        authToken: "t",
        publicVoiceUrl: "https://voice.example.com",
        handle: async () => {},
        applyStatus: async () => {
          throw new Error("interactions update: 42501 secret detail");
        },
      },
    });
    await app.ready();
    const params = { MessageSid: "SM1", MessageStatus: "delivered" };
    const res = await app.inject({
      method: "POST",
      url: "/twilio/message-status",
      payload: new URLSearchParams(params).toString(),
      headers: { "content-type": "application/x-www-form-urlencoded", "x-twilio-signature": twilio.getExpectedTwilioSignature("t", "https://voice.example.com/twilio/message-status", params) },
    });
    expect(res.statusCode).toBe(500);
    expect(res.body).toBe(JSON.stringify({ error: "Internal error" }));
    await app.close();
  });
});
