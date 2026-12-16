import { istToday, monthStart, type Database, type Json } from "@kiraya/shared";
import type { Db } from "./db.ts";
import type { CallStore } from "./relay-session.ts";

type InteractionStatus = Database["public"]["Enums"]["interaction_status"];

/** Interaction updates for calls, via the service-role client. specs/05-voice-call.md */
export function createCallStore(db: Db): CallStore & {
  applyTwilioStatus(callSid: string, twilioStatus: string): Promise<void>;
  saveSummary(interactionId: string, summary: string): Promise<void>;
  markVoicemail(callSid: string): Promise<boolean>;
  findTenant(phone: string): Promise<{ id: string } | null>;
  createInbound(tenantId: string, callSid: string): Promise<string | null>;
  interactionLanguage(interactionId: string): Promise<string | null>;
  transferMissed(interactionId: string): Promise<void>;
  recordingNotDeleted(interactionId: string): Promise<void>;
} {
  return {
    // specs/14-call-handling.md
    async markVoicemail(callSid) {
      const { data } = await db
        .from("interactions")
        .update({ status: "voicemail", ended_at: new Date().toISOString() })
        .eq("twilio_sid", callSid)
        .eq("channel", "call")
        .in("status", ["queued", "in_progress"])
        .select("id");
      return (data?.length ?? 0) > 0;
    },
    async findTenant(phone) {
      const { data } = await db.from("tenants").select("id").eq("phone", phone).eq("is_demo", false).is("archived_at", null).limit(1).maybeSingle();
      return data;
    },
    async createInbound(tenantId, callSid) {
      const [{ data: tenant }, { data: cycle }] = await Promise.all([
        db.from("tenants").select("language").eq("id", tenantId).single(),
        db.from("rent_cycles").select("id").eq("tenant_id", tenantId).eq("period", monthStart(istToday())).maybeSingle(),
      ]);
      const { data } = await db
        .from("interactions")
        .insert({ tenant_id: tenantId, rent_cycle_id: cycle?.id ?? null, channel: "call", direction: "inbound", status: "queued", twilio_sid: callSid, language: tenant?.language ?? null })
        .select("id")
        .single();
      return data?.id ?? null;
    },
    async interactionLanguage(interactionId) {
      const { data } = await db.from("interactions").select("language").eq("id", interactionId).maybeSingle();
      return data?.language ?? null;
    },
    async transferMissed(interactionId) {
      const { data } = await db.from("interactions").select("tenant_id").eq("id", interactionId).maybeSingle();
      if (data) await db.from("issues").insert({ tenant_id: data.tenant_id, interaction_id: interactionId, kind: "other", description: "Asked to talk to you on a call, but couldn't be put through. Please call back." });
    },
    async recordingNotDeleted(interactionId) {
      const { data } = await db.from("interactions").select("tenant_id").eq("id", interactionId).maybeSingle();
      if (data) await db.from("issues").insert({ tenant_id: data.tenant_id, interaction_id: interactionId, kind: "other", description: "Asked not to be recorded, but the call recording couldn't be deleted. Please delete it in Twilio." });
    },

    async claim(interactionId, callSid) {
      const { data: row } = await db.from("interactions").select("id, status, channel, twilio_sid").eq("id", interactionId).maybeSingle();
      // The call SID is saved right after Twilio accepts the call; a very fast answer can beat that write.
      if (!row || row.channel !== "call" || row.status !== "queued" || (row.twilio_sid !== null && row.twilio_sid !== callSid)) return false;
      const { data } = await db
        .from("interactions")
        .update({ status: "in_progress", started_at: new Date().toISOString(), twilio_sid: callSid })
        .eq("id", interactionId)
        .eq("status", "queued")
        .select("id");
      return (data?.length ?? 0) === 1;
    },

    async finish(interactionId, language, transcript) {
      const now = new Date().toISOString();
      await db.from("interactions").update({ status: "completed", ended_at: now }).eq("id", interactionId).eq("status", "in_progress");
      await db.from("interactions").update({ ended_at: now }).eq("id", interactionId).is("ended_at", null);
      if (language?.call) await db.from("interactions").update({ language: language.call }).eq("id", interactionId);
      if (transcript?.length) await db.from("interactions").update({ transcript: transcript as unknown as Json }).eq("id", interactionId);
      if (language?.tenant) {
        // specs/08-multilingual.md: the tenant spoke mostly the other language; the landlord can change it back.
        const { data: row } = await db.from("interactions").select("tenant_id").eq("id", interactionId).maybeSingle();
        if (row) await db.from("tenants").update({ language: language.tenant }).eq("id", row.tenant_id);
      }
    },

    async saveSummary(interactionId, summary) {
      await db.from("interactions").update({ summary }).eq("id", interactionId);
    },

    async applyTwilioStatus(callSid, twilioStatus) {
      const status = mapTwilioCallStatus(twilioStatus);
      if (!status) return;
      await db
        .from("interactions")
        .update({ status, ended_at: new Date().toISOString() })
        .eq("twilio_sid", callSid)
        .in("status", ["queued", "in_progress"]);
    },
  };
}

/** Twilio CallStatus → final interaction status, or null if the call isn't over yet. */
export function mapTwilioCallStatus(twilioStatus: string): InteractionStatus | null {
  switch (twilioStatus) {
    case "completed":
      return "completed";
    case "no-answer":
      return "no_answer";
    case "busy":
      return "busy";
    case "failed":
    case "canceled":
      return "failed";
    default:
      return null;
  }
}
