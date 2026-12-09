import {
  TENANT_LANGUAGE_LABELS,
  formatDate,
  formatINR,
  formatMonth,
  istToday,
  linkCheckFor,
  monthStart,
  reminderFor,
} from "@kiraya/shared";
import { CalendarIcon, GlobeIcon, HomeIcon, IndianRupeeIcon, PauseCircleIcon, PencilIcon, PhoneIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { StatusBadge } from "@/components/status-badge";
import { buttonVariants } from "@/components/ui/button";
import { requireLandlord } from "@/lib/auth.ts";
import { loadReminderRows, razorpayCreds } from "@/lib/reminder.ts";
import { PaymentDrawer } from "./payment-drawer";
import { ReminderDrawer } from "./reminder-drawer";
import { TenantWorkspace } from "./tenant-workspace";

export const metadata: Metadata = { title: "Tenant · Kiraya" };

export default async function TenantPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string }>;
}) {
  const { id } = await params;
  const { tab } = await searchParams;
  if (!z.uuid().safeParse(id).success) notFound();

  const { supabase } = await requireLandlord();
  const [
    { data: t },
    { data: allCycles },
    { data: paymentRows },
    { data: promises },
    { data: issues },
    { data: calls },
    { data: messageRows },
    reminderRows,
    { data: links },
  ] = await Promise.all([
    supabase.from("tenants").select("*").eq("id", id).maybeSingle(),
    supabase
      .from("rent_cycles")
      .select("id, period, due_date, amount_due_paise, amount_paid_paise, status, needs_check_reason")
      .eq("tenant_id", id)
      .order("period", { ascending: false }),
    supabase
      .from("payments")
      .select("id, rent_cycle_id, amount_paise, source, note, paid_at, razorpay_payment_id")
      .eq("tenant_id", id)
      .order("paid_at", { ascending: false })
      .limit(20),
    supabase.from("promises").select("rent_cycle_id, amount_paise, promised_date").eq("tenant_id", id).eq("status", "open"),
    supabase
      .from("issues")
      .select("id, kind, description, created_at")
      .eq("tenant_id", id)
      .eq("status", "open")
      .order("created_at", { ascending: false }),
    supabase
      .from("interactions")
      .select("id, status, created_at, started_at, ended_at, language, summary, promises(amount_paise, promised_date, status), issues(kind, description)")
      .eq("tenant_id", id)
      .eq("channel", "call")
      .order("created_at", { ascending: false })
      .limit(10),
    supabase
      .from("interactions")
      .select("id, direction, status, body, summary, created_at, started_at")
      .eq("tenant_id", id)
      .eq("channel", "whatsapp")
      .order("created_at", { ascending: false })
      .limit(20),
    loadReminderRows(supabase, id),
    supabase
      .from("payment_links")
      .select("rent_cycle_id, short_url, amount_paise, amount_paid_paise, status, expires_at")
      .eq("tenant_id", id)
      .in("status", ["created", "partially_paid"])
      .order("created_at", { ascending: false })
      .limit(5),
  ]);
  if (!t) notFound();

  const now = new Date();
  const reminder = reminderRows ? reminderFor(reminderRows, now) : { ok: false as const, reason: "Tenant not found." };
  const linkCheck = reminderRows ? linkCheckFor(reminderRows, now) : { ok: false as const, reason: "Tenant not found." };
  const paymentsOn = razorpayCreds() !== null;
  const today = istToday();
  const thisMonth = monthStart(today);
  const cycles = allCycles ?? [];
  const current = cycles.find((c) => c.period === thisMonth);
  const history = cycles.slice(0, 12);
  const promise = current ? promises?.find((p) => p.rent_cycle_id === current.id) : undefined;
  const openLink = current ? links?.find((l) => l.rent_cycle_id === current.id && Date.parse(l.expires_at) > now.getTime()) : undefined;
  const openCycles = cycles
    .filter((c) => c.amount_paid_paise < c.amount_due_paise)
    .map((c) => ({ id: c.id, period: c.period, balance: c.amount_due_paise - c.amount_paid_paise }))
    .reverse();
  const periodById = new Map(cycles.map((c) => [c.id, c.period]));
  const payments = (paymentRows ?? []).map((p) => ({ ...p, period: periodById.get(p.rent_cycle_id) ?? null }));

  const currentPct =
    current && current.amount_due_paise > 0
      ? Math.min(100, Math.round((current.amount_paid_paise / current.amount_due_paise) * 100))
      : 0;

  return (
    <div className="space-y-6">
      {/* Breadcrumb + Hero Header */}
      <div className="space-y-3">
        <Link href="/" className="inline-flex items-center gap-1 text-sm text-muted-foreground transition-colors hover:text-foreground">
          ← All tenants
        </Link>

        <div className="flex flex-col gap-4 rounded-3xl bg-card p-5 shadow-soft ring-1 ring-foreground/[0.06] sm:p-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center gap-4">
            <span
              aria-hidden
              className="grid size-14 shrink-0 place-items-center rounded-2xl bg-linear-to-br from-blue-600/15 to-violet-600/15 text-lg font-semibold text-primary ring-1 ring-primary/15"
            >
              {initials(t.name)}
            </span>
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{t.name}</h1>
                {current ? <StatusBadge status={current.status} /> : null}
                {t.opted_out_at ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium text-muted-foreground">
                    <PauseCircleIcon aria-hidden className="size-3" />
                    Paused
                  </span>
                ) : null}
                {t.archived_at ? (
                  <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium text-muted-foreground">
                    Archived
                  </span>
                ) : null}
              </div>
              <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
                <span className="inline-flex items-center gap-1.5 font-medium text-foreground/80">
                  <HomeIcon aria-hidden className="size-3.5" />
                  {t.unit}
                </span>
                <span>·</span>
                <a href={`tel:${t.phone}`} className="inline-flex items-center gap-1 underline decoration-border underline-offset-4 hover:text-foreground">
                  <PhoneIcon aria-hidden className="size-3.5" />
                  {t.phone}
                </a>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {openCycles.length ? <PaymentDrawer tenantId={t.id} cycles={openCycles} today={today} /> : null}
            <ReminderDrawer
              tenantId={t.id}
              preview={reminder.ok ? reminder.text : null}
              reason={reminder.ok ? null : reminder.reason}
              withLink={paymentsOn}
              showReason={false}
            />
            <Link
              href={`/tenants/${t.id}/edit`}
              className={buttonVariants({ variant: "outline", size: "lg", className: "h-10 gap-1.5 rounded-xl px-4" })}
            >
              <PencilIcon aria-hidden className="size-4" />
              Edit
            </Link>
          </div>
        </div>
      </div>

      {/* Pinned Summary Strip: Current Cycle + Profile Facts */}
      <div className="grid gap-4 lg:grid-cols-[1.15fr_1fr]">
        <section className="relative overflow-hidden rounded-3xl bg-linear-to-br from-slate-950 via-slate-900 to-blue-950 p-5 text-white shadow-lift sm:p-6">
          <div aria-hidden className="pointer-events-none absolute -top-20 -right-12 size-48 rounded-full bg-blue-500/25 blur-3xl" />
          <div className="relative space-y-4">
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-medium text-white/75">{formatMonth(thisMonth)}</p>
              {current ? <StatusBadge status={current.status} /> : null}
            </div>

            {current ? (
              <>
                <div>
                  <p className="text-2xl font-semibold tracking-tight tabular-nums sm:text-3xl">
                    {formatINR(current.amount_paid_paise)}{" "}
                    <span className="text-sm font-normal text-white/70">of {formatINR(current.amount_due_paise)} paid</span>
                  </p>
                  <p className="mt-1 text-xs text-white/65">Due {formatDate(current.due_date)}</p>
                </div>

                <div className="h-2 overflow-hidden rounded-full bg-white/15">
                  <div
                    className="h-full rounded-full bg-linear-to-r from-emerald-400 to-teal-300 transition-[width] duration-700"
                    style={{ width: `${currentPct}%` }}
                  />
                </div>

                {promise || current.needs_check_reason ? (
                  <div className="space-y-1 rounded-2xl bg-white/[0.08] px-3.5 py-2.5 text-xs text-white/90 ring-1 ring-white/10">
                    {promise ? (
                      <p>
                        Promised {formatINR(promise.amount_paise)} by {formatDate(promise.promised_date)}
                      </p>
                    ) : null}
                    {current.needs_check_reason ? <p>Note: {current.needs_check_reason}</p> : null}
                  </div>
                ) : null}
              </>
            ) : (
              <p className="text-sm text-white/75">
                No rent due this month
                {t.move_in_date && t.move_in_date > thisMonth ? ` (moves in ${formatDate(t.move_in_date)})` : ""}.
              </p>
            )}
          </div>
        </section>

        <dl className="grid grid-cols-2 gap-3 rounded-3xl bg-card p-5 shadow-soft ring-1 ring-foreground/[0.06] sm:p-6">
          <Fact icon={IndianRupeeIcon} label="Monthly rent" value={formatINR(t.monthly_rent_paise)} />
          <Fact icon={CalendarIcon} label="Due day" value={`${ordinal(t.due_day)} of month`} />
          <Fact icon={GlobeIcon} label="Language" value={TENANT_LANGUAGE_LABELS[t.language]} />
          <Fact
            icon={CalendarIcon}
            label="Moved in"
            value={t.move_in_date ? formatDate(t.move_in_date) : "Not set"}
          />
        </dl>
      </div>

      {/* Tabbed Workspace */}
      <TenantWorkspace
        tenantId={t.id}
        tenantName={t.name}
        paused={Boolean(t.opted_out_at)}
        archived={Boolean(t.archived_at)}
        notes={t.notes}
        initialTab={tab}
        issues={issues ?? []}
        calls={calls ?? []}
        messages={(messageRows ?? []).reverse()}
        payments={payments}
        history={history}
        paymentsOn={paymentsOn}
        openLink={openLink ?? null}
        linkBlocked={linkCheck.ok ? null : linkCheck.reason}
        reminderPreview={reminder.ok ? reminder.text : null}
        reminderReason={reminder.ok ? null : reminder.reason}
      />
    </div>
  );
}

function Fact({ icon: Icon, label, value }: { icon: typeof CalendarIcon; label: string; value: string }) {
  return (
    <div className="rounded-2xl bg-muted/45 p-3 ring-1 ring-foreground/[0.04]">
      <dt className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
        <Icon aria-hidden className="size-3.5" />
        {label}
      </dt>
      <dd className="mt-1 font-semibold tracking-tight">{value}</dd>
    </div>
  );
}

function initials(name: string) {
  const parts = name.trim().split(/\s+/);
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? (parts.at(-1)?.[0] ?? "") : "")).toUpperCase();
}

function ordinal(n: number) {
  const suffix = n % 10 === 1 && n !== 11 ? "st" : n % 10 === 2 && n !== 12 ? "nd" : n % 10 === 3 && n !== 13 ? "rd" : "th";
  return `${n}${suffix}`;
}
