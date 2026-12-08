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
    .select("id, status, created_at, started_at, ended_at, language, summary, transcript, twilio_sid, tenants(name), promises(amount_paise, promised_date, status), issues(kind, description)")
    .eq("id", callId)
    .eq("tenant_id", id)
    .eq("channel", "call")
    .maybeSingle();
  if (!call) notFound();

  const transcript = (Array.isArray(call.transcript) ? call.transcript : []) as Entry[];
  const outcomes = callOutcomes(call);
  const meta = [CALL_STATUS_LABELS[call.status], callDuration(call), callLanguage(call.language)].filter(Boolean).join(" · ");

  return (
    <div className="space-y-5">
      <div className="space-y-1">
        <Link href={`/tenants/${id}`} className="text-sm text-muted-foreground">
          ← {call.tenants?.name ?? "Tenant"}
        </Link>
        <h1 className="text-2xl font-semibold">Call · {callWhen(call)}</h1>
        <p className="text-muted-foreground">{meta}</p>
      </div>

      {call.summary ? <p className="text-sm">{call.summary}</p> : null}
      {outcomes.length ? <OutcomeChips outcomes={outcomes} /> : null}

      {call.status === "completed" && call.twilio_sid ? (
        <section className="space-y-2">
          <h2 className="font-medium">Recording</h2>
          {/* Streamed through /api/recordings, never a Twilio URL. */}
          <audio controls preload="none" src={`/api/recordings/${call.id}`} className="w-full">
            Your browser can&apos;t play this recording.
          </audio>
        </section>
      ) : null}

      <section className="space-y-2">
        <h2 className="font-medium">Transcript</h2>
        {transcript.length ? (
          <ol className="space-y-2">
            {transcript.map((t, i) =>
              t.role === "tool" ? (
                <li key={i} className="text-center text-xs text-muted-foreground">
                  {t.text}
                </li>
              ) : (
                <li key={i} className={cn("flex", t.role === "agent" ? "justify-end" : "justify-start")}>
                  <p
                    lang={t.lang?.startsWith("hi") ? "hi" : "en"}
                    className={cn("max-w-[85%] rounded-2xl px-3 py-2 text-sm", t.role === "agent" ? "bg-primary text-primary-foreground" : "bg-muted")}
                  >
                    <span className="sr-only">{t.role === "agent" ? "AI: " : "Tenant: "}</span>
                    {t.text}
                  </p>
                </li>
              ),
            )}
          </ol>
        ) : (
          <p className="text-sm text-muted-foreground">{call.status === "completed" ? "No transcript for this call." : "The call didn't connect."}</p>
        )}
      </section>
    </div>
  );
}
