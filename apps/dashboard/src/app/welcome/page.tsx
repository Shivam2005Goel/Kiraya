import {
  ArrowRightIcon,
  BellRingIcon,
  BotIcon,
  CheckCheckIcon,
  CheckIcon,
  Clock3Icon,
  HandIcon,
  LockIcon,
  MessageCircleIcon,
  PhoneCallIcon,
  ShieldCheckIcon,
  UserPlusIcon,
  WalletIcon,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Brand } from "@/components/brand";
import { cn } from "@/lib/utils";

export const metadata: Metadata = {
  title: "Kiraya · Rent, collected without the chasing",
  description:
    "Kiraya shows who has paid rent this month and follows up with the rest: WhatsApp reminders and polite AI calls in Hindi, English or Hinglish.",
};

const enter = "motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-6 motion-safe:duration-700 motion-safe:fill-mode-both";
const lift = "transition-all duration-300 motion-safe:hover:-translate-y-0.5 hover:shadow-lift";

// Public product page (CLAUDE.md overview). Example tenants below are made up.
export default function WelcomePage() {
  return (
    <div className="min-h-dvh bg-background text-foreground">
      <Nav />
      <main>
        <Hero />
        <HowItWorks />
        <Calls />
        <Safety />
        <Closing />
      </main>
      <footer className="border-t border-border/70">
        <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-4 px-5 py-10 text-sm text-muted-foreground sm:flex-row sm:items-center sm:px-8">
          <Brand />
          <p>Made for landlords in India. Tenants never need an app.</p>
          <p>© 2026 Kiraya</p>
        </div>
      </footer>
    </div>
  );
}

function Nav() {
  return (
    <header className="sticky top-0 z-30 border-b border-border/60 bg-background/75 backdrop-blur-xl backdrop-saturate-150">
      <nav aria-label="Main" className="mx-auto flex h-16 max-w-6xl items-center justify-between px-5 sm:px-8">
        <Link href="/welcome" aria-label="Kiraya" className="rounded-lg">
          <Brand />
        </Link>
        <div className="hidden items-center gap-8 text-sm font-medium text-foreground/70 md:flex">
          <a href="#how" className="transition-colors hover:text-foreground">How it works</a>
          <a href="#calls" className="transition-colors hover:text-foreground">AI calls</a>
          <a href="#safety" className="transition-colors hover:text-foreground">Safety</a>
        </div>
        <Link
          href="/login"
          className="inline-flex h-10 items-center gap-1.5 rounded-full bg-foreground px-4 text-sm font-medium text-background transition-all hover:bg-foreground/85 active:scale-[0.97]"
        >
          Log in
        </Link>
      </nav>
    </header>
  );
}

function Hero() {
  return (
    <section className="relative isolate overflow-hidden">
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(70rem_36rem_at_70%_-10%,oklch(0.88_0.08_264),transparent_65%),radial-gradient(40rem_28rem_at_0%_30%,oklch(0.93_0.05_300),transparent_70%)]" />
      <div className="mx-auto grid lg:min-h-[min(calc(100dvh-4rem),56rem)] max-w-6xl items-center gap-14 px-5 py-16 sm:px-8 lg:grid-cols-[1.05fr_0.95fr] lg:py-10">
        <div className={cn("space-y-7", enter)}>
          <p className="inline-flex items-center gap-2 rounded-full bg-card/80 px-3 py-1 text-xs font-medium text-foreground/75 shadow-soft ring-1 ring-foreground/[0.06] backdrop-blur">
            <span className="size-1.5 rounded-full bg-emerald-500" aria-hidden />
            WhatsApp reminders + AI calls in हिंदी, English, Hinglish
          </p>
          <h1 className="text-[2.6rem] leading-[1.04] font-semibold tracking-[-0.035em] text-balance sm:text-6xl lg:text-[4.25rem]">
            Rent comes in.{" "}
            <span className="bg-linear-to-r from-blue-600 via-indigo-600 to-violet-600 bg-clip-text text-transparent">You don&apos;t chase it.</span>
          </h1>
          <p className="max-w-xl text-lg leading-relaxed text-foreground/70 text-pretty">
            Kiraya shows who has paid this month and follows up with everyone else: a WhatsApp reminder first, then a polite AI call in
            the tenant&apos;s own language. Every promise and payment lands on your phone.
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <Link
              href="/login"
              className="group inline-flex h-12 items-center gap-2 rounded-full bg-primary px-6 text-base font-medium text-primary-foreground shadow-[0_10px_30px_-10px_rgb(37_99_235/0.7)] transition-all hover:bg-primary/90 active:scale-[0.97]"
            >
              Open your dashboard
              <ArrowRightIcon aria-hidden className="size-4 transition-transform group-hover:translate-x-0.5" />
            </Link>
            <a
              href="#how"
              className="inline-flex h-12 items-center rounded-full bg-card px-6 text-base font-medium shadow-soft ring-1 ring-foreground/[0.08] transition-all hover:ring-foreground/20 active:scale-[0.97]"
            >
              How it works
            </a>
          </div>
        </div>
        <div className={cn("relative mx-auto w-full max-w-[22rem] motion-safe:delay-200", enter)}>
          <PhoneDashboard />
          <div className="absolute top-[57%] -right-14 hidden rounded-2xl bg-card px-3.5 py-2.5 text-sm shadow-lift ring-1 ring-foreground/[0.06] sm:block motion-safe:animate-in motion-safe:fade-in motion-safe:zoom-in-95 motion-safe:delay-700 motion-safe:duration-500 motion-safe:fill-mode-both">
            <p className="flex items-center gap-1.5 font-medium">
              <span className="grid size-5 place-items-center rounded-full bg-sky-100 text-sky-700">
                <HandIcon className="size-3" aria-hidden />
              </span>
              Promise saved
            </p>
            <p className="text-xs text-muted-foreground">₹12,000 by 15 Dec · Flat 3A</p>
          </div>
          <div className="absolute -bottom-7 -left-10 hidden rounded-2xl bg-card px-3.5 py-2.5 text-sm shadow-lift ring-1 ring-foreground/[0.06] sm:block motion-safe:animate-in motion-safe:fade-in motion-safe:zoom-in-95 motion-safe:delay-1000 motion-safe:duration-500 motion-safe:fill-mode-both">
            <p className="flex items-center gap-1.5 font-medium">
              <span className="grid size-5 place-items-center rounded-full bg-emerald-100 text-emerald-700">
                <CheckIcon className="size-3" aria-hidden />
              </span>
              ₹18,000 received
            </p>
            <p className="text-xs text-muted-foreground">UPI via payment link · Flat 2B</p>
          </div>
        </div>
      </div>
    </section>
  );
}

const PHONE_ROWS = [
  { name: "Priya Nair", unit: "Flat 2B", rent: "₹18,000", status: "Paid", tone: "emerald" },
  { name: "Ravi Verma", unit: "Flat 3A", rent: "₹24,000", status: "Promised", tone: "sky" },
  { name: "Imran Shaikh", unit: "Flat 1C", rent: "₹15,500", status: "Overdue", tone: "red" },
  { name: "Meera Joshi", unit: "Flat 4D", rent: "₹21,000", status: "Pending", tone: "slate" },
] as const;

const TONES = {
  emerald: "bg-emerald-50 text-emerald-700 ring-emerald-600/20",
  sky: "bg-sky-50 text-sky-800 ring-sky-600/20",
  red: "bg-red-50 text-red-700 ring-red-600/20",
  slate: "bg-slate-100 text-slate-700 ring-slate-600/15",
} as const;

/** The real home screen, drawn in HTML inside a phone frame. */
function PhoneDashboard() {
  return (
    <div
      role="img"
      aria-label="Kiraya on a phone: ₹1,24,500 of ₹1,78,500 collected in December, with tenants marked Paid, Promised, Overdue and Pending"
      className="rounded-[2.6rem] bg-slate-950 p-2.5 shadow-[0_40px_80px_-30px_rgb(15_23_42/0.55)] ring-1 ring-slate-900/10"
    >
      <div className="overflow-hidden rounded-[2.1rem] bg-background">
        <div className="flex items-center justify-between px-5 pt-3 pb-2 text-[0.6875rem] font-semibold">
          <span>9:41</span>
          <span className="h-5 w-20 rounded-full bg-slate-950" />
          <span>5G</span>
        </div>
        <div className="flex items-center justify-between border-b border-border/70 px-4 pb-2.5">
          <Brand className="text-base [&>span:first-child]:size-6 [&>span:first-child]:rounded-md [&>span:first-child]:text-xs" />
          <BellRingIcon className="size-4 text-foreground/70" aria-hidden />
        </div>
        <div className="space-y-3 p-3.5">
          <div className="relative overflow-hidden rounded-2xl bg-linear-to-br from-slate-950 via-slate-900 to-blue-950 p-4 text-white">
            <div className="absolute -top-16 -right-10 size-36 rounded-full bg-blue-500/30 blur-2xl" />
            <div className="relative space-y-2.5">
              <div className="flex items-center justify-between text-[0.6875rem] text-white/70">
                <span>December 2026</span>
                <span className="rounded-full bg-white/10 px-2 py-0.5 font-semibold text-white ring-1 ring-white/15">70%</span>
              </div>
              <p className="text-2xl font-semibold tracking-tight">
                ₹1,24,500 <span className="block text-[0.6875rem] font-normal text-white/70">collected of ₹1,78,500</span>
              </p>
              <div className="h-1.5 overflow-hidden rounded-full bg-white/15">
                <div className="h-full w-[70%] rounded-full bg-linear-to-r from-emerald-400 to-teal-300 motion-safe:animate-in motion-safe:slide-in-from-left-full motion-safe:duration-1000 motion-safe:delay-500 motion-safe:fill-mode-both" />
              </div>
            </div>
          </div>
          <ul className="space-y-2">
            {PHONE_ROWS.map((r) => (
              <li key={r.name} className="flex items-center gap-2.5 rounded-xl bg-card p-2.5 shadow-soft ring-1 ring-foreground/[0.05]">
                <span className="grid size-8 place-items-center rounded-full bg-slate-100 text-[0.6875rem] font-semibold text-slate-700">
                  {r.name.split(" ").map((p) => p[0]).join("")}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[0.8125rem] font-medium">{r.name}</span>
                  <span className="block text-[0.6875rem] text-muted-foreground">
                    {r.unit} · {r.rent}
                  </span>
                </span>
                <span className={cn("rounded-full px-2 py-0.5 text-[0.6875rem] font-medium ring-1", TONES[r.tone])}>{r.status}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}

function SectionHead({ eyebrow, title, body, dark }: { eyebrow: string; title: string; body: string; dark?: boolean }) {
  return (
    <div className="max-w-2xl space-y-4">
      <p className={cn("text-sm font-semibold tracking-wide uppercase", dark ? "text-blue-300" : "text-primary")}>{eyebrow}</p>
      <h2 className="text-4xl leading-[1.08] font-semibold tracking-[-0.03em] text-balance sm:text-5xl">{title}</h2>
      <p className={cn("text-lg leading-relaxed text-pretty", dark ? "text-white/70" : "text-foreground/70")}>{body}</p>
    </div>
  );
}

function HowItWorks() {
  return (
    <section id="how" className="scroll-mt-16">
      <div className="mx-auto flex max-w-6xl flex-col justify-center lg:min-h-[min(100dvh,60rem)] gap-14 px-5 py-24 sm:px-8">
        <SectionHead
          eyebrow="How it works"
          title="Three steps. Then it runs itself."
          body="Add your tenants once. Kiraya sends the reminders, takes the replies and marks the month paid when the money arrives."
        />
        <ol className="grid gap-5 lg:grid-cols-3">
          <Step n={1} icon={UserPlusIcon} title="Add your tenants" body="Name, flat, rent, due day and the language they prefer.">
            <div className="space-y-2.5 text-sm">
              <MiniField label="Tenant" value="Ravi Verma" />
              <div className="grid grid-cols-2 gap-2.5">
                <MiniField label="Rent" value="₹24,000" />
                <MiniField label="Due day" value="5th" />
              </div>
              <div className="flex gap-1.5">
                {["हिंदी", "English", "Hinglish"].map((l, i) => (
                  <span
                    key={l}
                    className={cn(
                      "rounded-full px-2.5 py-1 text-xs font-medium",
                      i === 0 ? "bg-foreground text-background" : "bg-muted text-foreground/70",
                    )}
                  >
                    {l}
                  </span>
                ))}
              </div>
            </div>
          </Step>
          <Step n={2} icon={MessageCircleIcon} title="Kiraya reminds them" body="On WhatsApp, in their language, with a payment link.">
            <div className="space-y-2 rounded-xl bg-[#efe7dd] p-3 text-[0.8125rem] leading-snug">
              <p className="max-w-[88%] rounded-lg rounded-tl-sm bg-white p-2.5 shadow-sm">
                नमस्ते रवि जी, दिसंबर का किराया ₹24,000 बाकी है।{" "}
                <span className="mt-1.5 block rounded-md bg-blue-50 px-2 py-1 text-center font-medium text-blue-700">Pay ₹24,000</span>
              </p>
              <p className="ml-auto max-w-[75%] rounded-lg rounded-tr-sm bg-[#d9fdd3] p-2.5 shadow-sm">15 tak kar dunga</p>
              <p className="max-w-[88%] rounded-lg rounded-tl-sm bg-white p-2.5 shadow-sm">
                Theek hai, 15 Dec note kar liya. Dhanyavaad!
                <CheckCheckIcon aria-hidden className="ml-1 inline size-3.5 text-sky-500" />
              </p>
            </div>
          </Step>
          <Step n={3} icon={WalletIcon} title="They pay, it updates" body="A verified payment marks the month paid and sends a receipt.">
            <div className="space-y-2.5 text-sm">
              <div className="flex items-center justify-between rounded-xl bg-muted/70 p-3">
                <span>
                  <span className="block font-medium">₹24,000 received</span>
                  <span className="text-xs text-muted-foreground">UPI · payment link · 14 Dec</span>
                </span>
                <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700 ring-1 ring-emerald-600/20">Paid</span>
              </div>
              <div className="flex items-center gap-2 rounded-xl border border-dashed p-3 text-xs text-muted-foreground">
                <CheckIcon aria-hidden className="size-4 text-emerald-600" />
                Receipt sent on WhatsApp
              </div>
            </div>
          </Step>
        </ol>
      </div>
    </section>
  );
}

function Step({
  n,
  icon: Icon,
  title,
  body,
  children,
}: {
  n: number;
  icon: typeof UserPlusIcon;
  title: string;
  body: string;
  children: React.ReactNode;
}) {
  return (
    <li className={cn("flex flex-col gap-5 rounded-3xl bg-card p-6 shadow-soft ring-1 ring-foreground/[0.06]", lift)}>
      <div className="flex items-center gap-3">
        <span className="grid size-10 place-items-center rounded-xl bg-primary/10 text-primary">
          <Icon aria-hidden className="size-5" />
        </span>
        <span className="text-sm font-medium text-muted-foreground">Step {n}</span>
      </div>
      <div className="space-y-1.5">
        <h3 className="text-xl font-semibold tracking-tight">{title}</h3>
        <p className="text-foreground/70">{body}</p>
      </div>
      <div aria-hidden className="mt-auto">{children}</div>
    </li>
  );
}

function MiniField({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border bg-background px-3 py-2">
      <span className="block text-[0.6875rem] text-muted-foreground">{label}</span>
      <span className="font-medium">{value}</span>
    </div>
  );
}

function Calls() {
  return (
    <section id="calls" className="scroll-mt-16 bg-slate-950 text-white">
      <div className="relative isolate mx-auto grid max-w-6xl items-center gap-14 overflow-hidden lg:min-h-[min(100dvh,60rem)] px-5 py-24 sm:px-8 lg:grid-cols-2">
        <div aria-hidden className="pointer-events-none absolute top-1/3 right-0 -z-10 size-[36rem] rounded-full bg-blue-600/20 blur-[120px]" />
        <div className="space-y-8">
          <SectionHead
            dark
            eyebrow="AI calls"
            title="Sounds like a person. Says it isn't."
            body="When a reminder isn't enough, Kiraya calls. It speaks Hindi, English or Hinglish, switches when the tenant does, and saves what was agreed."
          />
          <ul className="space-y-3 text-white/80">
            {[
              "Opens by saying it is your AI assistant",
              "Records promises, payment claims and problems",
              "Puts the call through to you when asked",
            ].map((t) => (
              <li key={t} className="flex items-center gap-3">
                <span className="grid size-6 place-items-center rounded-full bg-white/10 ring-1 ring-white/15">
                  <CheckIcon aria-hidden className="size-3.5" />
                </span>
                {t}
              </li>
            ))}
          </ul>
        </div>
        <CallCard />
      </div>
    </section>
  );
}

const WAVE = [0.35, 0.6, 0.9, 0.5, 0.75, 1, 0.55, 0.8, 0.4, 0.7, 0.95, 0.5, 0.65, 0.3, 0.85, 0.6, 0.45, 0.75];

/** A real call, as the tenant page shows it: live audio, transcript, saved outcome. */
function CallCard() {
  return (
    <div className="rounded-3xl bg-white/[0.06] p-5 ring-1 ring-white/10 backdrop-blur sm:p-6">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <span className="relative grid size-11 place-items-center rounded-full bg-emerald-500/15 text-emerald-300">
            <span aria-hidden className="absolute inset-0 rounded-full bg-emerald-400/20 motion-safe:animate-ping" />
            <PhoneCallIcon aria-hidden className="relative size-5" />
          </span>
          <div>
            <p className="font-medium">Ravi Verma · Flat 3A</p>
            <p className="text-sm text-white/60">Call in progress · 0:48</p>
          </div>
        </div>
        <span className="rounded-full bg-white/10 px-2.5 py-1 text-xs font-medium ring-1 ring-white/15">हिंदी</span>
      </div>
      <div aria-hidden className="mt-6 flex h-12 items-center justify-between">
        {WAVE.map((h, i) => (
          <span
            key={i}
            className="w-1.5 origin-center rounded-full bg-linear-to-t from-blue-500 to-violet-400 motion-safe:animate-[wave_1.4s_ease-in-out_infinite]"
            style={{ height: `${h * 100}%`, animationDelay: `${i * 70}ms` }}
          />
        ))}
      </div>
      <div className="mt-6 space-y-3 text-[0.9375rem] leading-relaxed">
        <Line who="AI">नमस्ते रवि जी, मैं किरण, शर्मा जी की AI assistant। दिसंबर के ₹24,000 के बारे में call किया था।</Line>
        <Line who="Ravi">पंद्रह तारीख तक दे दूँगा, थोड़ा late है salary।</Line>
        <Line who="AI">कोई बात नहीं। 15 दिसंबर तक ₹24,000, मैंने note कर लिया है।</Line>
      </div>
      <div className="mt-6 flex flex-wrap gap-2 text-xs font-medium">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-sky-400/15 px-3 py-1.5 text-sky-200 ring-1 ring-sky-300/20">
          <HandIcon aria-hidden className="size-3.5" /> Promise saved · 15 Dec
        </span>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1.5 text-white/80 ring-1 ring-white/15">
          Transcript, summary and recording on the tenant page
        </span>
      </div>
    </div>
  );
}

function Line({ who, children }: { who: "AI" | "Ravi"; children: React.ReactNode }) {
  const ai = who === "AI";
  return (
    <p className={cn("flex gap-3", !ai && "flex-row-reverse text-right")}>
      <span className={cn("mt-0.5 shrink-0 text-xs font-semibold", ai ? "text-blue-300" : "text-white/50")}>{who}</span>
      <span className={cn("rounded-2xl px-3.5 py-2", ai ? "rounded-tl-sm bg-white/[0.08]" : "rounded-tr-sm bg-blue-500/25")}>{children}</span>
    </p>
  );
}

const SAFETY = [
  { icon: BotIcon, title: "Always says it's an AI", body: "Every call and message opens as your AI assistant. No pretending." },
  { icon: Clock3Icon, title: "Calls 9 AM to 8 PM only", body: "One call a day at most, and never at night. Reminders keep the same hours." },
  { icon: ShieldCheckIcon, title: "Only real payments count", body: "A verified Razorpay payment or your own entry marks rent paid. The AI never does." },
  { icon: LockIcon, title: "Private by default", body: "Tenant details stay with you, and anyone who says stop is never contacted again." },
] as const;

function Safety() {
  return (
    <section id="safety" className="scroll-mt-16">
      <div className="mx-auto flex max-w-6xl flex-col justify-center lg:min-h-[min(100dvh,60rem)] gap-14 px-5 py-24 sm:px-8">
        <SectionHead
          eyebrow="Safety"
          title="Firm about rent. Polite about everything."
          body="Kiraya never threatens, never invents an amount or a date, and stops the moment a tenant asks it to."
        />
        <ul className="grid gap-5 sm:grid-cols-2">
          {SAFETY.map(({ icon: Icon, title, body }) => (
            <li key={title} className={cn("flex gap-4 rounded-3xl bg-card p-6 shadow-soft ring-1 ring-foreground/[0.06]", lift)}>
              <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-linear-to-br from-blue-600 to-violet-600 text-white shadow-[0_8px_20px_-8px_rgb(79_70_229/0.7)]">
                <Icon aria-hidden className="size-5" />
              </span>
              <span className="space-y-1">
                <span className="block text-lg font-semibold tracking-tight">{title}</span>
                <span className="block text-foreground/70">{body}</span>
              </span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

function Closing() {
  return (
    <section className="mx-auto max-w-6xl px-5 pb-24 sm:px-8">
      <div className="relative isolate overflow-hidden rounded-[2rem] bg-linear-to-br from-blue-600 via-indigo-600 to-violet-700 px-6 py-16 text-center text-white shadow-lift sm:px-12 sm:py-20">
        <div aria-hidden className="pointer-events-none absolute -top-24 left-1/2 -z-10 size-[30rem] -translate-x-1/2 rounded-full bg-white/20 blur-3xl" />
        <h2 className="mx-auto max-w-2xl text-4xl leading-[1.08] font-semibold tracking-[-0.03em] text-balance sm:text-5xl">
          Your rent register can retire.
        </h2>
        <p className="mx-auto mt-4 max-w-xl text-lg text-white/80">See this month&apos;s rent at a glance, and let Kiraya handle the follow-ups.</p>
        <Link
          href="/login"
          className="group mt-8 inline-flex h-12 items-center gap-2 rounded-full bg-white px-6 text-base font-medium text-slate-900 shadow-lift transition-all hover:bg-white/90 active:scale-[0.97]"
        >
          Open your dashboard
          <ArrowRightIcon aria-hidden className="size-4 transition-transform group-hover:translate-x-0.5" />
        </Link>
      </div>
    </section>
  );
}
