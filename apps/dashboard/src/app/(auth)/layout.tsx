import Link from "next/link";
import { Brand } from "@/components/brand";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative isolate min-h-dvh overflow-hidden">
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(60rem_30rem_at_50%_-10%,oklch(0.9_0.06_264),transparent_70%)]" />
      <main className="mx-auto flex min-h-dvh w-full max-w-sm flex-col justify-center gap-6 px-4 py-10">
        <Link href="/welcome" aria-label="About Kiraya" className="self-start rounded-lg">
          <Brand size="lg" />
        </Link>
        <div className="space-y-6 rounded-3xl bg-card p-6 shadow-lift ring-1 ring-foreground/[0.06]">{children}</div>
        <p className="text-center text-sm text-muted-foreground">
          New here?{" "}
          <Link href="/welcome" className="font-medium text-foreground underline-offset-4 hover:underline">
            See what Kiraya does
          </Link>
        </p>
      </main>
    </div>
  );
}
