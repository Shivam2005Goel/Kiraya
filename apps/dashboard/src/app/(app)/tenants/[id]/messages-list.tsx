import type { Enums } from "@kiraya/shared";
import { cn } from "cn";
import { CheckCheckIcon, MessageCircleIcon } from "lucide-react";
import { callWhen } from "./call-format";

export type MessageRow = {
  id: string;
  direction: Enums<"interaction_direction">;
  status: Enums<"interaction_status">;
  body: string | null;
  summary: string | null;
  created_at: string;
  started_at: string | null;
};

const SENT_LABEL: Partial<Record<Enums<"interaction_status">, string>> = { queued: "Sending", completed: "Sent" };

/** The WhatsApp conversation, oldest first (specs/10-whatsapp.md). */
export function MessagesList({ messages }: { messages: MessageRow[] }) {
  if (!messages.length) {
    return (
      <div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed bg-card/60 px-6 py-10 text-center text-sm text-muted-foreground">
        <MessageCircleIcon aria-hidden className="size-6 text-muted-foreground/60" />
        <p>No WhatsApp messages yet.</p>
      </div>
    );
  }
  return (
    <div className="rounded-2xl bg-[#f4f1ea]/80 p-4 shadow-soft ring-1 ring-foreground/[0.06] dark:bg-muted/30">
      <ul className="space-y-3">
        {messages.map((m) => {
          const mine = m.direction === "outbound";
          const failed = m.status === "failed";
          return (
            <li key={m.id} className={mine ? "flex justify-end" : "flex justify-start"}>
              <div
                className={cn(
                  "max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm shadow-xs sm:max-w-[75%]",
                  mine
                    ? "rounded-tr-sm bg-emerald-50 text-foreground ring-1 ring-emerald-600/15 dark:bg-emerald-950/60"
                    : "rounded-tl-sm bg-card text-foreground ring-1 ring-foreground/[0.06]",
                  failed && "border border-destructive bg-destructive/5",
                )}
              >
                <p className="whitespace-pre-wrap break-words leading-relaxed">{m.body}</p>
                <p className="mt-1.5 flex items-center justify-end gap-1.5 text-[0.6875rem] text-muted-foreground">
                  <span>{callWhen(m)}</span>
                  {mine ? (
                    <>
                      <span>·</span>
                      <span className={failed ? "font-medium text-destructive" : undefined}>
                        {failed ? (m.summary ?? "Not delivered") : (SENT_LABEL[m.status] ?? m.status)}
                      </span>
                      {!failed && m.status === "completed" ? <CheckCheckIcon aria-hidden className="size-3.5 text-sky-600" /> : null}
                    </>
                  ) : null}
                </p>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
