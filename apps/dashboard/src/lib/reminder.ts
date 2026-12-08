import { buildReminder, cleanName, formatINR, istMinutes, istToday, monthStart, reminderKind, type ReminderKind } from "@kiraya/shared";
import type { Supabase } from "@/lib/supabase/server.ts";

// The Send reminder button: what it would send, or why it can't. specs/10-whatsapp.md

export interface ReminderRows {
  tenant: { name: string; phone: string; unit: string; language: string; is_demo: boolean; archived_at: string | null; opted_out_at: string | null };
  landlordName: string | null;
  cycle: { id: string; period: string; due_date: string; amount_due_paise: number; amount_paid_paise: number; status: string } | null;
  latestPromise: { status: string; amount_paise: number; promised_date: string } | null;
}

export type Reminder = { ok: true; kind: ReminderKind; text: string; phone: string; language: "hi" | "en" } | { ok: false; reason: string };

const dayMonth = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "long", timeZone: "UTC" });
const month = new Intl.DateTimeFormat("en-IN", { month: "long", timeZone: "UTC" });
const utc = (date: string) => new Date(`${date}T00:00:00Z`);

export function reminderFor(rows: ReminderRows, now: Date): Reminder {
  const { tenant: t, cycle } = rows;
  if (t.is_demo) return { ok: false, reason: "Demo tenants are never messaged." };
  if (t.archived_at) return { ok: false, reason: "This tenant is archived." };
  if (t.opted_out_at) return { ok: false, reason: "Reminders are paused for this tenant." };
  const minutes = istMinutes(now);
  if (minutes < 9 * 60 || minutes >= 20 * 60) return { ok: false, reason: "Reminders are sent only between 9 AM and 8 PM." };
  const balancePaise = cycle ? cycle.amount_due_paise - cycle.amount_paid_paise : 0;
  const kind = cycle ? reminderKind({ due_date: cycle.due_date, balancePaise, status: cycle.status }, rows.latestPromise, istToday(now)) : null;
  if (!cycle || !kind) {
    const why = cycle?.status === "promised" ? "The tenant has promised a date." : cycle?.status === "needs_check" ? "This month needs your check first." : "Nothing is due.";
    return { ok: false, reason: why };
  }
  const p = rows.latestPromise;
  const language = t.language === "en" ? "en" : "hi";
  const text = buildReminder(
    kind,
    {
      tenantName: cleanName(t.name, "first"),
      landlordName: cleanName(rows.landlordName, "last"),
      unit: t.unit,
      month: month.format(utc(cycle.period)),
      balance: formatINR(balancePaise),
      dueDate: dayMonth.format(utc(cycle.due_date)),
      promise: kind === "promise_followup" && p ? { amount: formatINR(p.amount_paise), date: dayMonth.format(utc(p.promised_date)) } : null,
    },
    language,
  );
  return { ok: true, kind, text, phone: t.phone, language };
}

export async function loadReminder(supabase: Supabase, tenantId: string, now = new Date()): Promise<Reminder> {
  const [{ data: tenant }, { data: landlord }, { data: cycle }] = await Promise.all([
    supabase.from("tenants").select("name, phone, unit, language, is_demo, archived_at, opted_out_at").eq("id", tenantId).maybeSingle(),
    supabase.from("landlord").select("name").limit(1).maybeSingle(),
    supabase
      .from("rent_cycles")
      .select("id, period, due_date, amount_due_paise, amount_paid_paise, status")
      .eq("tenant_id", tenantId)
      .eq("period", monthStart(istToday(now)))
      .maybeSingle(),
  ]);
  if (!tenant) return { ok: false, reason: "Tenant not found." };
  const { data: latestPromise } = cycle
    ? await supabase.from("promises").select("status, amount_paise, promised_date").eq("rent_cycle_id", cycle.id).order("created_at", { ascending: false }).limit(1).maybeSingle()
    : { data: null };
  return reminderFor({ tenant, landlordName: landlord?.name ?? null, cycle, latestPromise }, now);
}
