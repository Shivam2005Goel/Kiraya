import { istToday, monthStart } from "@kiraya/shared";
import type { Supabase } from "@/lib/supabase/server.ts";

// Everything that needs the landlord, for the Alerts page and the header count. specs/13-realtime-alerts.md

export type AlertIssue = {
  id: string;
  tenant_id: string;
  kind: "payment_claim" | "dispute" | "maintenance" | "complaint" | "other";
  description: string;
  created_at: string;
  tenants: { name: string; unit: string } | null;
};
export type BrokenPromise = { cycleId: string; tenantId: string; name: string; unit: string; amount_paise: number; promised_date: string };
export type NeedsCheck = { cycleId: string; tenantId: string; name: string; unit: string; reason: string };

export interface Alerts {
  claims: AlertIssue[];
  disputes: AlertIssue[];
  issues: AlertIssue[];
  brokenPromises: BrokenPromise[];
  needsCheck: NeedsCheck[];
}

type CycleRow = {
  id: string;
  tenant_id: string;
  status: string;
  needs_check_reason: string | null;
  tenants: { name: string; unit: string; archived_at: string | null } | null;
  promises: { status: string; amount_paise: number; promised_date: string; created_at: string }[];
};

/** Pure: turns rows into the alert groups. */
export function buildAlerts(issues: AlertIssue[], cycles: CycleRow[]): Alerts {
  const active = cycles.filter((c) => c.tenants && !c.tenants.archived_at);
  const brokenPromises: BrokenPromise[] = [];
  const needsCheck: NeedsCheck[] = [];
  for (const c of active) {
    const latest = [...c.promises].sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
    if (c.status !== "paid" && latest?.status === "broken")
      brokenPromises.push({ cycleId: c.id, tenantId: c.tenant_id, name: c.tenants!.name, unit: c.tenants!.unit, amount_paise: latest.amount_paise, promised_date: latest.promised_date });
    if (c.status === "needs_check" && c.needs_check_reason?.trim())
      needsCheck.push({ cycleId: c.id, tenantId: c.tenant_id, name: c.tenants!.name, unit: c.tenants!.unit, reason: c.needs_check_reason.trim() });
  }
  return {
    claims: issues.filter((i) => i.kind === "payment_claim"),
    disputes: issues.filter((i) => i.kind === "dispute"),
    issues: issues.filter((i) => !["payment_claim", "dispute"].includes(i.kind)),
    brokenPromises,
    needsCheck,
  };
}

export const alertCount = (a: Alerts) => a.claims.length + a.disputes.length + a.issues.length + a.brokenPromises.length + a.needsCheck.length;

export async function loadAlerts(supabase: Supabase): Promise<Alerts> {
  const [{ data: issues }, { data: cycles }] = await Promise.all([
    supabase.from("issues").select("id, tenant_id, kind, description, created_at, tenants(name, unit)").eq("status", "open").order("created_at", { ascending: false }).limit(100),
    supabase
      .from("rent_cycles")
      .select("id, tenant_id, status, needs_check_reason, tenants(name, unit, archived_at), promises(status, amount_paise, promised_date, created_at)")
      .eq("period", monthStart(istToday()))
      .neq("status", "paid"),
  ]);
  return buildAlerts(issues ?? [], cycles ?? []);
}
