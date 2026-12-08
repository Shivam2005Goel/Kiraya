import type { Enums } from "@kiraya/shared";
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
  if (!messages.length) return <p className="text-sm text-muted-foreground">No WhatsApp messages yet.</p>;
  return (
    <ul className="space-y-2">
      {messages.map((m) => {
        const mine = m.direction === "outbound";
        const failed = m.status === "failed";
        return (
          <li key={m.id} className={mine ? "flex justify-end" : "flex justify-start"}>
            <div className={`max-w-[85%] rounded-lg px-3 py-2 text-sm ${mine ? "bg-primary/10" : "bg-muted"} ${failed ? "border border-destructive" : ""}`}>
              <p className="whitespace-pre-wrap break-words">{m.body}</p>
              <p className="mt-1 text-xs text-muted-foreground">
                {callWhen(m)}
                {mine ? ` · ${failed ? (m.summary ?? "Not delivered") : (SENT_LABEL[m.status] ?? m.status)}` : ""}
              </p>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
