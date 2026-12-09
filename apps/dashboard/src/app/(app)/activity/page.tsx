import type { Metadata } from "next";
import { requireLandlord } from "@/lib/auth.ts";
import { ActivityTabs, type ActivityCallRow, type ActivityMessageRow } from "./activity-tabs";

export const metadata: Metadata = { title: "Activity · Kiraya" };

export default async function ActivityPage() {
  const { supabase } = await requireLandlord();
  const [{ data: callRows }, { data: msgRows }] = await Promise.all([
    supabase
      .from("interactions")
      .select(
        "id, tenant_id, status, created_at, started_at, ended_at, language, summary, tenants(name, unit), promises(amount_paise, promised_date, status), issues(kind, description)",
      )
      .eq("channel", "call")
      .order("created_at", { ascending: false })
      .limit(50),
    supabase
      .from("interactions")
      .select("id, tenant_id, direction, status, body, summary, created_at, started_at, tenants(name, unit)")
      .eq("channel", "whatsapp")
      .order("created_at", { ascending: false })
      .limit(50),
  ]);

  const calls: ActivityCallRow[] = (callRows ?? []).map((c) => ({
    id: c.id,
    tenant_id: c.tenant_id,
    tenant_name: c.tenants?.name ?? "Tenant",
    tenant_unit: c.tenants?.unit ?? "",
    status: c.status,
    created_at: c.created_at,
    started_at: c.started_at,
    ended_at: c.ended_at,
    language: c.language,
    summary: c.summary,
    promises: c.promises ?? [],
    issues: c.issues ?? [],
  }));

  const messages: ActivityMessageRow[] = (msgRows ?? []).map((m) => ({
    id: m.id,
    tenant_id: m.tenant_id,
    tenant_name: m.tenants?.name ?? "Tenant",
    tenant_unit: m.tenants?.unit ?? "",
    direction: m.direction,
    status: m.status,
    body: m.body,
    summary: m.summary,
    created_at: m.created_at,
    started_at: m.started_at,
  }));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Activity</h1>
        <p className="mt-0.5 text-sm text-muted-foreground">
          Recent AI voice calls and WhatsApp conversations across all tenants.
        </p>
      </div>

      <ActivityTabs calls={calls} messages={messages} />
    </div>
  );
}
