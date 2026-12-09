import type { Metadata } from "next";
import { safeNext } from "@/lib/safe-next.ts";
import { LoginForm } from "../forms";

export const metadata: Metadata = { title: "Log in · Kiraya" };

const NOTICES: Record<string, string> = {
  "link-expired": "That link has expired or was already used. Request a new one.",
};

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; notice?: string }> }) {
  const { next, notice } = await searchParams;
  return (
    <>
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">Welcome back</h1>
        <p className="text-sm text-muted-foreground">See who has paid and who needs a reminder.</p>
      </div>
      <LoginForm next={safeNext(next)} notice={notice ? NOTICES[notice] : undefined} />
    </>
  );
}
