import { describe, expect, it } from "vitest";
import twilio from "twilio";
import { runServiceChecks } from "./health.ts";
import { buildServer } from "./server.ts";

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
