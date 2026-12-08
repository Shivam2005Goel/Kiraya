import { istMinutes, istToday, monthStart, type RentStatus, type VoiceEnv } from "@kiraya/shared";
import type { Db } from "./db.ts";
import { CALL_WINDOW_IST } from "./relay-config.ts";
import { publicUrl, twimlUrl, type TwilioClient } from "./twilio.ts";

// specs/05-voice-call.md

export interface CallableTenant {
  is_demo: boolean;
  archived_at: string | null;
  opted_out_at: string | null;
}

export type CallCheck = { ok: true } | { ok: false; reason: string };

/** Safety checks before any outbound call. Pure, so the scheduler (phase 12) can reuse it. */
export function checkCallAllowed(tenant: CallableTenant | null, now: Date, hasActiveCall: boolean, currentStatus?: RentStatus): CallCheck {
  if (!tenant) return { ok: false, reason: "Tenant not found." };
  if (tenant.is_demo) return { ok: false, reason: "Demo tenants are never called." };
  if (tenant.archived_at) return { ok: false, reason: "Tenant is archived." };
  if (tenant.opted_out_at) return { ok: false, reason: "Contact is paused for this tenant." };
  const minutes = istMinutes(now);
  if (minutes < CALL_WINDOW_IST.startMinutes || minutes >= CALL_WINDOW_IST.endMinutes) {
    return { ok: false, reason: "Calls are only allowed between 9 AM and 8 PM IST." };
  }
  if (hasActiveCall) return { ok: false, reason: "A call to this tenant is already in progress." };
  // Payment claimed, dispute or similar: the landlord checks first, so nobody is chased for money they may have paid.
  if (currentStatus === "needs_check") return { ok: false, reason: "This month's rent needs your check first (Needs check)." };
  return { ok: true };
}

export interface StartCallDeps {
  db: Db;
  twilio: TwilioClient;
  env: Pick<VoiceEnv, "PUBLIC_VOICE_URL" | "TWILIO_PHONE_NUMBER">;
  now?: Date;
}

export type StartCallResult = { ok: true; interactionId: string; callSid: string } | { ok: false; reason: string };

export async function startCall({ db, twilio, env, now = new Date() }: StartCallDeps, tenantId: string): Promise<StartCallResult> {
  const { data: tenant, error } = await db
    .from("tenants")
    .select("id, phone, language, is_demo, archived_at, opted_out_at")
    .eq("id", tenantId)
    .maybeSingle();
  if (error) return { ok: false, reason: "Couldn't load the tenant." };

  const { count, error: activeError } = await db
    .from("interactions")
    .select("id", { count: "exact", head: true })
    .eq("tenant_id", tenantId)
    .eq("channel", "call")
    .in("status", ["queued", "in_progress"]);
  if (activeError) return { ok: false, reason: "Couldn't check for active calls." };

  const { data: cycle } = await db
    .from("rent_cycles")
    .select("id, status")
    .eq("tenant_id", tenantId)
    .eq("period", monthStart(istToday(now)))
    .maybeSingle();

  const check = checkCallAllowed(tenant, now, (count ?? 0) > 0, cycle?.status);
  if (!check.ok) return check;

  const { data: interaction, error: insertError } = await db
    .from("interactions")
    .insert({ tenant_id: tenantId, rent_cycle_id: cycle?.id ?? null, channel: "call", direction: "outbound", status: "queued", language: tenant!.language })
    .select("id")
    .single();
  if (insertError || !interaction) return { ok: false, reason: "Couldn't create the call record." };

  try {
    const call = await twilio.calls.create({
      to: tenant!.phone,
      from: env.TWILIO_PHONE_NUMBER,
      // Twilio fetches the TwiML from us (POST). Trial accounts reject inline `twiml`, `method` and
      // `statusCallbackMethod`, so only `url`, `statusCallback` and `statusCallbackEvent` are sent.
      url: twimlUrl(env.PUBLIC_VOICE_URL, interaction.id),
      statusCallback: publicUrl(env.PUBLIC_VOICE_URL, "/twilio/call-status"),
      statusCallbackEvent: ["initiated", "ringing", "answered", "completed"],
      record: true, // played back through the dashboard (specs/09-call-records.md)
      // Voicemail detection in the background, so the greeting isn't delayed (specs/14-call-handling.md).
      machineDetection: "Enable",
      asyncAmd: "true",
      asyncAmdStatusCallback: publicUrl(env.PUBLIC_VOICE_URL, "/twilio/amd"),
    });
    await db.from("interactions").update({ twilio_sid: call.sid }).eq("id", interaction.id);
    return { ok: true, interactionId: interaction.id, callSid: call.sid };
  } catch (err) {
    await db.from("interactions").update({ status: "failed", ended_at: new Date().toISOString() }).eq("id", interaction.id);
    const code = err && typeof err === "object" && "code" in err ? ` (Twilio error ${String(err.code)}, see twilio.com/docs/errors/${String(err.code)})` : "";
    return {
      ok: false,
      reason: `Twilio rejected the call${code}. On a trial account, Twilio only calls verified recipients (error 573002 means the tenant's phone isn't one). Also check TWILIO_PHONE_NUMBER.`,
    };
  }
}
