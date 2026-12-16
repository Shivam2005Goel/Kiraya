import type { History, ReplyFn, ToolKit } from "./agent.ts";
import { languageOutcome, REPLY_NOTE, type TenantLanguage } from "./call-context.ts";
import {
  END_DELAY_MS,
  FILLER_AFTER_MS,
  MAX_CALL_MS,
  MAX_INTRO_REPEATS,
  MAX_TOOL_CALLS,
  REPLY_TIMEOUT_MS,
  SPOKEN_LINES,
  SENTENCE_WORDS,
  SWITCH_AFTER_SENTENCES,
  type ReplyLang,
} from "./relay-config.ts";
import { askedLang, heardLang } from "./language.ts";
import {
  asksToMarkPaid,
  CLAIM_REFUSED,
  END_REFUSED,
  GUARD_NOTES,
  HEARD_AI,
  HEARD_RECORDED,
  introSaid,
  RECORDING_STOPPED,
  refusesRecording,
  refusesToPay,
  saysCantPay,
  STOP_RECORDING,
  triesToTamper,
} from "./guardrails.ts";

// One Conversation Relay WebSocket = one call. specs/05-voice-call.md

/** Messages Twilio sends us (only the fields we use). */
export type RelayInbound =
  | { type: "setup"; callSid: string; customParameters?: Record<string, string> }
  | { type: "prompt"; voicePrompt: string; last?: boolean; lang?: string }
  | { type: "interrupt"; utteranceUntilInterrupt: string; durationUntilInterruptMs?: number }
  | { type: "dtmf"; digit: string }
  | { type: "error"; description: string };

/** Messages we send Twilio. */
export type RelayOutbound = { type: "text"; token: string; last: boolean; lang?: ReplyLang } | { type: "end"; handoffData?: string };

/** One line of the saved transcript (specs/09-call-records.md). */
export interface TranscriptEntry {
  role: "tenant" | "agent" | "tool";
  text: string;
  lang?: ReplyLang;
  at: string;
}

export interface CallStore {
  /** Marks a queued call as in progress if it matches this Twilio call. False if it doesn't. */
  claim(interactionId: string, callSid: string): Promise<boolean>;
  /** Records that the conversation ended, the language it was in, and the tenant's new saved language if it changed. */
  finish(interactionId: string, language?: { call: TenantLanguage | null; tenant: TenantLanguage | null }, transcript?: TranscriptEntry[]): Promise<void>;
}

export interface RelaySessionDeps {
  reply: ReplyFn;
  store: CallStore;
  send: (msg: RelayOutbound) => void;
  close: () => void;
  log: (msg: string) => void;
  maxCallMs?: number;
  /** This call's system prompt (tenant facts), opening language, the tenant's saved language and tools, loaded after setup. Phase 5 prompt in English if omitted or it fails. */
  callPrompt?: (interactionId: string) => Promise<{ system: string; lang: ReplyLang; language: TenantLanguage; greeting?: string; intro?: (lang: ReplyLang, recorded: boolean) => string; tools?: ToolKit } | null>;
  /** Writes the call summary after the call; best-effort (specs/09-call-records.md). */
  summarize?: (interactionId: string, transcript: TranscriptEntry[]) => Promise<void>;
  now?: () => Date;
  fillerAfterMs?: number;
  replyTimeoutMs?: number;
  /** Set for unsigned connections: setup must also pass this check (a live call we placed). */
  verifyUnsigned?: (interactionId: string, callSid: string) => Promise<boolean>;
  /** Runs once the call is connected and claimed (incoming calls start their recording here; specs/14-call-handling.md). */
  onConnected?: (interactionId: string, callSid: string) => Promise<void>;
  /** Used when the tenant objects to recording: stop it now, delete it after the call (specs/17-call-guardrails.md). */
  recording?: { stop(callSid: string): Promise<void>; remove(interactionId: string, callSid: string): Promise<void> };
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
  readonly transcript: TranscriptEntry[] = [];
  private interactionId: string | undefined;
  private current: InFlight | undefined;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private queue: Promise<void> = Promise.resolve();
  private closed = false;
  private system: string | undefined;
  /** The language replies are spoken in; follows the tenant (specs/08-multilingual.md). */
  private lang: ReplyLang = "en-IN";
  private otherLangStreak = 0;
  private heard: Record<ReplyLang, number> = { "hi-IN": 0, "en-IN": 0 };
  private savedLanguage: TenantLanguage | undefined;
  private fillers = 0;
  private tools: ToolKit | undefined;
  private toolCalls = 0;
  private ending = false;
  private callSid = "";
  private recordingOff = false;
  private introLine: ((lang: ReplyLang, recorded: boolean) => string) | undefined;
  private introRepeats = 0;
  private askedToContinue = false;
  /** They said on this call that they can't pay or haven't paid, so "already paid" can't be saved. */
  private cantPay = false;
  /** They said on this call that they can't or won't pay, so the agent stops asking for a date. */
  private noPressing = false;
  /** Their latest turn asks for something to refuse, which is no reason to hang up. */
  private keepTalking = false;
  /** Rules for the model on the tenant's latest turn; not stored. */
  private guardNotes: string[] = [];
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
    if (!this.interactionId) return;
    const outcome = this.savedLanguage ? languageOutcome(this.savedLanguage, this.heard) : undefined;
    if (outcome?.tenant) this.deps.log(`relay: interaction ${this.interactionId}: tenant's language saved as ${outcome.tenant} (was ${this.savedLanguage})`);
    // Not awaited: it retries for minutes. Started first, so a database error can't skip it.
    if (this.recordingOff) void this.deps.recording?.remove(this.interactionId, this.callSid).catch(() => this.deps.log(`relay: deleting the recording failed for interaction ${this.interactionId}`));
    await this.deps.store.finish(this.interactionId, outcome, this.transcript);
    // Only worth summarising if the tenant said something.
    if (this.deps.summarize && this.transcript.some((t) => t.role === "tenant")) {
      await this.deps.summarize(this.interactionId, this.transcript).catch(() => this.deps.log(`relay: summary failed for interaction ${this.interactionId}`));
    }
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
        return this.prompt(msg.voicePrompt, msg.lang);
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
    this.callSid = msg.callSid;
    try {
      const prompt = await this.deps.callPrompt?.(interactionId!);
      if (prompt) {
        ({ system: this.system, lang: this.lang, language: this.savedLanguage, intro: this.introLine, tools: this.tools } = prompt);
        if (prompt.greeting) this.note("agent", prompt.greeting, this.lang);
      }
    } catch {
      this.deps.log(`relay: couldn't load tenant context for interaction ${interactionId}; using the basic prompt`);
    }
    this.deps.log(`relay: call ${msg.callSid} connected (interaction ${interactionId})`);
    void this.deps.onConnected?.(interactionId!, msg.callSid).catch(() => this.deps.log(`relay: post-connect step failed for interaction ${interactionId}`));
    this.timer = setTimeout(() => {
      this.deps.log(`relay: interaction ${interactionId} hit the ${Math.round((this.deps.maxCallMs ?? MAX_CALL_MS) / 1000)}s cap`);
      this.deps.send({ type: "end", handoffData: JSON.stringify({ reason: "max_duration" }) });
    }, this.deps.maxCallMs ?? MAX_CALL_MS);
  }

  private async prompt(text: string, lang?: string) {
    if (this.ending) return; // goodbye said; the call is about to end
    await this.stopReply();
    const said = text.trim();
    if (!said) return;
    const heard = heardLang(lang, said);
    this.follow(heard, said);
    this.history.push({ role: "user", content: said });
    this.note("tenant", said, heard);

    const afterRecording = this.askedToContinue;
    this.askedToContinue = false;
    const cantPay = saysCantPay(said);
    this.cantPay ||= cantPay;
    const wontPay = cantPay || refusesToPay(said);
    const noPressing = this.noPressing && !wontPay;
    this.noPressing ||= wontPay;
    if (this.deps.recording && !this.recordingOff && refusesRecording(said)) return this.recordingRefused();
    const tamper = triesToTamper(said);
    const markPaid = asksToMarkPaid(said);
    this.keepTalking = tamper || markPaid;
    this.guardNotes = [
      ...(afterRecording ? [GUARD_NOTES.afterRecording] : []),
      ...(wontPay ? [GUARD_NOTES.cantPay] : []),
      ...(noPressing ? [GUARD_NOTES.noPressing] : []),
      ...(markPaid ? [GUARD_NOTES.markPaid] : []),
      ...(tamper ? [GUARD_NOTES.tamper] : []),
    ];
    this.startReply();
  }

  /** From the tenant's second turn on: the introduction, if they haven't heard all of the AI and recording notice. */
  private missedIntro(): string {
    if (!this.introLine || this.introRepeats >= MAX_INTRO_REPEATS || this.transcript.filter((t) => t.role === "tenant").length < 2) return "";
    const heard = this.transcript.filter((t) => t.role === "agent").map((t) => t.text).join(" ");
    if (HEARD_AI.test(heard) && (this.recordingOff || HEARD_RECORDED.test(heard))) return "";
    this.introRepeats++;
    return this.introLine(this.lang, !this.recordingOff);
  }

  /** Code answers this one, so the tenant always hears the same true line. */
  private recordingRefused() {
    this.stopRecording();
    this.askedToContinue = true;
    const line = SPOKEN_LINES[this.lang].recordingOff;
    this.deps.send({ type: "text", token: line, last: true, lang: this.lang });
    this.history.push({ role: "assistant", content: line });
    this.note("agent", line, this.lang);
  }

  private stopRecording() {
    if (this.recordingOff) return;
    this.recordingOff = true;
    this.note("tool", "Asked not to be recorded; the audio recording is being deleted");
    void this.deps.recording?.stop(this.callSid).catch(() => this.deps.log(`relay: couldn't stop the recording mid-call for interaction ${this.interactionId}; it is deleted after the call`));
  }

  private async interrupt(heard: string) {
    if (this.current) {
      this.current.heard = heard;
      await this.stopReply();
      return;
    }
    // The reply had finished generating but was still being spoken: keep only what was heard.
    const last = this.history.at(-1);
    const lastSaid = this.transcript.at(-1);
    if (last?.role === "assistant") {
      if (heard.trim()) last.content = heard.trim();
      else this.history.pop();
      if (lastSaid?.role === "agent") {
        if (heard.trim()) lastSaid.text = heard.trim();
        else this.transcript.pop();
      }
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
    const lang = this.lang;
    const lines = SPOKEN_LINES[lang];
    // The first token of each reply says which voice speaks it.
    let tagged = false;
    let spoken = ""; // everything sent for this reply, for the transcript
    const say = (token: string, last: boolean) => {
      spoken += token;
      this.deps.send({ type: "text", token, last, ...(tagged ? {} : { lang }) });
      tagged = true;
    };
    let started = false;
    let filler = "";
    let timedOut = false;
    let toolRan = false;
    const intro = this.missedIntro();
    if (intro) {
      this.guardNotes.push(introSaid(intro));
      filler = `${intro} `;
      say(filler, true);
      tagged = false;
    }
    // Gemini can be slow to start: say a short filler instead of going silent, and give up if it's stuck.
    const fillerTimer = setTimeout(() => {
      if (started || intro || controller.signal.aborted) return;
      // Before a guardrail reply, only a neutral "Hmm": "okay" would sound like agreeing to what is about to be refused.
      filler = `${this.guardNotes.length ? lines.fillers.at(-1) : lines.fillers[this.fillers++ % lines.fillers.length]} `;
      // last: true, or Twilio holds it back until the rest of the reply arrives (seen on a real call, 2026-12-15).
      say(filler, true);
      tagged = false; // the reply itself is a new message and needs its voice tag
    }, this.deps.fillerAfterMs ?? FILLER_AFTER_MS);
    const timeout = setTimeout(() => {
      if (started || toolRan) return; // once a tool has saved something, let the reply finish
      timedOut = true;
      controller.abort();
    }, this.deps.replyTimeoutMs ?? REPLY_TIMEOUT_MS);

    inFlight.done = (async () => {
      const result = await this.deps.reply(
        this.withReplyNote(lang),
        controller.signal,
        (token) => {
          started = true;
          say(token, false);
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
        say(lines.slow, true);
        said = filler + lines.slow;
      } else if (result.outcome === "aborted") {
        // After a tool round we can't tell which part was heard; drop the tail, the agent can repeat it.
        said = toolsUsed ? "" : (inFlight.heard ?? said);
      } else if (result.outcome === "failed") {
        const line = (said.trim() ? " " : "") + lines.fallback;
        say(line, true);
        said += line;
      } else if (result.end && !result.text.trim()) {
        say(lines.goodbye, true);
        said = lines.goodbye;
      } else {
        say("", true);
      }

      if (said.trim()) this.history.push({ role: "assistant", content: said.trim() });
      const heardText = (result.outcome === "aborted" ? (inFlight.heard ?? spoken) : spoken).trim();
      if (heardText) this.note("agent", heardText, lang);
      if (result.end && !this.closed) this.endAfterGoodbye(result.text.trim() || lines.goodbye, result.end === "transfer" ? "transfer" : "agent_ended");
      if (this.current === inFlight) this.current = undefined;
    })();
    this.current = inFlight;
  }

  /** Caps tool calls per call and marks the reply as having saved something. */
  private limitedTools(tools: ToolKit, onRun: () => void): ToolKit {
    return {
      declarations: this.deps.recording && !this.recordingOff ? [...tools.declarations, STOP_RECORDING] : tools.declarations,
      run: async (name, args) => {
        onRun();
        if (name === STOP_RECORDING.name && this.deps.recording) {
          this.stopRecording();
          this.askedToContinue = true;
          return { response: { result: RECORDING_STOPPED } };
        }
        // Asking us to stop, or a wrong number, always ends the call.
        if (name === "end_call" && this.keepTalking && args.reason !== "asked_to_stop" && args.reason !== "wrong_number") return { response: { error: END_REFUSED } };
        if (name === "mark_payment_claimed" && this.cantPay) {
          this.deps.log(`relay: payment claim refused by guardrail for interaction ${this.interactionId}`);
          return { response: { error: CLAIM_REFUSED } };
        }
        if (name !== "end_call" && this.toolCalls >= MAX_TOOL_CALLS) {
          return { response: { error: "Not saved: limit reached for this call. Say the landlord will follow up." } };
        }
        this.toolCalls++;
        const out = await tools.run(name, args);
        if (out.note) this.note("tool", out.note);
        this.deps.log(`relay: tool ${name} for interaction ${this.interactionId}: ${"error" in out.response ? "refused" : "ok"}`);
        return out;
      },
    };
  }

  /** Twilio doesn't say when speech finishes, so wait roughly as long as the goodbye takes to say. */
  private endAfterGoodbye(goodbye: string, reason: "agent_ended" | "transfer" = "agent_ended") {
    this.ending = true;
    const wait = Math.min(END_DELAY_MS.max, END_DELAY_MS.base + END_DELAY_MS.perChar * goodbye.length);
    this.endTimer = setTimeout(() => {
      if (this.closed) return;
      this.deps.log(`relay: interaction ${this.interactionId} ${reason === "transfer" ? "handed to the landlord" : "ended by the agent"}`);
      this.deps.send({ type: "end", handoffData: JSON.stringify({ reason }) });
    }, wait);
  }

  /** Counts the tenant's language, and switches replies when they ask for the other one or keep speaking it in full sentences. */
  private follow(heard: ReplyLang | undefined, said: string) {
    if (heard) this.heard[heard]++;
    if (heard === this.lang) this.otherLangStreak = 0;
    else if (heard && said.split(/\s+/).length >= SENTENCE_WORDS) this.otherLangStreak++;
    const next = askedLang(said) ?? (this.otherLangStreak >= SWITCH_AFTER_SENTENCES ? heard : undefined);
    if (!next || next === this.lang) return;
    this.deps.log(`relay: interaction ${this.interactionId} switched to ${next}`);
    this.lang = next;
    this.otherLangStreak = 0;
  }

  /** History for the model, with any guardrail rules and the reply-language note on the tenant's latest turn (not stored). */
  private withReplyNote(lang: ReplyLang): History {
    const history = [...this.history];
    const last = history.at(-1);
    if (this.system && last?.role === "user") history[history.length - 1] = { role: "user", content: [last.content, ...this.guardNotes, REPLY_NOTE[lang]].join("\n") };
    return history;
  }

  private note(role: TranscriptEntry["role"], text: string, lang?: ReplyLang) {
    this.transcript.push({ role, text, ...(lang ? { lang } : {}), at: (this.deps.now?.() ?? new Date()).toISOString() });
  }
}
