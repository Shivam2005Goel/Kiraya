import { z } from "zod";

const e164 = z.string().regex(/^\+[1-9]\d{6,14}$/, "must be E.164, e.g. +14155550123");

/** Env vars the voice server needs. Everything here is server-only. */
export const voiceEnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().positive().default(8080),
  HOST: z.string().default("0.0.0.0"),

  NEXT_PUBLIC_SUPABASE_URL: z.url(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1),

  TWILIO_ACCOUNT_SID: z.string().regex(/^AC[0-9a-fA-F]{32}$/, "must start with AC"),
  TWILIO_AUTH_TOKEN: z.string().min(1),
  TWILIO_PHONE_NUMBER: e164,
  TWILIO_WHATSAPP_FROM: z.string().regex(/^whatsapp:\+[1-9]\d{6,14}$/, "must look like whatsapp:+14155238886"),

  GEMINI_API_KEY: z.string().min(1),
  GEMINI_MODEL: z.string().min(1).default("gemini-3.5-flash-lite"),

  RAZORPAY_KEY_ID: z.string().min(1).optional(), // payments stay off until set (specs/11-payments.md)
  RAZORPAY_KEY_SECRET: z.string().min(1).optional(), // payments stay off until set (specs/11-payments.md)
  RAZORPAY_WEBHOOK_SECRET: z.string().min(1).optional(), // payments stay off until set (specs/11-payments.md)

  PUBLIC_VOICE_URL: z.url(),
  DASHBOARD_URL: z.url(),
  LANDLORD_PHONE: e164.optional(), // transfers to the landlord are off without it (specs/14-call-handling.md)
  // Reminder ladder timer (specs/12-scheduler.md). Defaults to on only in production.
  SCHEDULER: z.enum(["on", "off"]).optional(),
  TZ_DEFAULT: z.string().default("Asia/Kolkata"),
});

export type VoiceEnv = z.infer<typeof voiceEnvSchema>;

/** Env vars the dashboard needs on the server. */
export const dashboardEnvSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.url(),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().min(1),
  DASHBOARD_URL: z.url().default("http://localhost:3000"), // links in password-reset emails
  // Server-only: the dashboard streams call recordings from Twilio (specs/09-call-records.md).
  TWILIO_ACCOUNT_SID: voiceEnvSchema.shape.TWILIO_ACCOUNT_SID,
  TWILIO_AUTH_TOKEN: voiceEnvSchema.shape.TWILIO_AUTH_TOKEN,
  // The Send reminder button sends WhatsApp messages; statuses come back to the voice server (specs/10-whatsapp.md).
  TWILIO_WHATSAPP_FROM: voiceEnvSchema.shape.TWILIO_WHATSAPP_FROM,
  PUBLIC_VOICE_URL: voiceEnvSchema.shape.PUBLIC_VOICE_URL,
  // Payment links from the dashboard (specs/11-payments.md). Optional: without them, links are off.
  RAZORPAY_KEY_ID: voiceEnvSchema.shape.RAZORPAY_KEY_ID,
  RAZORPAY_KEY_SECRET: voiceEnvSchema.shape.RAZORPAY_KEY_SECRET,
});

export type DashboardEnv = z.infer<typeof dashboardEnvSchema>;

export class EnvError extends Error {
  constructor(public readonly problems: string[]) {
    super(
      `Missing or invalid env vars:\n${problems.map((p) => `  - ${p}`).join("\n")}\n` +
        "Copy .env.example to .env.local at the repo root and fill them in.",
    );
    this.name = "EnvError";
  }
}

/**
 * Validates env vars against a schema. Empty strings count as missing.
 * Error messages name the var and the problem but never include its value.
 */
export function parseEnv<S extends z.ZodType>(
  schema: S,
  source: Record<string, string | undefined> = process.env,
): z.infer<S> {
  const cleaned: Record<string, string> = {};
  for (const [key, value] of Object.entries(source)) {
    if (value !== undefined && value.trim() !== "") cleaned[key] = value.trim();
  }

  const result = schema.safeParse(cleaned);
  if (result.success) return result.data;

  const problems = result.error.issues.map((issue) => {
    const name = issue.path.join(".");
    const missing = cleaned[name] === undefined;
    return missing ? `${name}: missing` : `${name}: invalid (${safeReason(issue)})`;
  });
  throw new EnvError([...new Set(problems)]);
}

/** Only pass through our own regex hints or the issue code, never a received value. */
function safeReason(issue: z.core.$ZodIssue): string {
  if (issue.code === "invalid_format") {
    return issue.message.startsWith("must") ? issue.message : "wrong format";
  }
  return issue.code;
}
