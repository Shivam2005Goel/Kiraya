"use client";

import type { Enums } from "@kiraya/shared";
import { cn } from "cn";
import { ArrowDownLeftIcon, ArrowUpRightIcon, ChevronRightIcon, MessageCircleIcon, PhoneCallIcon, PhoneMissedIcon } from "lucide-react";
import Link from "next/link";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { CALL_STATUS_LABELS, callDuration, callLanguage, callOutcomes, callWhen, type CallOutcomeRows } from "../tenants/[id]/call-format";
import { OutcomeChips } from "../tenants/[id]/calls-list";

export type ActivityCallRow = CallOutcomeRows & {
  id: string;
  tenant_id: string;
  tenant_name: string;
  tenant_unit: string;
  status: Enums<"interaction_status">;
  created_at: string;
  started_at: string | null;
  ended_at: string | null;
  language: Enums<"tenant_language"> | null;
  summary: string | null;
};

export type ActivityMessageRow = {
  id: string;
  tenant_id: string;
  tenant_name: string;
  tenant_unit: string;
  direction: Enums<"interaction_direction">;
  status: Enums<"interaction_status">;
  body: string | null;
  summary: string | null;
  created_at: string;
  started_at: string | null;
};

export function ActivityTabs({ calls, messages }: { calls: ActivityCallRow[]; messages: ActivityMessageRow[] }) {
  return (
    <Tabs defaultValue="calls" className="space-y-4">
      <TabsList variant="pill" aria-label="Switch communication channel">
        <TabsTrigger value="calls">
          <PhoneCallIcon aria-hidden className="size-4" />
          AI Calls
          <TabBadge count={calls.length} />
        </TabsTrigger>
        <TabsTrigger value="whatsapp">
          <MessageCircleIcon aria-hidden className="size-4" />
          WhatsApp
          <TabBadge count={messages.length} />
        </TabsTrigger>
      </TabsList>

      <TabsContent value="calls">
        {calls.length ? (
          <ul className="space-y-2.5">
            {calls.map((c) => {
              const outcomes = callOutcomes(c);
              const duration = callDuration(c);
              const lang = callLanguage(c.language);
              const ok = c.status === "completed";
              const Icon = ok ? PhoneCallIcon : PhoneMissedIcon;
              return (
                <li key={c.id}>
                  <Link
                    href={`/tenants/${c.tenant_id}/calls/${c.id}`}
                    className="group flex items-start gap-3.5 rounded-2xl bg-card p-4 text-sm shadow-soft ring-1 ring-foreground/[0.06] transition-all hover:shadow-lift hover:ring-primary/20"
                  >
                    <span
                      aria-hidden
                      className={cn(
                        "grid size-10 shrink-0 place-items-center rounded-xl ring-1",
                        ok ? "bg-emerald-50 text-emerald-700 ring-emerald-600/15" : "bg-slate-100 text-slate-600 ring-slate-600/10",
                      )}
                    >
                      <Icon className="size-4" />
                    </span>
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold">{c.tenant_name}</span>
                          {c.tenant_unit ? (
                            <span className="rounded-md bg-muted px-1.5 py-0.5 text-[0.6875rem] font-medium text-muted-foreground">
                              {c.tenant_unit}
                            </span>
                          ) : null}
                          <span className="text-xs text-muted-foreground">· {callWhen(c)}</span>
                        </div>
                        <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                          <span className="rounded-md bg-muted px-2 py-0.5 font-medium text-foreground/80">
                            {CALL_STATUS_LABELS[c.status]}
                          </span>
                          {duration ? <span className="tabular-nums">{duration}</span> : null}
                          {lang ? <span>· {lang}</span> : null}
                        </div>
                      </div>
                      {c.summary ? <p className="line-clamp-2 leading-relaxed text-muted-foreground">{c.summary}</p> : null}
                      {outcomes.length ? <OutcomeChips outcomes={outcomes} /> : null}
                    </div>
                    <ChevronRightIcon
                      aria-hidden
                      className="mt-1 size-4 shrink-0 text-muted-foreground/50 transition-transform group-hover:translate-x-0.5 group-hover:text-foreground"
                    />
                  </Link>
                </li>
              );
            })}
          </ul>
        ) : (
          <EmptyState text="No AI calls logged yet." />
        )}
      </TabsContent>

      <TabsContent value="whatsapp">
        {messages.length ? (
          <ul className="space-y-2.5">
            {messages.map((m) => {
              const outbound = m.direction === "outbound";
              const DirIcon = outbound ? ArrowUpRightIcon : ArrowDownLeftIcon;
              const failed = m.status === "failed";
              return (
                <li key={m.id}>
                  <Link
                    href={`/tenants/${m.tenant_id}?tab=whatsapp`}
                    className="group flex items-start gap-3.5 rounded-2xl bg-card p-4 text-sm shadow-soft ring-1 ring-foreground/[0.06] transition-all hover:shadow-lift hover:ring-primary/20"
                  >
                    <span
                      aria-hidden
                      className={cn(
                        "grid size-10 shrink-0 place-items-center rounded-xl ring-1",
                        outbound
                          ? "bg-emerald-50 text-emerald-700 ring-emerald-600/15"
                          : "bg-sky-50 text-sky-700 ring-sky-600/15",
                      )}
                    >
                      <DirIcon className="size-4" />
                    </span>
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold">{m.tenant_name}</span>
                          {m.tenant_unit ? (
                            <span className="rounded-md bg-muted px-1.5 py-0.5 text-[0.6875rem] font-medium text-muted-foreground">
                              {m.tenant_unit}
                            </span>
                          ) : null}
                          <span className="text-xs text-muted-foreground">· {outbound ? "Sent" : "Received"}</span>
                        </div>
                        <span className={cn("text-xs", failed ? "font-medium text-destructive" : "text-muted-foreground")}>
                          {callWhen(m)}
                          {failed ? ` · ${m.summary ?? "Failed"}` : ""}
                        </span>
                      </div>
                      <p className="line-clamp-2 break-words leading-relaxed text-muted-foreground">{m.body}</p>
                    </div>
                    <ChevronRightIcon
                      aria-hidden
                      className="mt-1 size-4 shrink-0 text-muted-foreground/50 transition-transform group-hover:translate-x-0.5 group-hover:text-foreground"
                    />
                  </Link>
                </li>
              );
            })}
          </ul>
        ) : (
          <EmptyState text="No WhatsApp messages logged yet." />
        )}
      </TabsContent>
    </Tabs>
  );
}

function TabBadge({ count }: { count: number }) {
  return (
    <span className="rounded-md bg-muted px-1.5 py-0.5 text-[0.6875rem] leading-none font-semibold text-muted-foreground tabular-nums">
      {count}
    </span>
  );
}

function EmptyState({ text }: { text: string }) {
  return (
    <div className="rounded-2xl border border-dashed bg-card/60 px-6 py-12 text-center text-sm text-muted-foreground">
      {text}
    </div>
  );
}
