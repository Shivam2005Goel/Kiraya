import { z } from "zod";
import type { Enums, TablesInsert } from "./database.types.ts";

export const TENANT_LANGUAGES = ["hinglish", "hi", "en"] as const satisfies readonly Enums<"tenant_language">[];

export const TENANT_LANGUAGE_LABELS: Record<Enums<"tenant_language">, string> = {
  hinglish: "Hinglish",
  hi: "Hindi",
  en: "English",
};

const E164 = /^\+[1-9]\d{6,14}$/;
const INDIAN_MOBILE = /^[6-9]\d{9}$/;

/**
 * Normalises a phone number to E.164, or returns null if it isn't valid.
 * Indian mobiles can be typed without a country code ("98765 43210", "098765-43210");
 * other countries need a leading "+". Indian (+91) numbers must be mobiles, since
 * WhatsApp and calls go to mobiles.
 */
export function normalizePhone(input: string): string | null {
  const compact = input.trim().replace(/[\s\-().]/g, "");
  if (compact === "") return null;

  let e164: string;
  if (compact.startsWith("+")) {
    e164 = compact;
  } else if (/^\d+$/.test(compact)) {
    if (compact.length === 10) e164 = `+91${compact}`;
    else if (compact.length === 11 && compact.startsWith("0")) e164 = `+91${compact.slice(1)}`;
    else if (compact.length === 12 && compact.startsWith("91")) e164 = `+${compact}`;
    else return null;
  } else {
    return null;
  }

  if (!E164.test(e164)) return null;
  if (e164.startsWith("+91") && !INDIAN_MOBILE.test(e164.slice(3))) return null;
  return e164;
}

const toNumber = (v: unknown) => (typeof v === "string" ? Number(v.replace(/[,\s₹]/g, "")) : v);
const emptyToUndefined = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);

/** Validates the tenant form (string values from FormData) and maps it to database columns. */
export const tenantInputSchema = z
  .object({
    name: z.string().trim().min(1, "Enter the tenant's name").max(80, "Keep the name under 80 characters"),
    phone: z.string().transform((value, ctx) => {
      const phone = normalizePhone(value);
      if (!phone) {
        ctx.addIssue({ code: "custom", message: "Enter a valid mobile number, e.g. 98765 43210" });
        return z.NEVER;
      }
      return phone;
    }),
    unit: z.string().trim().min(1, "Enter the flat or unit").max(40, "Keep the unit under 40 characters"),
    rent: z.preprocess(
      toNumber,
      z
        .number({ error: "Enter the rent in rupees" })
        .int("Enter whole rupees")
        .min(1, "Enter the rent in rupees")
        .max(1_000_000, "Rent can't be more than ₹10,00,000"),
    ),
    due_day: z.preprocess(
      toNumber,
      z.number({ error: "Choose a due day" }).int().min(1, "Choose a due day").max(31, "Choose a due day"),
    ),
    language: z.enum(TENANT_LANGUAGES, { error: "Choose a language" }),
    move_in_date: z.preprocess(emptyToUndefined, z.iso.date("Enter a valid date").optional()),
    notes: z.preprocess(emptyToUndefined, z.string().trim().max(1000, "Keep notes under 1,000 characters").optional()),
  })
  .transform(
    (v) =>
      ({
        name: v.name,
        phone: v.phone,
        unit: v.unit,
        monthly_rent_paise: v.rent * 100,
        due_day: v.due_day,
        language: v.language,
        move_in_date: v.move_in_date ?? null,
        notes: v.notes ?? null,
      }) satisfies TablesInsert<"tenants">,
  );

export type TenantInput = z.output<typeof tenantInputSchema>;
export type TenantFormValues = z.input<typeof tenantInputSchema>;
export type TenantFieldErrors = Partial<Record<keyof TenantFormValues, string>>;

/** Parses form values; returns the database row or the first error per field. */
export function parseTenantForm(
  values: Record<string, unknown>,
): { ok: true; data: TenantInput } | { ok: false; errors: TenantFieldErrors } {
  const result = tenantInputSchema.safeParse(values);
  if (result.success) return { ok: true, data: result.data };

  const errors: TenantFieldErrors = {};
  for (const issue of result.error.issues) {
    const field = issue.path[0] as keyof TenantFormValues | undefined;
    if (field && !errors[field]) errors[field] = issue.message;
  }
  return { ok: false, errors };
}
