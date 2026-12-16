import { BotIcon, FileTextIcon, MicIcon, PhoneCallIcon, UserIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { requireLandlord } from "@/lib/auth.ts";
import { cn } from "@/lib/utils.ts";
import { CALL_STATUS_LABELS, callDuration, callLanguage, callOutcomes, callWhen } from "../../call-format";
import { OutcomeChips } from "../../calls-list";

export const metadata: Metadata = { title: "Call · Kiraya" };

type Entry = { role: "tenant" | "agent" | "tool"; text: string; lang?: string };

export default async function CallPage({ params }: { params: Promise<{ id: string; callId: string }> }) {
  const { id, callId } = await params;
  if (!z.uuid().safeParse(id).success || !z.uuid().safeParse(callId).success) notFound();

  const { supabase } = await requireLandlord();
  const { data: call } = await supabase
    .from("interactions")
    .select(
      "id, status, created_at, started_at, ended_at, language, summary, transcript, twilio_sid, tenants(name, unit), promises(amount_paise, promised_date, status), issues(kind, description)",
    )
    .eq("id", callId)
    .eq("tenant_id", id)
    .eq("channel", "call")
    .maybeSingle();
  if (!call) notFound();

  const transcript = (Array.isArray(call.transcript) ? call.transcript : []) as Entry[];
  // Written by the voice server when the tenant objects (specs/17-call-guardrails.md).
  const notRecorded = transcript.some((t) => t.role === "tool" && t.text.startsWith("Asked not to be recorded"));
  const outcomes = callOutcomes(call);
  const duration = callDuration(call);
  const lang = callLanguage(call.language);

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="space-y-3">
        <Link
          href={`/tenants/${id}?tab=calls`}
          className="inline-flex items-center gap-1 text-sm text-muted-foreground transition-colors hover:text-foreground"
        >
          ← {call.tenants?.name ?? "Tenant"}
        </Link>

        <div className="space-y-4 rounded-3xl bg-card p-5 shadow-soft ring-1 ring-foreground/[0.06] sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-primary/10 text-primary">
                <PhoneCallIcon aria-hidden className="size-5" />
              </span>
              <div>
                <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">Call · {callWhen(call)}</h1>
                <p className="text-sm text-muted-foreground">
                  {call.tenants?.name}
                  {call.tenants?.unit ? ` · ${call.tenants.unit}` : ""}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <span className="rounded-full bg-muted px-2.5 py-1 font-medium text-foreground">
                {CALL_STATUS_LABELS[call.status]}
              </span>
              {duration ? (
                <span className="rounded-full bg-muted px-2.5 py-1 font-medium tabular-nums text-muted-foreground">
                  {duration}
                </span>
              ) : null}
              {lang ? (
                <span className="rounded-full bg-muted px-2.5 py-1 font-medium text-muted-foreground">{lang}</span>
              ) : null}
            </div>
          </div>

          {call.summary ? (
            <div className="rounded-2xl bg-muted/55 p-4 text-sm leading-relaxed text-foreground/85 ring-1 ring-foreground/[0.04]">
              <p className="mb-1 text-xs font-semibold tracking-wide text-muted-foreground uppercase">Call summary</p>
              <p>{call.summary}</p>
            </div>
          ) : null}

          {outcomes.length ? <OutcomeChips outcomes={outcomes} /> : null}
        </div>
      </div>

      {call.status === "completed" && call.twilio_sid ? (
        <section className="space-y-2.5 rounded-3xl bg-card p-5 shadow-soft ring-1 ring-foreground/[0.06]">
          <h2 className="flex items-center gap-2 text-sm font-semibold">
            <MicIcon aria-hidden className="size-4 text-primary" />
            Call recording
          </h2>
          {/* Streamed through /api/recordings, never a Twilio URL. */}
          {notRecorded ? (
            <p className="text-sm text-muted-foreground">The tenant asked not to be recorded, so there is no recording of this call.</p>
          ) : (
            <audio controls preload="none" src={`/api/recordings/${call.id}`} className="w-full">
              Your browser can&apos;t play this recording.
            </audio>
          )}
        </section>
      ) : null}

      <section className="space-y-3 rounded-3xl bg-card p-5 shadow-soft ring-1 ring-foreground/[0.06] sm:p-6">
        <h2 className="flex items-center gap-2 text-sm font-semibold">
          <FileTextIcon aria-hidden className="size-4 text-primary" />
          Transcript
        </h2>
        {transcript.length ? (
          <ol className="space-y-3 pt-1">
            {transcript.map((t, i) =>
              t.role === "tool" ? (
                <li key={i} className="flex justify-center">
                  <span className="rounded-full bg-muted px-3 py-1 text-xs font-medium text-muted-foreground">
                    {t.text}
                  </span>
                </li>
              ) : (
                <li key={i} className={cn("flex items-end gap-2", t.role === "agent" ? "justify-end" : "justify-start")}>
                  {t.role === "tenant" ? (
                    <span
                      aria-hidden
                      className="grid size-7 shrink-0 place-items-center rounded-full bg-muted text-muted-foreground"
                    >
                      <UserIcon className="size-3.5" />
                    </span>
                  ) : null}
                  <p
                    lang={t.lang?.startsWith("hi") ? "hi" : "en"}
                    className={cn(
                      "max-w-[82%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed",
                      t.role === "agent"
                        ? "rounded-br-sm bg-primary text-primary-foreground shadow-xs"
                        : "rounded-bl-sm bg-muted/80 text-foreground ring-1 ring-foreground/[0.04]",
                    )}
                  >
                    <span className="sr-only">{t.role === "agent" ? "AI: " : "Tenant: "}</span>
                    {t.text}
                  </p>
                  {t.role === "agent" ? (
                    <span
                      aria-hidden
                      className="grid size-7 shrink-0 place-items-center rounded-full bg-primary/10 text-primary"
                    >
                      <BotIcon className="size-3.5" />
                    </span>
                  ) : null}
                </li>
              ),
            )}
          </ol>
        ) : (
          <p className="py-4 text-sm text-muted-foreground">
            {call.status === "completed" ? "No transcript for this call." : "The call didn't connect."}
          </p>
        )}
      </section>
    </div>
  );
}
