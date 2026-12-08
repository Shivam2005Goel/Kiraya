import { describe, expect, it } from "vitest";
import { findRecordingSid, streamRecording } from "./recordings.ts";

const CA = "CA" + "a".repeat(32);
const RE = "RE" + "b".repeat(32);
const creds = (fetchFn: typeof fetch) => ({ accountSid: "AC" + "0".repeat(32), authToken: "tok", fetchFn });

describe("recordings", () => {
  it("finds the completed recording for a call, with basic auth", async () => {
    let seen: { url: string; auth: string | null } | undefined;
    const fetchFn = (async (url: string, init: RequestInit) => {
      seen = { url, auth: new Headers(init.headers).get("authorization") };
      return Response.json({ recordings: [{ sid: "RE" + "c".repeat(32), status: "processing" }, { sid: RE, status: "completed" }] });
    }) as unknown as typeof fetch;
    expect(await findRecordingSid(creds(fetchFn), CA)).toBe(RE);
    expect(seen!.url).toContain(`/Recordings.json?CallSid=${CA}`);
    expect(seen!.auth).toBe(`Basic ${Buffer.from(`AC${"0".repeat(32)}:tok`).toString("base64")}`);
    expect(await findRecordingSid(creds(fetchFn), "CA../../x")).toBeNull();
  });

  it("streams the MP3 privately and passes Range through", async () => {
    let range: string | null = null;
    const fetchFn = (async (_url: string, init: RequestInit) => {
      range = new Headers(init.headers).get("range");
      return new Response("mp3", { status: 206, headers: { "content-range": "bytes 0-2/10", "content-length": "3" } });
    }) as unknown as typeof fetch;
    const res = await streamRecording(creds(fetchFn), RE, "bytes=0-2");
    expect(range).toBe("bytes=0-2");
    expect(res.status).toBe(206);
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(res.headers.get("content-range")).toBe("bytes 0-2/10");
    expect(await res.text()).toBe("mp3");
  });

  it("404s on a bad SID or a Twilio error, without exposing Twilio's reply", async () => {
    const fail = (async () => new Response("secret details", { status: 401 })) as unknown as typeof fetch;
    expect((await streamRecording(creds(fail), RE, null)).status).toBe(404);
    expect((await streamRecording(creds(fail), "nope", null)).status).toBe(404);
  });
});
