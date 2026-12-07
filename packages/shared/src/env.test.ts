import { describe, expect, it } from "vitest";
import { dashboardEnvSchema, EnvError, parseEnv, voiceEnvSchema } from "./env.ts";

const validVoiceEnv = {
  NEXT_PUBLIC_SUPABASE_URL: "https://abc.supabase.co",
  SUPABASE_SERVICE_ROLE_KEY: "service-secret-value",
  TWILIO_ACCOUNT_SID: "AC" + "0".repeat(32),
  TWILIO_AUTH_TOKEN: "twilio-secret-value",
  TWILIO_PHONE_NUMBER: "+14155550123",
  TWILIO_WHATSAPP_FROM: "whatsapp:+14155238886",
  GEMINI_API_KEY: "gemini-secret-value",
  RAZORPAY_KEY_ID: "rzp_test_123",
  RAZORPAY_KEY_SECRET: "razorpay-secret-value",
  PUBLIC_VOICE_URL: "https://example.ngrok-free.app",
  DASHBOARD_URL: "http://localhost:3000",
};

describe("parseEnv", () => {
  it("accepts a valid voice env and applies defaults", () => {
    const env = parseEnv(voiceEnvSchema, validVoiceEnv);
    expect(env.PORT).toBe(8080);
    expect(env.GEMINI_MODEL).toBe("gemini-3.5-flash-lite");
    expect(env.TZ_DEFAULT).toBe("Asia/Kolkata");
  });

  it("doesn't need Razorpay keys before phase 11", () => {
    const env = parseEnv(voiceEnvSchema, { ...validVoiceEnv, RAZORPAY_KEY_ID: "", RAZORPAY_KEY_SECRET: "" });
    expect(env.RAZORPAY_KEY_ID).toBeUndefined();
  });

  it("treats empty strings as missing and names the var", () => {
    expect(() => parseEnv(voiceEnvSchema, { ...validVoiceEnv, GEMINI_API_KEY: "  " })).toThrowError(
      /GEMINI_API_KEY: missing/,
    );
  });

  it("never includes secret values in the error", () => {
    const badEnv = { ...validVoiceEnv, TWILIO_ACCOUNT_SID: "not-a-sid-super-secret", GEMINI_API_KEY: "" };
    try {
      parseEnv(voiceEnvSchema, badEnv);
      expect.unreachable();
    } catch (err) {
      expect(err).toBeInstanceOf(EnvError);
      const message = (err as Error).message;
      expect(message).toContain("TWILIO_ACCOUNT_SID: invalid");
      for (const value of Object.values(badEnv)) {
        if (value.length > 8) expect(message).not.toContain(value);
      }
    }
  });

  it("validates the dashboard env", () => {
    expect(() => parseEnv(dashboardEnvSchema, {})).toThrowError(/NEXT_PUBLIC_SUPABASE_ANON_KEY: missing/);
  });
});
