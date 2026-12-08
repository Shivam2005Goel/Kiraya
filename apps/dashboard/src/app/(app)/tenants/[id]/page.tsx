import { TENANT_LANGUAGE_LABELS, formatDate, formatINR, formatMonth, istToday, monthStart } from "@kiraya/shared";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { StatusBadge } from "@/components/status-badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requireLandlord } from "@/lib/auth.ts";
import { linkCheckFor, reminderFor } from "@kiraya/shared";
import { loadReminderRows, razorpayCreds } from "@/lib/reminder.ts";
import { CallsList } from "./calls-list";
import { IssuesList } from "./issues-list";
import { MessagesList } from "./messages-list";
import { PaymentDrawer } from "./payment-drawer";
import { PaymentLink } from "./payment-link";
import { PaymentsList } from "./payments-list";
import { ReminderDrawer } from "./reminder-drawer";
import { TenantActions } from "./tenant-actions";

export const metadata: Metadata = { title: "Tenant · Kiraya" };

export default async function TenantPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();

  const { supabase } = await requireLandlord();
  const [{ data: t }, { data: allCycles }, { data: paymentRows }, { data: promises }, { data: issues }, { data: calls }, { data: messageRows }, reminderRows, { data: links }] = await Promise.all([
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
    .reverse(); // oldest first: arrears are cleared first
  const periodById = new Map(cycles.map((c) => [c.id, c.period]));
  const payments = (paymentRows ?? []).map((p) => ({ ...p, period: periodById.get(p.rent_cycle_id) ?? null }));

  return (
    <div className="space-y-5">
      <div className="space-y-1">
        <Link href="/" className="text-sm text-muted-foreground">
          ← All tenants
        </Link>
        <h1 className="text-2xl font-semibold">{t.name}</h1>
        <p className="text-muted-foreground">
          {t.unit}
          {t.archived_at ? " · Archived" : ""}
          {t.opted_out_at ? " · Reminders paused" : ""}
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center justify-between gap-2">
            <span>{formatMonth(thisMonth)}</span>
            {current ? <StatusBadge status={current.status} /> : null}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-1 text-sm">
          {current ? (
            <>
              <p className="text-lg font-medium">
                {formatINR(current.amount_paid_paise)} <span className="text-muted-foreground">of {formatINR(current.amount_due_paise)} paid</span>
              </p>
              <p className="text-muted-foreground">Due {formatDate(current.due_date)}</p>
              {promise ? (
                <p>
                  Promised {formatINR(promise.amount_paise)} by {formatDate(promise.promised_date)}
                </p>
              ) : null}
              {current.needs_check_reason ? <p>Note: {current.needs_check_reason}</p> : null}
            </>
          ) : (
            <p className="text-muted-foreground">
              No rent this month{t.move_in_date && t.move_in_date > thisMonth ? ` (moves in ${formatDate(t.move_in_date)})` : ""}.
            </p>
          )}
        </CardContent>
      </Card>

      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
        <Detail label="Mobile">
          <a href={`tel:${t.phone}`} className="underline underline-offset-4">
            {t.phone}
          </a>
        </Detail>
        <Detail label="Monthly rent">{formatINR(t.monthly_rent_paise)}</Detail>
        <Detail label="Due day">{t.due_day}</Detail>
        <Detail label="Language">{TENANT_LANGUAGE_LABELS[t.language]}</Detail>
        {t.move_in_date ? <Detail label="Moved in">{formatDate(t.move_in_date)}</Detail> : null}
        {t.notes ? (
          <div className="col-span-2">
            <dt className="text-muted-foreground">Notes</dt>
            <dd className="whitespace-pre-wrap">{t.notes}</dd>
          </div>
        ) : null}
      </dl>

      <div className="grid gap-2">
        {openCycles.length ? <PaymentDrawer tenantId={t.id} cycles={openCycles} today={today} /> : null}
        <ReminderDrawer tenantId={t.id} preview={reminder.ok ? reminder.text : null} reason={reminder.ok ? null : reminder.reason} withLink={paymentsOn} />
        {paymentsOn ? <PaymentLink tenantId={t.id} link={openLink ?? null} blocked={linkCheck.ok ? null : linkCheck.reason} /> : null}
        <Link href={`/tenants/${t.id}/edit`} className={buttonVariants({ variant: "outline", size: "lg", className: "h-11 w-full" })}>
          Edit details
        </Link>
      </div>

      {issues?.length ? (
        <section className="space-y-2">
          <h2 className="font-medium">Open issues</h2>
          <IssuesList tenantId={t.id} issues={issues} />
        </section>
      ) : null}

      <section className="space-y-2">
        <h2 className="font-medium">Calls</h2>
        <CallsList tenantId={t.id} calls={calls ?? []} />
      </section>

      <section className="space-y-2">
        <h2 className="font-medium">WhatsApp</h2>
        <MessagesList messages={(messageRows ?? []).reverse()} />
      </section>

      <section className="space-y-2">
        <h2 className="font-medium">Payments</h2>
        <PaymentsList tenantId={t.id} payments={payments} />
      </section>

      <section className="space-y-2">
        <h2 className="font-medium">Rent history</h2>
        {history.length ? (
          <ul className="divide-y rounded-lg border">
            {history.map((c) => (
              <li key={c.id} className="flex items-center justify-between gap-3 px-3 py-2.5 text-sm">
                <div>
                  <p className="font-medium">{formatMonth(c.period)}</p>
                  <p className="text-muted-foreground">
                    {formatINR(c.amount_paid_paise)} of {formatINR(c.amount_due_paise)} · due {formatDate(c.due_date)}
                  </p>
                </div>
                <StatusBadge status={c.status} />
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">No rent cycles yet.</p>
        )}
      </section>

      <section className="space-y-2">
        <h2 className="font-medium">Manage</h2>
        <TenantActions id={t.id} name={t.name} paused={Boolean(t.opted_out_at)} archived={Boolean(t.archived_at)} />
      </section>
    </div>
  );
}

function Detail({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-muted-foreground">{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}
