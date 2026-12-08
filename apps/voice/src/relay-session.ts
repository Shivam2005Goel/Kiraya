import type { History, ReplyFn, ToolKit } from "./agent.ts";
import { END_DELAY_MS, FILLER_AFTER_MS, MAX_CALL_MS, MAX_TOOL_CALLS, REPLY_TIMEOUT_MS, SPOKEN_LINES, type SpokenLines } from "./relay-config.ts";

// One Conversation Relay WebSocket = one call. specs/05-voice-call.md

/** Messages Twilio sends us (only the fields we use). */
export type RelayInbound =
  | { type: "setup"; callSid: string; customParameters?: Record<string, string> }
  | { type: "prompt"; voicePrompt: string; last?: boolean }
  | { type: "interrupt"; utteranceUntilInterrupt: string; durationUntilInterruptMs?: number }
  | { type: "dtmf"; digit: string }
  | { type: "error"; description: string };

/** Messages we send Twilio. */
export type RelayOutbound = { type: "text"; token: string; last: boolean } | { type: "end"; handoffData?: string };

export interface CallStore {
  /** Marks a queued call as in progress if it matches this Twilio call. False if it doesn't. */
  claim(interactionId: string, callSid: string): Promise<boolean>;
  /** Records that the conversation ended. */
  finish(interactionId: string): Promise<void>;
}

export interface RelaySessionDeps {
  reply: ReplyFn;
  store: CallStore;
  send: (msg: RelayOutbound) => void;
  close: () => void;
  log: (msg: string) => void;
  maxCallMs?: number;
  /** This call's system prompt (tenant facts) and spoken lines, loaded after setup. Phase 5 prompt and English lines if omitted or it fails. */
  callPrompt?: (interactionId: string) => Promise<{ system: string; lines: SpokenLines; tools?: ToolKit } | null>;
  fillerAfterMs?: number;
  replyTimeoutMs?: number;
  /** Set for unsigned connections: setup must also pass this check (a live call we placed). */
  verifyUnsigned?: (interactionId: string, callSid: string) => Promise<boolean>;
}

interface InFlight {
  controller: AbortController;
  /** What the tenant actually heard, set by an interrupt. */
  heard?: string;
  done: Promise<void>;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export class RelaySession {
  readonly history: History = [];
  private interactionId: string | undefined;
  private current: InFlight | undefined;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private queue: Promise<void> = Promise.resolve();
  private closed = false;
  private system: string | undefined;
  private lines: SpokenLines = SPOKEN_LINES.en;
  private fillers = 0;
  private tools: ToolKit | undefined;
  private toolCalls = 0;
  private ending = false;
  private endTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(private readonly deps: RelaySessionDeps) {}

  /** Feed a raw WebSocket message. Messages are handled one at a time, in order. */
  receive(raw: string): Promise<void> {
    this.queue = this.queue.then(() => this.handle(raw)).catch((err: unknown) => {
      this.deps.log(`relay handler error: ${err instanceof Error ? err.name : "unknown"}`);
    });
    return this.queue;
  }

  /** Call when the socket closes. */
  async closeSession(): Promise<void> {
    if (this.closed) return;
    this.closed = true;
    clearTimeout(this.timer);
    clearTimeout(this.endTimer);
    const inFlight = this.current;
    inFlight?.controller.abort();
    await inFlight?.done;
    if (this.interactionId) await this.deps.store.finish(this.interactionId);
  }

  /** Resolves when the reply in progress (if any) has finished. For tests. */
  async idle(): Promise<void> {
    await this.queue;
    await this.current?.done;
  }

  private async handle(raw: string) {
    if (this.closed) return;
    let msg: RelayInbound;
    try {
      msg = JSON.parse(raw) as RelayInbound;
    } catch {
      return this.deps.log("relay: ignored non-JSON message");
    }

    if (msg.type === "setup") return this.setup(msg);
    if (!this.interactionId) return; // nothing before a valid setup

    switch (msg.type) {
      case "prompt":
        return this.prompt(msg.voicePrompt);
      case "interrupt":
        return this.interrupt(msg.utteranceUntilInterrupt);
      case "error":
        return this.deps.log(`relay error from Twilio: ${String(msg.description).slice(0, 200)}`);
      default:
        return; // dtmf and anything new: ignored in phase 5
    }
  }

  private async setup(msg: Extract<RelayInbound, { type: "setup" }>) {
    if (this.interactionId) return;
    const interactionId = msg.customParameters?.interactionId;
    const valid = typeof interactionId === "string" && UUID.test(interactionId) && typeof msg.callSid === "string";
    const verified = valid && (!this.deps.verifyUnsigned || (await this.deps.verifyUnsigned(interactionId, msg.callSid)));
    const claimed = verified && (await this.deps.store.claim(interactionId!, msg.callSid));
    if (!claimed) {
      this.deps.log(`relay: rejected setup for call ${String(msg.callSid)}`);
      this.closed = true;
      this.deps.close();
      return;
    }
    this.interactionId = interactionId;
    try {
      const prompt = await this.deps.callPrompt?.(interactionId!);
      if (prompt) ({ system: this.system, lines: this.lines, tools: this.tools } = prompt);
    } catch {
      this.deps.log(`relay: couldn't load tenant context for interaction ${interactionId}; using the basic prompt`);
    }
    this.deps.log(`relay: call ${msg.callSid} connected (interaction ${interactionId})`);
    this.timer = setTimeout(() => {
      this.deps.log(`relay: interaction ${interactionId} hit the ${Math.round((this.deps.maxCallMs ?? MAX_CALL_MS) / 1000)}s cap`);
      this.deps.send({ type: "end", handoffData: JSON.stringify({ reason: "max_duration" }) });
    }, this.deps.maxCallMs ?? MAX_CALL_MS);
  }

  private async prompt(text: string) {
    if (this.ending) return; // goodbye said; the call is about to end
    await this.stopReply();
    const said = text.trim();
    if (!said) return;
    this.history.push({ role: "user", content: said });
    this.startReply();
  }

  private async interrupt(heard: string) {
    if (this.current) {
      this.current.heard = heard;
      await this.stopReply();
      return;
    }
    // The reply had finished generating but was still being spoken: keep only what was heard.
    const last = this.history.at(-1);
    if (last?.role === "assistant") {
      if (heard.trim()) last.content = heard.trim();
      else this.history.pop();
    }
  }

  private async stopReply() {
    const inFlight = this.current;
    if (!inFlight) return;
    inFlight.controller.abort();
    await inFlight.done;
  }

  private startReply() {
    const controller = new AbortController();
    const inFlight: InFlight = { controller, done: Promise.resolve() };
    const lines = this.lines;
    let started = false;
    let filler = "";
    let timedOut = false;
    let toolRan = false;
    // Gemini can be slow to start: say a short filler instead of going silent, and give up if it's stuck.
    const fillerTimer = setTimeout(() => {
      if (started || controller.signal.aborted) return;
      filler = `${lines.fillers[this.fillers++ % lines.fillers.length]} `;
      this.deps.send({ type: "text", token: filler, last: false });
    }, this.deps.fillerAfterMs ?? FILLER_AFTER_MS);
    const timeout = setTimeout(() => {
      if (started || toolRan) return; // once a tool has saved something, let the reply finish
      timedOut = true;
      controller.abort();
    }, this.deps.replyTimeoutMs ?? REPLY_TIMEOUT_MS);

    inFlight.done = (async () => {
      const result = await this.deps.reply(
        [...this.history],
        controller.signal,
        (token) => {
          started = true;
          this.deps.send({ type: "text", token, last: false });
        },
        this.system,
        this.tools && this.limitedTools(this.tools, () => (toolRan = true)),
      );
      clearTimeout(fillerTimer);
      clearTimeout(timeout);

      // Tool turns stay in history even if the reply was cut short: what they saved is real.
      if (result.turns) this.history.push(...result.turns);
      const toolsUsed = !!result.turns;
      let said = (toolsUsed ? "" : filler) + (result.finalText ?? result.text);
      if (timedOut) {
        this.deps.send({ type: "text", token: lines.slow, last: true });
        said = filler + lines.slow;
      } else if (result.outcome === "aborted") {
        // After a tool round we can't tell which part was heard; drop the tail, the agent can repeat it.
        said = toolsUsed ? "" : (inFlight.heard ?? said);
      } else if (result.outcome === "failed") {
        const line = (said.trim() ? " " : "") + lines.fallback;
        this.deps.send({ type: "text", token: line, last: true });
        said += line;
      } else if (result.end && !result.text.trim()) {
        this.deps.send({ type: "text", token: lines.goodbye, last: true });
        said = lines.goodbye;
      } else {
        this.deps.send({ type: "text", token: "", last: true });
      }

      if (said.trim()) this.history.push({ role: "assistant", content: said.trim() });
      if (result.end && !this.closed) this.endAfterGoodbye(result.text.trim() || lines.goodbye);
      if (this.current === inFlight) this.current = undefined;
    })();
    this.current = inFlight;
  }

  /** Caps tool calls per call and marks the reply as having saved something. */
  private limitedTools(tools: ToolKit, onRun: () => void): ToolKit {
    return {
      declarations: tools.declarations,
      run: async (name, args) => {
        onRun();
        if (name !== "end_call" && this.toolCalls >= MAX_TOOL_CALLS) {
          return { response: { error: "Not saved: limit reached for this call. Say the landlord will follow up." } };
        }
        this.toolCalls++;
        const out = await tools.run(name, args);
        this.deps.log(`relay: tool ${name} for interaction ${this.interactionId}: ${"error" in out.response ? "refused" : "ok"}`);
        return out;
      },
    };
  }

  /** Twilio doesn't say when speech finishes, so wait roughly as long as the goodbye takes to say. */
  private endAfterGoodbye(goodbye: string) {
    this.ending = true;
    const wait = Math.min(END_DELAY_MS.max, END_DELAY_MS.base + END_DELAY_MS.perChar * goodbye.length);
    this.endTimer = setTimeout(() => {
      if (this.closed) return;
      this.deps.log(`relay: interaction ${this.interactionId} ended by the agent`);
      this.deps.send({ type: "end", handoffData: JSON.stringify({ reason: "agent_ended" }) });
    }, wait);
  }
}
