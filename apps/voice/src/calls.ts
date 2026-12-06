import { istMinutes, istToday, monthStart, type VoiceEnv } from "@kiraya/shared";
import type { Db } from "./db.ts";
import { CALL_WINDOW_IST, WELCOME_GREETING_EN } from "./relay-config.ts";
import { buildRelayTwiml, publicUrl, type TwilioClient } from "./twilio.ts";

// specs/05-voice-call.md

export interface CallableTenant {
  archived_at: string | null;
  opted_out_at: string | null;
}

export type CallCheck = { ok: true } | { ok: false; reason: string };

/** Safety checks before any outbound call. Pure, so the scheduler (phase 12) can reuse it. */
export function checkCallAllowed(tenant: CallableTenant | null, now: Date, hasActiveCall: boolean): CallCheck {
  if (!tenant) return { ok: false, reason: "Tenant not found." };
  if (tenant.archived_at) return { ok: false, reason: "Tenant is archived." };
  if (tenant.opted_out_at) return { ok: false, reason: "Contact is paused for this tenant." };
  const minutes = istMinutes(now);
  if (minutes < CALL_WINDOW_IST.startMinutes || minutes >= CALL_WINDOW_IST.endMinutes) {
    return { ok: false, reason: "Calls are only allowed between 9 AM and 8 PM IST." };
  }
  if (hasActiveCall) return { ok: false, reason: "A call to this tenant is already in progress." };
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
    .select("id, phone, archived_at, opted_out_at")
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

  const check = checkCallAllowed(tenant, now, (count ?? 0) > 0);
  if (!check.ok) return check;

  const { data: cycle } = await db
    .from("rent_cycles")
    .select("id")
    .eq("tenant_id", tenantId)
    .eq("period", monthStart(istToday(now)))
    .maybeSingle();

  const { data: interaction, error: insertError } = await db
    .from("interactions")
    .insert({ tenant_id: tenantId, rent_cycle_id: cycle?.id ?? null, channel: "call", direction: "outbound", status: "queued", language: "en" })
    .select("id")
    .single();
  if (insertError || !interaction) return { ok: false, reason: "Couldn't create the call record." };

  try {
    const call = await twilio.calls.create({
      to: tenant!.phone,
      from: env.TWILIO_PHONE_NUMBER,
      twiml: buildRelayTwiml({
        wsUrl: publicUrl(env.PUBLIC_VOICE_URL, "/relay", "wss"),
        interactionId: interaction.id,
        greeting: WELCOME_GREETING_EN,
      }),
      statusCallback: publicUrl(env.PUBLIC_VOICE_URL, "/twilio/call-status"),
      statusCallbackEvent: ["initiated", "ringing", "answered", "completed"],
      statusCallbackMethod: "POST",
    });
    await db.from("interactions").update({ twilio_sid: call.sid }).eq("id", interaction.id);
    return { ok: true, interactionId: interaction.id, callSid: call.sid };
  } catch {
    await db.from("interactions").update({ status: "failed", ended_at: new Date().toISOString() }).eq("id", interaction.id);
    return { ok: false, reason: "Twilio rejected the call. On a trial account, the number must be a verified caller ID." };
  }
}
