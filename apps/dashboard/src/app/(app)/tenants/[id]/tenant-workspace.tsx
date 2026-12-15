"use client";

import { formatDate, formatINR, formatMonth, type RentStatus } from "@kiraya/shared";
import { cn } from "cn";
import {
  AlertCircleIcon,
  ArrowRightIcon,
  CreditCardIcon,
  HistoryIcon,
  MessageCircleIcon,
  PencilIcon,
  PhoneCallIcon,
  Settings2Icon,
  SparklesIcon,
  StickyNoteIcon,
} from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { StatusBadge } from "@/components/status-badge";
import { buttonVariants } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { CallsList, type CallRow } from "./calls-list";
import { IssuesList, type IssueRow } from "./issues-list";
import { MessagesList, type MessageRow } from "./messages-list";
import { PaymentLink, type OpenLink } from "./payment-link";
import { PaymentsList, type PaymentRow } from "./payments-list";
import { ReminderDrawer } from "./reminder-drawer";
import { TenantActions } from "./tenant-actions";

export type RentHistoryRow = {
  id: string;
  period: string;
  due_date: string;
  amount_due_paise: number;
  amount_paid_paise: number;
  status: RentStatus;
  needs_check_reason: string | null;
};

export type TenantTabKey = "overview" | "payments" | "calls" | "whatsapp" | "manage";

const VALID_TABS: TenantTabKey[] = ["overview", "payments", "calls", "whatsapp", "manage"];

export function TenantWorkspace({
  tenantId,
  tenantName,
  paused,
  archived,
  notes,
  initialTab,
  issues,
  calls,
  messages,
  payments,
  history,
  paymentsOn,
  openLink,
  linkBlocked,
  reminderPreview,
  reminderReason,
}: {
  tenantId: string;
  tenantName: string;
  paused: boolean;
  archived: boolean;
  notes: string | null;
  initialTab?: string;
  issues: IssueRow[];
  calls: CallRow[];
  messages: MessageRow[];
  payments: PaymentRow[];
  history: RentHistoryRow[];
  paymentsOn: boolean;
  openLink: OpenLink | null;
  linkBlocked: string | null;
  reminderPreview: string | null;
  reminderReason: string | null;
}) {
  const startTab: TenantTabKey = VALID_TABS.includes(initialTab as TenantTabKey)
    ? (initialTab as TenantTabKey)
    : "overview";
  const [tab, setTab] = useState<TenantTabKey>(startTab);

  function selectTab(next: TenantTabKey) {
    setTab(next);
    const params = new URLSearchParams(window.location.search);
    if (next === "overview") params.delete("tab");
    else params.set("tab", next);
    window.history.replaceState(null, "", params.size ? `?${params}` : window.location.pathname);
  }

  const latestCall = calls[0];
  const latestPayment = payments[0];

  return (
    <Tabs value={tab} onValueChange={(v) => selectTab(v as TenantTabKey)} className="space-y-5">
      <TabsList variant="underline" aria-label="Tenant sections">
        <TabsTrigger value="overview">
          <SparklesIcon aria-hidden className="size-4" />
          <span>Overview</span>
          {issues.length > 0 ? (
            <span className="grid min-w-5 place-items-center rounded-full bg-destructive px-1.5 py-0.5 text-[0.6875rem] leading-none font-semibold text-white tabular-nums">
              {issues.length}
            </span>
          ) : null}
        </TabsTrigger>
        <TabsTrigger value="payments">
          <CreditCardIcon aria-hidden className="size-4" />
          <span>Payments</span>
          <CountPill count={payments.length} />
        </TabsTrigger>
        <TabsTrigger value="calls">
          <PhoneCallIcon aria-hidden className="size-4" />
          <span>Calls</span>
          <CountPill count={calls.length} />
        </TabsTrigger>
        <TabsTrigger value="whatsapp">
          <MessageCircleIcon aria-hidden className="size-4" />
          <span>Messages</span>
          <CountPill count={messages.length} />
        </TabsTrigger>
        <TabsTrigger value="manage">
          <Settings2Icon aria-hidden className="size-4" />
          <span>Manage</span>
        </TabsTrigger>
      </TabsList>

      {/* OVERVIEW TAB */}
      <TabsContent value="overview" className="space-y-6">
        {issues.length > 0 ? (
          <section className="space-y-3">
            <h2 className="flex items-center gap-2 text-base font-semibold tracking-tight">
              <AlertCircleIcon aria-hidden className="size-4 text-destructive" />
              Open issues ({issues.length})
            </h2>
            <IssuesList tenantId={tenantId} issues={issues} />
          </section>
        ) : null}

        {paymentsOn ? <PaymentLink tenantId={tenantId} link={openLink} blocked={linkBlocked} /> : null}

        {notes ? (
          <section className="rounded-2xl bg-card p-4 shadow-soft ring-1 ring-foreground/[0.06]">
            <h2 className="flex items-center gap-2 text-sm font-semibold">
              <StickyNoteIcon aria-hidden className="size-4 text-muted-foreground" />
              Private notes
            </h2>
            <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-foreground/80">{notes}</p>
          </section>
        ) : null}

        <section className="space-y-3">
          <h2 className="text-base font-semibold tracking-tight">Recent highlights</h2>
          {!latestCall && !latestPayment && !issues.length ? (
            <div className="rounded-2xl border border-dashed bg-card/60 px-6 py-10 text-center text-sm text-muted-foreground">
              No calls, payments, or open issues recorded yet.
            </div>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              <div className="flex flex-col justify-between gap-3 rounded-2xl bg-card p-4 shadow-soft ring-1 ring-foreground/[0.06]">
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                      <PhoneCallIcon aria-hidden className="size-3.5 text-primary" />
                      Latest AI call
                    </span>
                    <button
                      type="button"
                      onClick={() => selectTab("calls")}
                      className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                    >
                      All calls ({calls.length})
                      <ArrowRightIcon aria-hidden className="size-3" />
                    </button>
                  </div>
                  {latestCall ? (
                    <CallsList tenantId={tenantId} calls={[latestCall]} />
                  ) : (
                    <p className="py-4 text-sm text-muted-foreground">No calls yet.</p>
                  )}
                </div>
              </div>

              <div className="flex flex-col justify-between gap-3 rounded-2xl bg-card p-4 shadow-soft ring-1 ring-foreground/[0.06]">
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                      <CreditCardIcon aria-hidden className="size-3.5 text-emerald-600" />
                      Latest payment
                    </span>
                    <button
                      type="button"
                      onClick={() => selectTab("payments")}
                      className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                    >
                      All payments ({payments.length})
                      <ArrowRightIcon aria-hidden className="size-3" />
                    </button>
                  </div>
                  {latestPayment ? (
                    <PaymentsList tenantId={tenantId} payments={[latestPayment]} />
                  ) : (
                    <p className="py-4 text-sm text-muted-foreground">No payments recorded yet.</p>
                  )}
                </div>
              </div>
            </div>
          )}
        </section>
      </TabsContent>

      {/* PAYMENTS & RENT HISTORY TAB */}
      <TabsContent value="payments" className="space-y-6">
        {paymentsOn ? <PaymentLink tenantId={tenantId} link={openLink} blocked={linkBlocked} /> : null}

        <div className="grid items-start gap-6 lg:grid-cols-2">
          <section className="space-y-3">
            <h2 className="flex items-center gap-2 text-base font-semibold tracking-tight">
              <CreditCardIcon aria-hidden className="size-4 text-primary" />
              Recorded payments
            </h2>
            <PaymentsList tenantId={tenantId} payments={payments} />
          </section>

          <section className="space-y-3">
            <h2 className="flex items-center gap-2 text-base font-semibold tracking-tight">
              <HistoryIcon aria-hidden className="size-4 text-primary" />
              Monthly rent ledger
            </h2>
            {history.length ? (
              <ul className="space-y-2.5">
                {history.map((c) => {
                  const pct =
                    c.amount_due_paise > 0
                      ? Math.min(100, Math.round((c.amount_paid_paise / c.amount_due_paise) * 100))
                      : 0;
                  return (
                    <li
                      key={c.id}
                      className="space-y-2 rounded-2xl bg-card p-3.5 text-sm shadow-soft ring-1 ring-foreground/[0.06]"
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div>
                          <p className="font-semibold">{formatMonth(c.period)}</p>
                          <p className="text-xs text-muted-foreground tabular-nums">
                            {formatINR(c.amount_paid_paise)} of {formatINR(c.amount_due_paise)} · due {formatDate(c.due_date)}
                          </p>
                        </div>
                        <StatusBadge status={c.status} />
                      </div>
                      <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                        <div
                          className={cn(
                            "h-full rounded-full transition-all",
                            c.status === "paid" ? "bg-emerald-500" : "bg-primary",
                          )}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <div className="rounded-2xl border border-dashed bg-card/60 px-6 py-10 text-center text-sm text-muted-foreground">
                No rent cycles yet.
              </div>
            )}
          </section>
        </div>
      </TabsContent>

      {/* CALLS TAB */}
      <TabsContent value="calls" className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-base font-semibold tracking-tight">
            <PhoneCallIcon aria-hidden className="size-4 text-primary" />
            AI voice calls
          </h2>
          <span className="text-xs text-muted-foreground">Click a call to listen &amp; read transcript</span>
        </div>
        <CallsList tenantId={tenantId} calls={calls} />
      </TabsContent>

      {/* MESSAGES TAB */}
      <TabsContent value="whatsapp" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-base font-semibold tracking-tight">
              <MessageCircleIcon aria-hidden className="size-4 text-emerald-600" />
              Messages
            </h2>
            <p className="text-xs text-muted-foreground">Reminders, payment links and receipts sent by SMS.</p>
          </div>
          <ReminderDrawer
            tenantId={tenantId}
            preview={reminderPreview}
            reason={reminderReason}
            withLink={paymentsOn}
            showReason={false}
          />
        </div>
        {!reminderPreview && reminderReason ? (
          <p className="text-xs text-muted-foreground">{reminderReason}</p>
        ) : null}
        <MessagesList messages={messages} />
      </TabsContent>

      {/* MANAGE TAB */}
      <TabsContent value="manage" className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-card p-5 shadow-soft ring-1 ring-foreground/[0.06]">
          <div className="space-y-1">
            <h2 className="font-semibold">Tenant profile</h2>
            <p className="text-sm text-muted-foreground">Update name, mobile number, flat, monthly rent, or due day.</p>
          </div>
          <Link
            href={`/tenants/${tenantId}/edit`}
            className={buttonVariants({ variant: "outline", size: "lg", className: "h-10.5 gap-1.5 rounded-xl px-4" })}
          >
            <PencilIcon aria-hidden className="size-4" />
            Edit details
          </Link>
        </div>

        <TenantActions id={tenantId} name={tenantName} paused={paused} archived={archived} />
      </TabsContent>
    </Tabs>
  );
}

function CountPill({ count }: { count: number }) {
  return (
    <span className="rounded-md bg-muted px-1.5 py-0.5 text-[0.6875rem] leading-none font-semibold text-muted-foreground tabular-nums">
      {count}
    </span>
  );
}
