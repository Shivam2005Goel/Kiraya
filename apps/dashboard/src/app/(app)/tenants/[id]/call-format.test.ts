import { describe, expect, it } from "vitest";
import { callDuration, callOutcomes, callWhen } from "./call-format.ts";

describe("call display", () => {
  it("formats time in IST and duration", () => {
    expect(callWhen({ started_at: "2026-12-08T06:12:00Z", created_at: "x" })).toMatch(/8 Dec.*11:42/);
    expect(callDuration({ started_at: "2026-12-08T06:12:00Z", ended_at: "2026-12-08T06:14:05Z" })).toBe("2:05");
    expect(callDuration({ started_at: null, ended_at: null })).toBeNull();
  });

  it("lists outcomes from the call's rows", () => {
    expect(
      callOutcomes({
        promises: [
          { amount_paise: 700000, promised_date: "2026-12-11", status: "open" },
          { amount_paise: 700000, promised_date: "2026-12-10", status: "cancelled" },
        ],
        issues: [
          { kind: "payment_claim", description: "x" },
          { kind: "maintenance", description: "Tap" },
          { kind: "other", description: "Asked on a call not to be called again. Contact paused." },
        ],
      }),
    ).toEqual(["Promised ₹7,000 by 11 Dec 2026", "Promised ₹7,000 by 10 Dec 2026 (cancelled)", "Says paid", "Repair", "Contact paused"]);
  });
});
