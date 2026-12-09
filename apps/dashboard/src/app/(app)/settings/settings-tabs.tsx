"use client";

import { BotIcon, CheckCircle2Icon, Clock3Icon, KeyRoundIcon, Link2Icon, MessageCircleIcon, PhoneCallIcon, ShieldCheckIcon, UserIcon } from "lucide-react";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

export function SettingsTabs({
  name,
  email,
  phone,
  memberSince,
  twilioReady,
  razorpayReady,
}: {
  name: string;
  email: string;
  phone: string | null;
  memberSince: string;
  twilioReady: boolean;
  razorpayReady: boolean;
}) {
  return (
    <Tabs defaultValue="account" className="space-y-5">
      <TabsList variant="pill" aria-label="Settings sections">
        <TabsTrigger value="account">
          <UserIcon aria-hidden className="size-4" />
          Account
        </TabsTrigger>
        <TabsTrigger value="channels">
          <BotIcon aria-hidden className="size-4" />
          Automation &amp; Channels
        </TabsTrigger>
      </TabsList>

      <TabsContent value="account" className="space-y-4">
        <section className="rounded-3xl bg-card p-5 shadow-soft ring-1 ring-foreground/[0.06] sm:p-6">
          <h2 className="text-base font-semibold">Landlord profile</h2>
          <dl className="mt-4 grid gap-4 text-sm sm:grid-cols-2">
            <InfoItem label="Name" value={name} />
            <InfoItem label="Email" value={email || "Not set"} />
            <InfoItem label="Phone" value={phone || "Not set"} />
            <InfoItem label="Member since" value={memberSince} />
          </dl>
        </section>

        <section className="flex flex-wrap items-center justify-between gap-4 rounded-3xl bg-card p-5 shadow-soft ring-1 ring-foreground/[0.06] sm:p-6">
          <div className="space-y-1">
            <h2 className="flex items-center gap-2 text-base font-semibold">
              <KeyRoundIcon aria-hidden className="size-4 text-primary" />
              Password &amp; security
            </h2>
            <p className="text-sm text-muted-foreground">Update your landlord account password.</p>
          </div>
          <Link href="/account/password" className={buttonVariants({ variant: "outline", size: "lg", className: "h-10.5 rounded-xl px-5" })}>
            Change password
          </Link>
        </section>
      </TabsContent>

      <TabsContent value="channels" className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <ChannelCard
            icon={PhoneCallIcon}
            title="Twilio Voice & WhatsApp"
            active={twilioReady}
            description={
              twilioReady
                ? "Connected for outbound WhatsApp reminders, replies, and AI voice calls."
                : "Twilio credentials are incomplete in this environment."
            }
          />
          <ChannelCard
            icon={Link2Icon}
            title="Razorpay Payment Links"
            active={razorpayReady}
            description={
              razorpayReady
                ? "Connected for automatic UPI/card links and webhook payment confirmation."
                : "Add Razorpay keys in environment variables to enable online payment links."
            }
          />
        </div>

        <section className="rounded-3xl bg-card p-5 shadow-soft ring-1 ring-foreground/[0.06] sm:p-6">
          <h2 className="text-base font-semibold">Active AI guardrails</h2>
          <ul className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
            <RuleItem icon={Clock3Icon} title="9 AM – 8 PM IST window" body="Calls and scheduled reminders never run outside daytime hours." />
            <RuleItem icon={MessageCircleIcon} title="Hindi, English & Hinglish" body="Automatically matches and remembers each tenant's preferred language." />
            <RuleItem icon={BotIcon} title="Transparent AI disclosure" body="Always introduces itself as the landlord's AI assistant." />
            <RuleItem icon={ShieldCheckIcon} title="Verified payments only" body="Only Razorpay webhooks or manual landlord entries mark rent paid." />
          </ul>
        </section>
      </TabsContent>
    </Tabs>
  );
}

function InfoItem({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl bg-muted/45 p-3.5 ring-1 ring-foreground/[0.04]">
      <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
      <dd className="mt-1 font-medium">{value}</dd>
    </div>
  );
}

function ChannelCard({
  icon: Icon,
  title,
  active,
  description,
}: {
  icon: typeof PhoneCallIcon;
  title: string;
  active: boolean;
  description: string;
}) {
  return (
    <div className="space-y-3 rounded-3xl bg-card p-5 shadow-soft ring-1 ring-foreground/[0.06]">
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-2 font-semibold">
          <Icon aria-hidden className="size-4 text-primary" />
          {title}
        </span>
        <span
          className={
            active
              ? "inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700 ring-1 ring-emerald-600/20"
              : "rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium text-muted-foreground"
          }
        >
          {active ? <CheckCircle2Icon aria-hidden className="size-3" /> : null}
          {active ? "Configured" : "Not configured"}
        </span>
      </div>
      <p className="text-sm leading-relaxed text-muted-foreground">{description}</p>
    </div>
  );
}

function RuleItem({ icon: Icon, title, body }: { icon: typeof Clock3Icon; title: string; body: string }) {
  return (
    <li className="flex gap-3 rounded-2xl bg-muted/45 p-3.5 ring-1 ring-foreground/[0.04]">
      <Icon aria-hidden className="mt-0.5 size-4 shrink-0 text-primary" />
      <div className="space-y-0.5">
        <p className="font-medium">{title}</p>
        <p className="text-xs leading-relaxed text-muted-foreground">{body}</p>
      </div>
    </li>
  );
}
