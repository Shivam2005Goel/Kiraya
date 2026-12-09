import { formatINR } from "@kiraya/shared";
import { BanknoteIcon, CreditCardIcon, WalletIcon } from "lucide-react";
import type { Metadata } from "next";
import { requireLandlord } from "@/lib/auth.ts";
import { PaymentsTabs, type GlobalPaymentRow } from "./payments-tabs";

export const metadata: Metadata = { title: "Payments · Kiraya" };

export default async function PaymentsPage() {
  const { supabase } = await requireLandlord();
  const { data } = await supabase
    .from("payments")
    .select("id, tenant_id, amount_paise, source, note, razorpay_payment_id, paid_at, tenants(name, unit), rent_cycles(period)")
    .order("paid_at", { ascending: false })
    .limit(100);

  const payments: GlobalPaymentRow[] = (data ?? []).map((p) => ({
    id: p.id,
    tenant_id: p.tenant_id,
    amount_paise: p.amount_paise,
    source: p.source,
    note: p.note,
    razorpay_payment_id: p.razorpay_payment_id,
    paid_at: p.paid_at,
    tenant_name: p.tenants?.name ?? "Tenant",
    tenant_unit: p.tenants?.unit ?? "",
    period: p.rent_cycles?.period ?? null,
  }));

  const totalPaise = payments.reduce((sum, p) => sum + p.amount_paise, 0);
  const razorpayRows = payments.filter((p) => p.source === "razorpay");
  const manualRows = payments.filter((p) => p.source === "manual");
  const razorpayPaise = razorpayRows.reduce((sum, p) => sum + p.amount_paise, 0);
  const manualPaise = manualRows.reduce((sum, p) => sum + p.amount_paise, 0);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Payments</h1>
        <p className="mt-0.5 text-sm text-muted-foreground">
          All Razorpay payment links and manual cash or UPI entries across your properties.
        </p>
      </div>

      <dl className="grid gap-3 sm:grid-cols-3">
        <StatCard
          icon={WalletIcon}
          label="Recent total"
          value={formatINR(totalPaise)}
          sub={`${payments.length} ${payments.length === 1 ? "payment" : "payments"}`}
          tone="primary"
        />
        <StatCard
          icon={CreditCardIcon}
          label="Online (Razorpay)"
          value={formatINR(razorpayPaise)}
          sub={`${razorpayRows.length} verified`}
          tone="blue"
        />
        <StatCard
          icon={BanknoteIcon}
          label="Cash & UPI"
          value={formatINR(manualPaise)}
          sub={`${manualRows.length} recorded`}
          tone="emerald"
        />
      </dl>

      <PaymentsTabs payments={payments} />
    </div>
  );
}

function StatCard({
  icon: Icon,
  label,
  value,
  sub,
  tone,
}: {
  icon: typeof WalletIcon;
  label: string;
  value: string;
  sub: string;
  tone: "primary" | "blue" | "emerald";
}) {
  const iconTone =
    tone === "emerald"
      ? "bg-emerald-50 text-emerald-700 ring-emerald-600/15"
      : tone === "blue"
        ? "bg-blue-50 text-blue-700 ring-blue-600/15"
        : "bg-primary/10 text-primary ring-primary/15";

  return (
    <div className="flex items-center gap-3.5 rounded-2xl bg-card p-4 shadow-soft ring-1 ring-foreground/[0.06]">
      <span aria-hidden className={`grid size-11 shrink-0 place-items-center rounded-xl ring-1 ${iconTone}`}>
        <Icon className="size-5" />
      </span>
      <div className="min-w-0">
        <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
        <dd className="text-xl font-semibold tracking-tight tabular-nums">{value}</dd>
        <dd className="text-xs text-muted-foreground">{sub}</dd>
      </div>
    </div>
  );
}
