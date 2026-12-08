import { describe, expect, it } from "vitest";
import { buildReminder, reminderKind, sendWhatsApp, whatsappErrorReason } from "./index.ts";

const cycle = (due_date: string, balancePaise = 700000, status = "pending") => ({ due_date, balancePaise, status });
const facts = { tenantName: "Ravi", landlordName: "Sharma", unit: "Flat 2B", month: "December", balance: "₹7,000", dueDate: "10 December" };

describe("reminderKind", () => {
  it("picks the reminder for the day, or none", () => {
    expect(reminderKind(cycle("2026-12-10"), null, "2026-12-08")).toBe("before_due");
    expect(reminderKind(cycle("2026-12-10"), null, "2026-12-10")).toBe("due_today");
    expect(reminderKind(cycle("2026-12-10", 700000, "overdue"), null, "2026-12-12")).toBe("overdue");
    expect(reminderKind(cycle("2026-12-10", 700000, "overdue"), { status: "broken" }, "2026-12-12")).toBe("promise_followup");
    for (const status of ["paid", "needs_check", "promised"]) expect(reminderKind(cycle("2026-12-10", 700000, status), null, "2026-12-12")).toBeNull();
    expect(reminderKind(cycle("2026-12-10", 0, "partly_paid"), null, "2026-12-12")).toBeNull();
  });
});

describe("buildReminder", () => {
  it("writes Hindi in Devanagari with exact amounts, the AI signature and STOP", () => {
    expect(buildReminder("overdue", facts, "hi")).toBe(
      "नमस्ते रवि जी, Flat 2B का December का rent ₹7,000 अभी बाकी है (due 10 December)। कृपया जल्दी भेज दीजिए। अगर आप भेज चुके हैं या थोड़ा time चाहिए, तो यहीं reply करें।\n\n— Kiran, शर्मा जी की AI assistant (Kiraya)\nमैसेज बंद करने के लिए STOP लिखें।",
    );
  });

  it("writes English, and every kind carries the facts and signature", () => {
    expect(buildReminder("due_today", facts, "en")).toContain("Hello Ravi ji, the December rent of ₹7,000 for Flat 2B is due today.");
    const followup = buildReminder("promise_followup", { ...facts, promise: { amount: "₹7,000", date: "8 December" } }, "en");
    expect(followup).toContain("you had said you would pay ₹7,000 by 8 December");
    for (const lang of ["hi", "en"] as const)
      for (const kind of ["before_due", "due_today", "overdue", "promise_followup"] as const) {
        const text = buildReminder(kind, { ...facts, tenantName: null, landlordName: null }, lang);
        expect(text).toContain("₹7,000");
        expect(text).toContain("AI assistant (Kiraya)");
        expect(text).toContain("STOP");
      }
  });
});

describe("sendWhatsApp", () => {
  const creds = (fetchFn: typeof fetch) => ({ accountSid: "AC1", authToken: "tok", from: "whatsapp:+14155238886", fetchFn });

  it("posts the message form with basic auth and returns the SID", async () => {
    let seen: { url: string; body: string; auth: string | null } | undefined;
    const fetchFn = (async (url: string, init: RequestInit) => {
      seen = { url, body: String(init.body), auth: new Headers(init.headers).get("authorization") };
      return Response.json({ sid: "SM1" }, { status: 201 });
    }) as unknown as typeof fetch;
    expect(await sendWhatsApp(creds(fetchFn), { to: "+919812345678", body: "नमस्ते", statusCallback: "https://v/twilio/message-status" })).toEqual({ ok: true, sid: "SM1" });
    expect(seen!.url).toBe("https://api.twilio.com/2010-04-01/Accounts/AC1/Messages.json");
    const form = new URLSearchParams(seen!.body);
    expect([form.get("From"), form.get("To"), form.get("Body"), form.get("StatusCallback")]).toEqual(["whatsapp:+14155238886", "whatsapp:+919812345678", "नमस्ते", "https://v/twilio/message-status"]);
    expect(seen!.auth).toBe(`Basic ${btoa("AC1:tok")}`);
  });

  it("turns Twilio errors into plain reasons", async () => {
    const fail = (async () => Response.json({ code: 63016, message: "outside window" }, { status: 400 })) as unknown as typeof fetch;
    expect(await sendWhatsApp(creds(fail), { to: "+919812345678", body: "x" })).toEqual({ ok: false, code: 63016, reason: whatsappErrorReason(63016) });
    expect(whatsappErrorReason(63015)).toContain("hasn't joined");
    const down = (async () => Promise.reject(new Error("net"))) as unknown as typeof fetch;
    expect((await sendWhatsApp(creds(down), { to: "+91", body: "x" })).ok).toBe(false);
  });
});
