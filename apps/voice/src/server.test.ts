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
    expect(res.body).toContain('ttsProvider="Google" voice="en-IN-Chirp3-HD-Aoede"');
    expect(res.body).toContain(`<Parameter name="interactionId" value="${id}"/>`);
  });

  it("greets the tenant by name, and falls back to the basic greeting if the context fails", async () => {
    const path = `/twilio/twiml?interactionId=${id}`;
    const ctx = buildCallContext({ tenant: { id: "t1", name: "Ravi & Co", unit: "1", language: "hinglish" }, landlordName: null, cycles: [], openPromise: null }, new Date());
    expect((await post(path, `${base}${path}`, async () => ctx)).body).toContain('welcomeGreeting="हेलो, क्या मेरी बात रवि जी से हो रही है?" ttsLanguage="hi-IN" ttsProvider="Google" voice="hi-IN-Chirp3-HD-Aoede"');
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
