import { describe, expect, it } from "vitest";
import { formatDate, formatMonth, istToday, monthStart } from "./dates.ts";
import { formatINR } from "./money.ts";
import { normalizePhone, parseTenantForm } from "./tenant.ts";

describe("normalizePhone", () => {
  it.each([
    ["98765 43210", "+919876543210"],
    ["098765-43210", "+919876543210"],
    ["+91 98765 43210", "+919876543210"],
    ["919876543210", "+919876543210"],
    ["(987) 654-3210", "+919876543210"],
    ["+1 415 555 0123", "+14155550123"],
    ["+44 7700 900123", "+447700900123"],
  ])("%s → %s", (input, expected) => {
    expect(normalizePhone(input)).toBe(expected);
  });

  it.each([
    "",
    "12345",
    "5876543210", // Indian numbers must be mobiles (6–9)
    "+91 22 2345 6789", // Indian landline
    "4155550123x",
    "+0123456789",
    "98765 4321", // 9 digits
  ])("rejects %j", (input) => {
    expect(normalizePhone(input)).toBeNull();
  });
});

const valid = {
  name: "  Ravi Kumar ",
  phone: "98765 43210",
  unit: "Flat 302",
  rent: "12,500",
  due_day: "5",
  language: "hinglish",
  move_in_date: "",
  notes: "",
};

describe("parseTenantForm", () => {
  it("maps a valid form to database columns", () => {
    expect(parseTenantForm(valid)).toEqual({
      ok: true,
      data: {
        name: "Ravi Kumar",
        phone: "+919876543210",
        unit: "Flat 302",
        monthly_rent_paise: 1_250_000,
        due_day: 5,
        language: "hinglish",
        move_in_date: null,
        notes: null,
      },
    });
  });

  it("keeps optional fields when given", () => {
    const result = parseTenantForm({ ...valid, move_in_date: "2026-01-15", notes: " Pays by UPI " });
    expect(result.ok && result.data).toMatchObject({ move_in_date: "2026-01-15", notes: "Pays by UPI" });
  });

  it.each([
    ["name", { name: "   " }, "Enter the tenant's name"],
    ["phone", { phone: "123" }, "Enter a valid mobile number, e.g. 98765 43210"],
    ["unit", { unit: "" }, "Enter the flat or unit"],
    ["rent", { rent: "0" }, "Enter the rent in rupees"],
    ["rent", { rent: "" }, "Enter the rent in rupees"],
    ["rent", { rent: "12500.50" }, "Enter whole rupees"],
    ["rent", { rent: "abc" }, "Enter the rent in rupees"],
    ["rent", { rent: "2000000" }, "Rent can't be more than ₹10,00,000"],
    ["due_day", { due_day: "32" }, "Choose a due day"],
    ["due_day", { due_day: "0" }, "Choose a due day"],
    ["language", { language: "fr" }, "Choose a language"],
    ["move_in_date", { move_in_date: "15/01/2026" }, "Enter a valid date"],
    ["notes", { notes: "x".repeat(1001) }, "Keep notes under 1,000 characters"],
  ])("reports a %s error", (field, override, message) => {
    const result = parseTenantForm({ ...valid, ...override });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors[field as keyof typeof result.errors]).toBe(message);
  });

  it("reports every invalid field at once", () => {
    const result = parseTenantForm({});
    expect(result.ok).toBe(false);
    if (!result.ok) expect(Object.keys(result.errors).sort()).toEqual(["due_day", "language", "name", "phone", "rent", "unit"]);
  });
});

describe("dates", () => {
  it("uses the IST date, not UTC", () => {
    // 20:00 UTC on 31 March is 01:30 IST on 1 April.
    expect(istToday(new Date("2026-03-31T20:00:00Z"))).toBe("2026-04-01");
    expect(monthStart("2026-04-17")).toBe("2026-04-01");
  });

  it("formats dates and months", () => {
    expect(formatDate("2026-03-05")).toBe("5 Mar 2026");
    expect(formatMonth("2026-03-01")).toBe("March 2026");
  });
});

describe("formatINR", () => {
  it.each([
    [1_250_000, "₹12,500"],
    [12_500_000, "₹1,25,000"],
    [100_000_000, "₹10,00,000"],
    [1_250_050, "₹12,500.50"],
    [0, "₹0"],
  ])("%d paise → %s", (paise, expected) => {
    expect(formatINR(paise)).toBe(expected);
  });
});
