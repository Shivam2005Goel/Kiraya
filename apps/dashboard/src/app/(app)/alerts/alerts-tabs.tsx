"use client";

import { formatDate, formatINR } from "@kiraya/shared";
import { cn } from "cn";
import {
  AlertTriangleIcon,
  CalendarX2Icon,
  CheckCircle2Icon,
  ChevronRightIcon,
  HelpCircleIcon,
  ReceiptIndianRupeeIcon,
  WrenchIcon,
} from "lucide-react";
import Link from "next/link";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { Alerts } from "@/lib/alerts.ts";
import { IssuesList } from "../tenants/[id]/issues-list";

export function AlertsTabs({ alerts }: { alerts: Alerts }) {
  const total =
    alerts.claims.length +
    alerts.disputes.length +
    alerts.brokenPromises.length +
    alerts.needsCheck.length +
    alerts.issues.length;

  if (total === 0) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 rounded-3xl border border-dashed bg-card/70 px-6 py-16 text-center">
        <span className="grid size-12 place-items-center rounded-2xl bg-emerald-50 text-emerald-600 ring-1 ring-emerald-600/15">
          <CheckCircle2Icon aria-hidden className="size-6" />
        </span>
        <div className="space-y-1">
          <p className="text-base font-semibold">All caught up</p>
          <p className="text-sm text-muted-foreground">Nothing needs your attention right now.</p>
        </div>
      </div>
    );
  }

  return (
    <Tabs defaultValue="all" className="space-y-5">
      <TabsList variant="pill" aria-label="Filter alerts by category">
        <TabsTrigger value="all">
          All <TabBadge count={total} />
        </TabsTrigger>
        <TabsTrigger value="claims" className={alerts.claims.length === 0 ? "opacity-60" : undefined}>
          Payments to check <TabBadge count={alerts.claims.length} />
        </TabsTrigger>
        <TabsTrigger value="disputes" className={alerts.disputes.length === 0 ? "opacity-60" : undefined}>
          Disputes <TabBadge count={alerts.disputes.length} />
        </TabsTrigger>
        <TabsTrigger value="promises" className={alerts.brokenPromises.length === 0 ? "opacity-60" : undefined}>
          Broken promises <TabBadge count={alerts.brokenPromises.length} />
        </TabsTrigger>
        <TabsTrigger value="needs_check" className={alerts.needsCheck.length === 0 ? "opacity-60" : undefined}>
          Needs check <TabBadge count={alerts.needsCheck.length} />
        </TabsTrigger>
        <TabsTrigger value="issues" className={alerts.issues.length === 0 ? "opacity-60" : undefined}>
          Other issues <TabBadge count={alerts.issues.length} />
        </TabsTrigger>
      </TabsList>

      <TabsContent value="all" className="space-y-6">
        {alerts.claims.length ? (
          <Section
            icon={ReceiptIndianRupeeIcon}
            title="Payments to check"
            hint="The tenant says they paid. Record it if you got it, then mark resolved."
          >
            <IssuesList issues={alerts.claims} />
          </Section>
        ) : null}

        {alerts.disputes.length ? (
          <Section icon={AlertTriangleIcon} title="Disputes">
            <IssuesList issues={alerts.disputes} />
          </Section>
        ) : null}

        {alerts.brokenPromises.length ? (
          <Section icon={CalendarX2Icon} title="Broken promises" hint="Clears when the month is paid or there's a new promise.">
            <BrokenPromisesList items={alerts.brokenPromises} />
          </Section>
        ) : null}

        {alerts.needsCheck.length ? (
          <Section icon={HelpCircleIcon} title="Needs check">
            <NeedsCheckList items={alerts.needsCheck} />
          </Section>
        ) : null}

        {alerts.issues.length ? (
          <Section icon={WrenchIcon} title="Issues">
            <IssuesList issues={alerts.issues} />
          </Section>
        ) : null}
      </TabsContent>

      <TabsContent value="claims">
        {alerts.claims.length ? (
          <Section
            icon={ReceiptIndianRupeeIcon}
            title="Payments to check"
            hint="The tenant says they paid. Record it if you got it, then mark resolved."
          >
            <IssuesList issues={alerts.claims} />
          </Section>
        ) : (
          <EmptyCategory text="No payment claims waiting for verification." />
        )}
      </TabsContent>

      <TabsContent value="disputes">
        {alerts.disputes.length ? (
          <Section icon={AlertTriangleIcon} title="Disputes">
            <IssuesList issues={alerts.disputes} />
          </Section>
        ) : (
          <EmptyCategory text="No open disputes right now." />
        )}
      </TabsContent>

      <TabsContent value="promises">
        {alerts.brokenPromises.length ? (
          <Section icon={CalendarX2Icon} title="Broken promises" hint="Clears when the month is paid or there's a new promise.">
            <BrokenPromisesList items={alerts.brokenPromises} />
          </Section>
        ) : (
          <EmptyCategory text="No broken payment promises this month." />
        )}
      </TabsContent>

      <TabsContent value="needs_check">
        {alerts.needsCheck.length ? (
          <Section icon={HelpCircleIcon} title="Needs check">
            <NeedsCheckList items={alerts.needsCheck} />
          </Section>
        ) : (
          <EmptyCategory text="No months flagged for manual review." />
        )}
      </TabsContent>

      <TabsContent value="issues">
        {alerts.issues.length ? (
          <Section icon={WrenchIcon} title="Issues">
            <IssuesList issues={alerts.issues} />
          </Section>
        ) : (
          <EmptyCategory text="No open repair requests or complaints." />
        )}
      </TabsContent>
    </Tabs>
  );
}

function TabBadge({ count }: { count: number }) {
  return (
    <span
      className={cn(
        "rounded-md px-1.5 py-0.5 text-[0.6875rem] leading-none font-semibold tabular-nums",
        count > 0 ? "bg-foreground/10 text-foreground" : "bg-muted text-muted-foreground",
      )}
    >
      {count}
    </span>
  );
}

function Section({
  icon: Icon,
  title,
  hint,
  children,
}: {
  icon: typeof WrenchIcon;
  title: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="space-y-3">
      <div className="space-y-0.5">
        <h2 className="flex items-center gap-2 text-base font-semibold tracking-tight">
          <Icon aria-hidden className="size-4 text-primary" />
          {title}
        </h2>
        {hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
      </div>
      {children}
    </section>
  );
}

function BrokenPromisesList({ items }: { items: Alerts["brokenPromises"] }) {
  return (
    <ul className="space-y-2.5">
      {items.map((p) => (
        <li key={p.cycleId}>
          <Link
            href={`/tenants/${p.tenantId}`}
            className="group flex items-center justify-between gap-3 rounded-2xl bg-card p-4 text-sm shadow-soft ring-1 ring-foreground/[0.06] transition-all hover:shadow-lift hover:ring-primary/20"
          >
            <div className="min-w-0 space-y-1">
              <p className="font-semibold">
                {p.name} <span className="font-normal text-muted-foreground">· {p.unit}</span>
              </p>
              <p className="text-muted-foreground tabular-nums">
                Promised {formatINR(p.amount_paise)} by {formatDate(p.promised_date)}
              </p>
            </div>
            <ChevronRightIcon aria-hidden className="size-4 shrink-0 text-muted-foreground/60 transition-transform group-hover:translate-x-0.5" />
          </Link>
        </li>
      ))}
    </ul>
  );
}

function NeedsCheckList({ items }: { items: Alerts["needsCheck"] }) {
  return (
    <ul className="space-y-2.5">
      {items.map((n) => (
        <li key={n.cycleId}>
          <Link
            href={`/tenants/${n.tenantId}`}
            className="group flex items-center justify-between gap-3 rounded-2xl bg-card p-4 text-sm shadow-soft ring-1 ring-foreground/[0.06] transition-all hover:shadow-lift hover:ring-primary/20"
          >
            <div className="min-w-0 space-y-1">
              <p className="font-semibold">
                {n.name} <span className="font-normal text-muted-foreground">· {n.unit}</span>
              </p>
              <p className="break-words text-muted-foreground">{n.reason}</p>
            </div>
            <ChevronRightIcon aria-hidden className="size-4 shrink-0 text-muted-foreground/60 transition-transform group-hover:translate-x-0.5" />
          </Link>
        </li>
      ))}
    </ul>
  );
}

function EmptyCategory({ text }: { text: string }) {
  return (
    <div className="rounded-2xl border border-dashed bg-card/60 px-6 py-10 text-center text-sm text-muted-foreground">
      {text}
    </div>
  );
}
