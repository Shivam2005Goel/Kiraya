import type { Db } from "./db.ts";
import type { WhatsAppStore } from "./whatsapp.ts";

// Text messages as `interactions` rows, via the service-role client. specs/10-whatsapp.md, specs/16-sms.md
// shortcut: SMS rows also use channel = 'whatsapp'; add an 'sms' value if both are ever used together.
export function createWhatsAppStore(db: Db): WhatsAppStore {
  const now = () => new Date().toISOString();
  return {
    async findTenant(phone) {
      const { data } = await db.from("tenants").select("id, language").eq("phone", phone).is("archived_at", null).eq("is_demo", false).limit(1).maybeSingle();
      return data;
    },
    async saveInbound(tenantId, msg) {
      const { data, error } = await db
        .from("interactions")
        .insert({ tenant_id: tenantId, channel: "whatsapp", direction: "inbound", status: "completed", body: msg.body, twilio_sid: msg.sid || null, language: msg.language, started_at: now() })
        .select("id")
        .single();
      if (error?.code === "23505") return null; // Twilio retried a message we already have
      if (error) throw new Error(`whatsapp: save inbound: ${error.code}`);
      return data.id;
    },
    async saveOutbound(tenantId, msg) {
      await db.from("interactions").insert({
        tenant_id: tenantId,
        channel: "whatsapp",
        direction: "outbound",
        status: msg.sid ? "queued" : "failed",
        body: msg.body,
        twilio_sid: msg.sid,
        summary: msg.reason,
        language: msg.language,
        started_at: now(),
      });
    },
    async pause(tenantId, why) {
      await db.from("tenants").update({ opted_out_at: now() }).eq("id", tenantId).is("opted_out_at", null);
      await db.from("issues").insert({ tenant_id: tenantId, kind: "other", description: why });
    },
    async noteIssue(tenantId, interactionId, text) {
      await db.from("issues").insert({ tenant_id: tenantId, interaction_id: interactionId, kind: "other", description: text });
    },
    async countOutboundSince(tenantId, since) {
      const { count } = await db
        .from("interactions")
        .select("id", { count: "exact", head: true })
        .eq("tenant_id", tenantId)
        .eq("channel", "whatsapp")
        .eq("direction", "outbound")
        .gte("created_at", since.toISOString());
      return count ?? 0;
    },
    async lastOutboundAt(tenantId) {
      const { data } = await db.from("interactions").select("created_at").eq("tenant_id", tenantId).eq("channel", "whatsapp").eq("direction", "outbound").order("created_at", { ascending: false }).limit(1).maybeSingle();
      return data ? new Date(data.created_at) : null;
    },
    async recent(tenantId, since, limit) {
      const { data } = await db
        .from("interactions")
        .select("direction, body")
        .eq("tenant_id", tenantId)
        .eq("channel", "whatsapp")
        .gte("created_at", since.toISOString())
        .order("created_at", { ascending: false })
        .limit(limit);
      return (data ?? []).reverse().map((m) => ({ direction: m.direction, body: m.body ?? "" }));
    },
    async lastCallSummary(tenantId) {
      const { data } = await db.from("interactions").select("summary").eq("tenant_id", tenantId).eq("channel", "call").not("summary", "is", null).order("created_at", { ascending: false }).limit(1).maybeSingle();
      return data?.summary ?? null;
    },
    async applyStatus(sid, status, reason) {
      await db.from("interactions").update({ status, ...(reason ? { summary: reason } : {}) }).eq("twilio_sid", sid).eq("channel", "whatsapp");
    },
  };
}
