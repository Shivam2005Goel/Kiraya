import Razorpay from "razorpay";
import twilio from "twilio";
import type { VoiceEnv } from "@kiraya/shared";
import { createServiceClient } from "./db.ts";

export type ServiceCheck = () => Promise<void>;
export type ServiceStatus = "ok" | `error: ${string}`;

const DEFAULT_TIMEOUT_MS = 5_000;

/**
 * Runs all checks in parallel, each with a timeout.
 * Returns "ok" or a short error per service. Never returns raw error bodies.
 */
export async function runServiceChecks(
  checks: Record<string, ServiceCheck>,
  timeoutMs = DEFAULT_TIMEOUT_MS,
): Promise<Record<string, ServiceStatus>> {
  const entries = await Promise.all(
    Object.entries(checks).map(async ([name, check]) => {
      try {
        await withTimeout(check(), timeoutMs);
        return [name, "ok"] as const;
      } catch (err) {
        return [name, `error: ${shortReason(err)}`] as const;
      }
    }),
  );
  return Object.fromEntries(entries);
}

/** Read-only checks against each external service. See specs/01-setup.md. */
export function buildServiceChecks(env: VoiceEnv): Record<string, ServiceCheck> {
  return {
    async supabase() {
      const { error } = await createServiceClient(env).auth.admin.listUsers({ page: 1, perPage: 1 });
      if (error) throw error.status ? Object.assign(new Error(error.name), { status: error.status }) : new Error("unreachable");
    },

    async twilio() {
      const client = twilio(env.TWILIO_ACCOUNT_SID, env.TWILIO_AUTH_TOKEN);
      await client.api.v2010.accounts(env.TWILIO_ACCOUNT_SID).fetch();
    },

    async gemini() {
      // Reading the configured model's metadata checks the key and the model name; uses no tokens.
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(env.GEMINI_MODEL)}`, {
        headers: { "x-goog-api-key": env.GEMINI_API_KEY },
      });
      if (!res.ok) throw Object.assign(new Error("gemini"), { status: res.status });
    },

    async razorpay() {
      if (!env.RAZORPAY_KEY_ID || !env.RAZORPAY_KEY_SECRET) throw new Error("not configured"); // needed from phase 11
      const client = new Razorpay({ key_id: env.RAZORPAY_KEY_ID, key_secret: env.RAZORPAY_KEY_SECRET });
      await client.payments.all({ count: 1 });
    },

    async tunnel() {
      const res = await fetch(new URL("/health", env.PUBLIC_VOICE_URL), {
        headers: { "ngrok-skip-browser-warning": "1" },
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const body = (await res.json()) as { ok?: unknown };
      if (body.ok !== true) throw new Error("unexpected body");
    },
  };
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("timeout")), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

function shortReason(err: unknown): string {
  if (err && typeof err === "object") {
    const e = err as { status?: unknown; statusCode?: unknown; code?: unknown; message?: unknown; error?: { description?: unknown } };
    const status = e.status ?? e.statusCode;
    if (typeof status === "number") return `HTTP ${status}`;
    if (typeof e.message === "string" && e.message) return e.message.slice(0, 80);
    if (typeof e.code === "string") return e.code;
  }
  return "failed";
}
