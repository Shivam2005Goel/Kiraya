import { formatDate, istToday } from "@kiraya/shared";
import type { Metadata } from "next";
import { requireLandlord } from "@/lib/auth.ts";
import { getEnv } from "@/lib/env.ts";
import { razorpayCreds } from "@/lib/reminder.ts";
import { SettingsTabs } from "./settings-tabs";

export const metadata: Metadata = { title: "Settings · Kiraya" };

export default async function SettingsPage() {
  const { landlord, user } = await requireLandlord();
  const env = getEnv();
  const twilioReady = Boolean(env.TWILIO_ACCOUNT_SID && env.TWILIO_AUTH_TOKEN && env.TWILIO_WHATSAPP_FROM);
  const razorpayReady = razorpayCreds() !== null;
  const memberSince = formatDate(istToday(new Date(landlord.created_at)));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Settings</h1>
        <p className="mt-0.5 text-sm text-muted-foreground">
          Manage your landlord profile, password, and communication channel status.
        </p>
      </div>

      <SettingsTabs
        name={landlord.name}
        email={user.email ?? ""}
        phone={landlord.phone}
        memberSince={memberSince}
        twilioReady={twilioReady}
        razorpayReady={razorpayReady}
      />
    </div>
  );
}
