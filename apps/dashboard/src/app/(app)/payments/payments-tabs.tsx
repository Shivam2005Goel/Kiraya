"use client";

import { formatDate, formatINR, formatMonth, istToday } from "@kiraya/shared";
import { cn } from "cn";
import { BanknoteIcon, ChevronRightIcon, CreditCardIcon } from "lucide-react";
import Link from "next/link";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

export type GlobalPaymentRow = {
  id: string;
  tenant_id: string;
  amount_paise: number;
  source: "razorpay" | "manual";
  note: string | null;
  razorpay_payment_id: string | null;
  paid_at: string;
  tenant_name: string;
  tenant_unit: string;
  period: string | null;
};

export function PaymentsTabs({ payments }: { payments: GlobalPaymentRow[] }) {
  const razorpay = payments.filter((p) => p.source === "razorpay");
  const manual = payments.filter((p) => p.source === "manual");

  return (
    <Tabs defaultValue="all" className="space-y-4">
      <TabsList variant="pill" aria-label="Filter payments by method">
        <TabsTrigger value="all">
          All <TabBadge count={payments.length} />
        </TabsTrigger>
        <TabsTrigger value="razorpay">
          Online (Razorpay) <TabBadge count={razorpay.length} />
        </TabsTrigger>
        <TabsTrigger value="manual">
          Cash &amp; UPI <TabBadge count={manual.length} />
        </TabsTrigger>
      </TabsList>

      <TabsContent value="all">
        <PaymentRows rows={payments} emptyText="No payments recorded yet." />
      </TabsContent>
      <TabsContent value="razorpay">
        <PaymentRows rows={razorpay} emptyText="No online Razorpay payments yet." />
      </TabsContent>
      <TabsContent value="manual">
        <PaymentRows rows={manual} emptyText="No manual cash or direct UPI payments yet." />
      </TabsContent>
    </Tabs>
  );
}

function PaymentRows({ rows, emptyText }: { rows: GlobalPaymentRow[]; emptyText: string }) {
  if (!rows.length) {
    return (
      <div className="rounded-2xl border border-dashed bg-card/60 px-6 py-12 text-center text-sm text-muted-foreground">
        {emptyText}
      </div>
    );
  }

  return (
    <ul className="space-y-2.5">
      {rows.map((p) => {
        const online = p.source === "razorpay";
        const Icon = online ? CreditCardIcon : BanknoteIcon;
        return (
          <li key={p.id}>
            <Link
              href={`/tenants/${p.tenant_id}?tab=payments`}
              className="group flex items-center justify-between gap-3 rounded-2xl bg-card p-4 text-sm shadow-soft ring-1 ring-foreground/[0.06] transition-all hover:shadow-lift hover:ring-primary/20"
            >
              <div className="flex min-w-0 items-center gap-3.5">
                <span
                  aria-hidden
                  className={cn(
                    "grid size-10 shrink-0 place-items-center rounded-xl ring-1",
                    online
                      ? "bg-blue-50 text-blue-700 ring-blue-600/15"
                      : "bg-emerald-50 text-emerald-700 ring-emerald-600/15",
                  )}
                >
                  <Icon className="size-4" />
                </span>
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="truncate font-semibold text-foreground">{p.tenant_name}</span>
                    <span className="rounded-md bg-muted px-1.5 py-0.5 text-[0.6875rem] font-medium text-muted-foreground">
                      {p.tenant_unit}
                    </span>
                    {p.period ? <span className="text-xs text-muted-foreground">· {formatMonth(p.period)}</span> : null}
                  </div>
                  <p className="truncate text-xs text-muted-foreground">
                    {formatDate(istToday(new Date(p.paid_at)))} ·{" "}
                    {online ? `Razorpay${p.razorpay_payment_id ? ` · ${p.razorpay_payment_id}` : ""}` : p.note || "Cash"}
                  </p>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <span className="text-base font-semibold tracking-tight tabular-nums">{formatINR(p.amount_paise)}</span>
                <ChevronRightIcon
                  aria-hidden
                  className="size-4 text-muted-foreground/50 transition-transform group-hover:translate-x-0.5 group-hover:text-foreground"
                />
              </div>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

function TabBadge({ count }: { count: number }) {
  return (
    <span className="rounded-md bg-muted px-1.5 py-0.5 text-[0.6875rem] leading-none font-semibold text-muted-foreground tabular-nums">
      {count}
    </span>
  );
}
