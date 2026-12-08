import { istMinutes, istToday, monthStart, payLine, reminderFor, type LinkTarget, type ReminderRows, type SendResult } from "@kiraya/shared";
import type { StartCallResult } from "./calls.ts";
import type { Db } from "./db.ts";
import { CALL_WINDOW_IST } from "./relay-config.ts";
import type { TwilioClient } from "./twilio.ts";

// The reminder ladder, run every few minutes by the voice server. specs/12-scheduler.md

export const MAX_CALL_ATTEMPTS = 3;
export const MAX_CALLS_PER_RUN = 2;
export const RECORDING_DAYS = 90;
const DAY_MS = 86_400_000;

export interface LadderPromise {
  id: string;
  status: string;
  amount_paise: number;
  promised_date: string;
}

const addDays = (date: string, days: number) => new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);

/** The step that applies today, or null. A step runs on or after its day; the latest one wins. */
export function ladderStep(
  cycle: { due_date: string; status: string; balancePaise: number },
  latestPromise: LadderPromise | null,
  today: string,
): { key: string; call: boolean } | null {
  if (cycle.balancePaise < 100 || ["paid", "needs_check", "promised"].includes(cycle.status)) return null;
  if (latestPromise?.status === "broken" && today >= addDays(latestPromise.promised_date, 1)) return { key: `promise:${latestPromise.id}`, call: true };
  if (today >= addDays(cycle.due_date, 2)) return { key: "overdue", call: true };
  if (today >= cycle.due_date) return { key: "due", call: false };
  if (today >= addDays(cycle.due_date, -3)) return { key: "before", call: false };
  return null;
}

export interface DueItem {
  rows: ReminderRows & { cycle: NonNullable<ReminderRows["cycle"]> };
  latestPromise: LadderPromise | null;
}

export interface SchedulerStore {
  /** This month's unpaid cycles of active, non-demo, non-paused tenants. */
  dueCycles(period: string): Promise<DueItem[]>;
  /** Records the WhatsApp step; false if it was already sent. */
  claimWhatsApp(tenantId: string, cycleId: string, step: string): Promise<boolean>;
  callAttempts(cycleId: string, step: string): Promise<{ attempts: number; connected: boolean }>;
  callsSince(tenantId: string, since: Date): Promise<number>;
  logCall(tenantId: string, cycleId: string, step: string, interactionId: string): Promise<void>;
}

export interface SchedulerDeps {
  store: SchedulerStore;
  send: (to: string, body: string) => Promise<SendResult>;
  saveOutbound: (tenantId: string, msg: { sid: string | null; body: string; reason: string | null; language: "hi" | "en" }) => Promise<void>;
  /** The payment link URL, or null when payments are off or it couldn't be made. */
  linkFor: (cycle: LinkTarget) => Promise<string | null>;
  startCall: (tenantId: string) => Promise<StartCallResult>;
  log: (msg: string) => void;
}

export function inCallingHours(now: Date): boolean {
  const m = istMinutes(now);
  return m >= CALL_WINDOW_IST.startMinutes && m < CALL_WINDOW_IST.endMinutes;
}

/** One pass over the ladder. Returns what it did, for logs and tests. */
export async function runScheduler(deps: SchedulerDeps, now = new Date()): Promise<{ messages: number; calls: number }> {
  const done = { messages: 0, calls: 0 };
  if (!inCallingHours(now)) return done;
  const today = istToday(now);
  const dayStart = new Date(`${today}T00:00:00+05:30`);

  for (const item of await deps.store.dueCycles(monthStart(today))) {
    const { rows } = item;
    const c = rows.cycle;
    const step = ladderStep({ due_date: c.due_date, status: c.status, balancePaise: c.amount_due_paise - c.amount_paid_paise }, item.latestPromise, today);
    if (!step) continue;
    // The same checks and text as the dashboard's Send reminder button (demo, paused, hours, status).
    const reminder = reminderFor(rows, now);
    if (!reminder.ok) continue;

    if (await deps.store.claimWhatsApp(rows.tenant.id, c.id, step.key)) {
      const url = await deps.linkFor(reminder.cycle).catch(() => null);
      const body = url ? `${reminder.text}\n\n${payLine(url, reminder.language)}` : reminder.text;
      const sent = await deps.send(reminder.phone, body);
      await deps.saveOutbound(rows.tenant.id, { sid: sent.ok ? sent.sid : null, body, reason: sent.ok ? null : sent.reason, language: reminder.language });
      done.messages++;
    }

    if (!step.call || done.calls >= MAX_CALLS_PER_RUN) continue;
    const { attempts, connected } = await deps.store.callAttempts(c.id, step.key);
    if (connected || attempts >= MAX_CALL_ATTEMPTS) continue;
    if ((await deps.store.callsSince(rows.tenant.id, dayStart)) > 0) continue; // at most one call a day
    const call = await deps.startCall(rows.tenant.id);
    if (call.ok) {
      await deps.store.logCall(rows.tenant.id, c.id, step.key, call.interactionId);
      done.calls++;
    } else deps.log(`scheduler: no call to tenant ${rows.tenant.id}: ${call.reason}`);
  }
  return done;
}

export function createSchedulerStore(db: Db): SchedulerStore {
  return {
    async dueCycles(period) {
      const [{ data: cycles }, { data: landlord }] = await Promise.all([
        db
          .from("rent_cycles")
          .select("id, period, due_date, amount_due_paise, amount_paid_paise, status, tenants!inner(id, name, phone, unit, language, is_demo, archived_at, opted_out_at)")
          .eq("period", period)
          .neq("status", "paid")
          .eq("tenants.is_demo", false)
          .is("tenants.archived_at", null)
          .is("tenants.opted_out_at", null),
        db.from("landlord").select("name").limit(1).maybeSingle(),
      ]);
      if (!cycles?.length) return [];
      const { data: promises } = await db
        .from("promises")
        .select("id, rent_cycle_id, status, amount_paise, promised_date")
        .in("rent_cycle_id", cycles.map((c) => c.id))
        .order("created_at", { ascending: false });
      return cycles.map(({ tenants, ...cycle }) => {
        const latest = promises?.find((p) => p.rent_cycle_id === cycle.id) ?? null;
        return { rows: { tenant: tenants, landlordName: landlord?.name ?? null, cycle, latestPromise: latest }, latestPromise: latest };
      });
    },
    async claimWhatsApp(tenantId, cycleId, step) {
      const { error } = await db.from("reminder_log").insert({ tenant_id: tenantId, rent_cycle_id: cycleId, step, channel: "whatsapp" });
      if (error?.code === "23505") return false;
      if (error) throw new Error(`reminder_log insert: ${error.code}`);
      return true;
    },
    async callAttempts(cycleId, step) {
      const { data } = await db.from("reminder_log").select("interactions(status)").eq("rent_cycle_id", cycleId).eq("step", step).eq("channel", "call");
      const statuses = (data ?? []).map((r) => r.interactions?.status);
      return { attempts: statuses.length, connected: statuses.includes("completed") };
    },
    async callsSince(tenantId, since) {
      const { count } = await db.from("interactions").select("id", { count: "exact", head: true }).eq("tenant_id", tenantId).eq("channel", "call").gte("created_at", since.toISOString());
      return count ?? 0;
    },
    async logCall(tenantId, cycleId, step, interactionId) {
      await db.from("reminder_log").insert({ tenant_id: tenantId, rent_cycle_id: cycleId, step, channel: "call", interaction_id: interactionId });
    },
  };
}

/** Deletes Twilio call recordings older than 90 days (specs/09-call-records.md). Returns how many. */
export async function cleanupRecordings(twilio: TwilioClient, now = new Date()): Promise<number> {
  const old = await twilio.recordings.list({ dateCreatedBefore: new Date(now.getTime() - RECORDING_DAYS * DAY_MS), limit: 200 });
  for (const r of old) await twilio.recordings(r.sid).remove();
  return old.length;
}
