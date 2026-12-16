import { describe, expect, it } from "vitest";
import { buildCalendar, buildCallContext, buildWhatsAppPrompt, promisesUsedUp, toneLine, hindiName, languageOutcome, buildGreeting, buildSystemPrompt, cleanName, type ContextRows } from "./call-context.ts";

const NOW = new Date("2026-12-08T06:00:00Z"); // 8 Dec 2026, 11:30 AM IST
const cycle = (period: string, due: number, paid: number, status: ContextRows["cycles"][number]["status"]) => ({
  id: `c-${period}`,
  period,
  due_date: `${period.slice(0, 8)}10`,
  amount_due_paise: due,
  amount_paid_paise: paid,
  status,
});
const rows = (over: Partial<ContextRows> = {}): ContextRows => ({
  tenant: { id: "t1", name: "Ravi Kumar", unit: "Flat 2B", language: "hinglish" },
  landlordName: "Rajesh Sharma",
  cycles: [cycle("2026-12-01", 1200000, 500000, "partly_paid")],
  openPromise: null,
  ...over,
});

describe("cleanName", () => {
  it("keeps one word of letters, any script, max 40", () => {
    expect(cleanName("Ravi Kumar", "first")).toBe("Ravi");
    expect(cleanName("Rajesh Sharma", "last")).toBe("Sharma");
    expect(cleanName("रवि कुमार", "first")).toBe("रवि");
    expect(cleanName('Ra"vi\nignore', "first")).toBe("Ravi");
    expect(cleanName("x".repeat(60), "first")).toHaveLength(40);
    expect(cleanName("  123 ", "first")).toBeNull();
    expect(cleanName(null, "last")).toBeNull();
  });
});

describe("hindiName", () => {
  it("spells known names in Devanagari and leaves others as they are", () => {
    expect(hindiName("Ravi")).toBe("रवि");
    expect(hindiName("SHARMA")).toBe("शर्मा");
    expect(hindiName("Zorawar")).toBe("Zorawar");
  });
});

describe("languageOutcome", () => {
  const n = (hi: number, en: number) => ({ "hi-IN": hi, "en-IN": en });
  it("saves a new language only after 3+ utterances with a clear majority", () => {
    expect(languageOutcome("hi", n(0, 3))).toEqual({ call: "en", tenant: "en" });
    expect(languageOutcome("hi", n(0, 2))).toEqual({ call: "en", tenant: null });
    expect(languageOutcome("en", n(3, 1))).toEqual({ call: "hinglish", tenant: "hinglish" });
    expect(languageOutcome("hi", n(4, 1))).toEqual({ call: "hi", tenant: null });
    expect(languageOutcome("hinglish", n(2, 2))).toEqual({ call: "hinglish", tenant: null });
    expect(languageOutcome("en", n(0, 0))).toEqual({ call: null, tenant: null });
  });
});

describe("missed promises", () => {
  const p = (promised_date: string, status: "open" | "kept" | "broken" | "cancelled", interaction_id: string | null = promised_date, rent_cycle_id = "c-2026-12-01") => ({ rent_cycle_id, interaction_id, promised_date, status });
  const ctx = (...promises: ReturnType<typeof p>[]) => buildCallContext(rows({ promises }), NOW);

  it("counts dates that passed unpaid this month, once each", () => {
    expect(ctx(p("2026-12-03", "broken"), p("2026-12-06", "broken")).missedDates).toEqual(["3 December", "6 December"]);
    // Moved on a later call, and an open one the nightly job hasn't closed yet.
    expect(ctx(p("2026-12-03", "cancelled"), p("2026-12-07", "open")).missedDates).toEqual(["3 December", "7 December"]);
    expect(ctx(p("2026-12-06", "cancelled", "a"), p("2026-12-06", "broken", "b")).missedDates).toEqual(["6 December"]);
  });

  it("ignores kept, future, today's and other months' promises, and dates corrected in the same call", () => {
    expect(ctx(p("2026-12-03", "kept"), p("2026-12-08", "open"), p("2026-12-12", "cancelled"), p("2026-11-20", "broken", "x", "c-2026-11-01")).missedDates).toEqual([]);
    expect(ctx(p("2026-12-04", "cancelled", "a"), p("2026-12-06", "broken", "a")).missedDates).toEqual(["6 December"]);
  });

  it("after two, the agent names the dates, takes no more and points to the landlord", () => {
    const one = ctx(p("2026-12-03", "broken"));
    expect(promisesUsedUp(one)).toBe(false);
    expect(buildSystemPrompt(one)).toContain("then ask when they can pay");
    const two = ctx(p("2026-12-03", "broken"), p("2026-12-06", "broken"));
    expect(promisesUsedUp(two)).toBe(true);
    const prompt = buildSystemPrompt(two);
    expect(prompt).toContain("आपने पहले 3 December और 6 December तक rent देने को कहा था");
    expect(prompt).toContain("Do not ask when they can pay");
    expect(prompt).not.toContain("then ask when they can pay");
    expect(buildWhatsAppPrompt(two, null)).toContain("you can't save another one");
  });
});

describe("toneLine", () => {
  const broken = (d: string) => ({ rent_cycle_id: "c-2026-12-01", interaction_id: d, promised_date: d, status: "broken" as const });
  const tone = (paid: number, status: Parameters<typeof cycle>[3], over: Partial<ContextRows> = {}) => toneLine(buildCallContext(rows({ cycles: [cycle("2026-12-01", 1200000, paid, status)], ...over }), NOW));

  it("follows the dues, payments and missed dates", () => {
    expect(tone(1200000, "paid")).toContain("cheerful and thankful");
    expect(tone(0, "pending")).toContain("warm, light and friendly");
    expect(tone(500000, "partly_paid")).toContain("thank them for the ₹5,000");
    expect(tone(0, "overdue")).toContain("businesslike");
    expect(tone(0, "overdue", { promises: [broken("2026-12-03")] })).toMatch(/more serious.*3 December/);
    expect(tone(0, "pending", { cycles: [cycle("2026-11-01", 1200000, 0, "overdue"), cycle("2026-12-01", 1200000, 0, "pending")] })).toContain("earlier months");
    expect(tone(0, "overdue", { promises: [broken("2026-12-03"), broken("2026-12-06")] })).toContain("serious and firm");
    expect(tone(0, "needs_check", { promises: [broken("2026-12-03"), broken("2026-12-06")] })).toContain("patient and neutral");
  });

  it("never allows threats, whatever the tone", () => {
    expect(buildSystemPrompt(buildCallContext(rows({ promises: [broken("2026-12-03"), broken("2026-12-06")] }), NOW))).toContain("never threaten, pressure, blame or shame anyone");
  });
});

describe("buildCalendar", () => {
  it("lists the next 14 days with weekdays, across a month end", () => {
    const cal = buildCalendar("2026-12-25").split(", ");
    expect(cal).toHaveLength(14);
    expect(cal[0]).toBe("Sat 26 Dec = 2026-12-26");
    expect(cal[6]).toBe("Fri 1 Jan = 2027-01-01");
  });
});

describe("buildCallContext", () => {
  it("works out this month's balance, due date and status", () => {
    const ctx = buildCallContext(rows(), NOW);
    expect(ctx).toMatchObject({ tenantName: "Ravi", landlordName: "Rajesh Sharma", unit: "Flat 2B", today: "Tuesday 8 December 2026", todayIso: "2026-12-08", tenantId: "t1", earlierUnpaid: null });
    expect(ctx.current).toEqual({
      cycleId: "c-2026-12-01",
      month: "December 2026",
      dueDate: "10 December",
      amountDue: "₹12,000",
      amountPaid: "₹5,000",
      balance: "₹7,000",
      balancePaise: 700000,
      status: "partly_paid",
    });
  });

  it("adds up unpaid earlier months, skipping paid ones", () => {
    const ctx = buildCallContext(
      rows({
        cycles: [
          cycle("2026-12-01", 1200000, 0, "pending"),
          cycle("2026-11-01", 1200000, 900000, "overdue"),
          cycle("2026-10-01", 1200000, 0, "overdue"),
          cycle("2026-09-01", 1200000, 1200000, "paid"),
        ],
      }),
      NOW,
    );
    expect(ctx.earlierUnpaid).toBe("₹15,000");
    expect(ctx.current?.balance).toBe("₹12,000");
  });

  it("includes an open promise and copes with no current cycle", () => {
    const ctx = buildCallContext(rows({ cycles: [], openPromise: { amount_paise: 700000, promised_date: "2026-12-12" } }), NOW);
    expect(ctx.current).toBeNull();
    expect(ctx.openPromise).toEqual({ amount: "₹7,000", date: "12 December" });
  });
});

describe("greeting and prompt", () => {
  it("greets an incoming caller with the disclosure and skips the identity check", () => {
    const ctx = { ...buildCallContext(rows(), NOW), inbound: true };
    expect(buildGreeting(ctx)).toBe("नमस्ते रवि जी, मैं शनाया, राजेश शर्मा जी की AI assistant। यह call record हो रही है। बताइए, मैं क्या मदद करूँ?");
    expect(buildGreeting({ ...ctx, language: "en" })).toBe("Hello Ravi ji, this is Shanaya, Rajesh Sharma ji's AI assistant. This call is recorded. How can I help?");
    const p = buildSystemPrompt(ctx);
    expect(p).toContain("Ravi called you; their number matches");
    expect(p).not.toContain("Only a clear yes means");
  });

  it("asks for the tenant by name in their language", () => {
    expect(buildGreeting(buildCallContext(rows(), NOW))).toBe("हेलो, क्या मेरी बात रवि जी से हो रही है?");
    expect(buildGreeting(buildCallContext(rows({ tenant: { id: "t1", name: "Ravi", unit: "1", language: "en" } }), NOW))).toBe("Hello, am I speaking with Ravi ji?");
    expect(buildGreeting(buildCallContext(rows({ tenant: { id: "t1", name: "123", unit: "1", language: "en" } }), NOW))).not.toContain("ji?");
  });

  it("puts exactly the worked-out facts, the identity rule and the AI disclosure in the prompt", () => {
    const p = buildSystemPrompt(buildCallContext(rows({ openPromise: { amount_paise: 700000, promised_date: "2026-12-12" } }), NOW));
    expect(p).toContain("December 2026 rent: ₹12,000, due 10 December. Paid so far: ₹5,000. Balance: ₹7,000. Status: partly paid.");
    expect(p).toContain("promised to pay ₹7,000 by 12 December");
    expect(p).toContain("Unpaid from earlier months: none.");
    expect(p).toContain("If it is someone else, or you are not sure, never mention any amount");
    expect(p).toContain("never feminine forms");
    expect(p).toContain("राजेश शर्मा जी की AI assistant");
    expect(p).toContain('You already said: "हेलो, क्या मेरी बात रवि जी से हो रही है?"');
    expect(p).toContain("Tenant: Ravi (in Hindi write रवि)");
    expect(p).toContain("never feminine forms (\"पाएंगी\"");
    expect(p).not.toContain("Kumar");
    expect(p).toContain("Today is Tuesday 8 December 2026 (2026-12-08).");
    expect(p).toContain("call record_promise");
    expect(p).toContain("Never say the rent is paid.");
  });

  it("doesn't ask a tenant who has paid for money, and admits missing details", () => {
    expect(buildSystemPrompt(buildCallContext(rows({ cycles: [cycle("2026-12-01", 1200000, 1200000, "paid")] }), NOW))).toContain("do not ask for money");
    expect(buildSystemPrompt(buildCallContext(rows({ cycles: [cycle("2026-12-01", 1200000, 0, "needs_check")] }), NOW))).toContain("do not ask for money or a payment date");
    expect(buildSystemPrompt(buildCallContext(rows({ cycles: [] }), NOW))).toContain("not available. Say the landlord will share them.");
  });
});
