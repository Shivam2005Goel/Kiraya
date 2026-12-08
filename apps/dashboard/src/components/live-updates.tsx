"use client";

import { formatINR } from "@kiraya/shared";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { toast } from "sonner";
import { browserClient } from "@/lib/supabase/browser";

const TABLES = ["rent_cycles", "payments", "promises", "issues", "interactions", "payment_links"] as const;
const ISSUE_LABELS: Record<string, string> = { payment_claim: "Says paid", dispute: "Dispute", maintenance: "Repair", complaint: "Complaint", other: "Issue" };

/** Re-fetches the page when data changes, and pops up payments and new issues. specs/13-realtime-alerts.md */
export function LiveUpdates({ url, anonKey }: { url: string; anonKey: string }) {
  const router = useRouter();

  useEffect(() => {
    const supabase = browserClient(url, anonKey);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const refresh = () => {
      clearTimeout(timer);
      timer = setTimeout(() => router.refresh(), 1000);
    };
    const open = (tenantId: unknown) => (typeof tenantId === "string" ? { label: "Open", onClick: () => router.push(`/tenants/${tenantId}`) } : undefined);

    let channel = supabase.channel("dashboard");
    for (const table of TABLES) channel = channel.on("postgres_changes", { event: "*", schema: "public", table }, refresh);
    channel = channel
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "payments" }, ({ new: p }) => {
        if (p.source === "razorpay") toast.success(`${formatINR(Number(p.amount_paise))} received online`, { action: open(p.tenant_id) });
      })
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "issues" }, ({ new: i }) => {
        toast(`New: ${ISSUE_LABELS[String(i.kind)] ?? "Issue"}`, { description: String(i.description ?? "").slice(0, 120), action: open(i.tenant_id) });
      });
    channel.subscribe();
    return () => {
      clearTimeout(timer);
      void supabase.removeChannel(channel);
    };
  }, [url, anonKey, router]);

  return null;
}
