import { describe, expect, it } from "vitest";
import { createUnsignedCallVerifier } from "./call-verify.ts";
import type { Db } from "./db.ts";
import type { TwilioClient } from "./twilio.ts";

const ID = "11111111-1111-1111-1111-111111111111";
const SID = "CA" + "b".repeat(32);
const ACCOUNT = "AC" + "c".repeat(32);

function fakes(row: { channel: string; status: string; twilio_sid: string | null } | null, call: { accountSid: string; status: string } | Error) {
  const db = {
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: row, error: null }) }) }) }),
  } as unknown as Db;
  const twilio = {
    calls: () => ({
      fetch: async () => {
        if (call instanceof Error) throw call;
        return call;
      },
    }),
  } as unknown as TwilioClient;
  return createUnsignedCallVerifier({ db, twilio, accountSid: ACCOUNT });
}

const queued = { channel: "call", status: "queued", twilio_sid: SID };
const live = { accountSid: ACCOUNT, status: "in-progress" };

describe("createUnsignedCallVerifier", () => {
  it("accepts a live call we placed", async () => {
    expect(await fakes(queued, live)(ID, SID, ACCOUNT)).toBe(true);
    expect(await fakes(queued, live)(ID, SID)).toBe(true); // relay setup has no AccountSid
  });

  it("rejects anything that doesn't match", async () => {
    expect(await fakes(queued, live)(ID, SID, "AC-other")).toBe(false);
    expect(await fakes(queued, live)("not-a-uuid", SID)).toBe(false);
    expect(await fakes(queued, live)(ID, "CA-bad")).toBe(false);
    expect(await fakes(null, live)(ID, SID)).toBe(false);
    expect(await fakes({ ...queued, status: "in_progress" }, live)(ID, SID)).toBe(false); // already claimed
    expect(await fakes({ ...queued, twilio_sid: null }, live)(ID, SID)).toBe(false);
    expect(await fakes({ ...queued, twilio_sid: "CA" + "d".repeat(32) }, live)(ID, SID)).toBe(false);
    expect(await fakes(queued, { ...live, status: "completed" })(ID, SID)).toBe(false);
    expect(await fakes(queued, { ...live, accountSid: "AC-other" })(ID, SID)).toBe(false);
    expect(await fakes(queued, new Error("404"))(ID, SID)).toBe(false);
  });

  it("after setup (transfer callbacks), accepts a connected call but still needs the same SID and a live call", async () => {
    const connectedRow = { ...queued, status: "completed" };
    expect(await fakes(connectedRow, live)(ID, SID, ACCOUNT, true)).toBe(true);
    expect(await fakes(connectedRow, live)(ID, SID, ACCOUNT)).toBe(false);
    expect(await fakes({ ...connectedRow, twilio_sid: "CA" + "d".repeat(32) }, live)(ID, SID, ACCOUNT, true)).toBe(false);
    expect(await fakes(connectedRow, { ...live, status: "completed" })(ID, SID, ACCOUNT, true)).toBe(false);
  });
});
