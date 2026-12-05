import { RENT_STATUSES, RENT_STATUS_LABELS } from "@kiraya/shared";
import { buttonVariants } from "@/components/ui/button";

// Placeholder until phase 3–4 (specs/01-setup.md).
export default function Home() {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col gap-6 px-4 py-10">
      <header className="space-y-1">
        <h1 className="text-3xl font-semibold tracking-tight">Kiraya</h1>
        <p className="text-muted-foreground">Rent tracking for landlords. Setup in progress.</p>
      </header>

      <section className="space-y-2">
        <h2 className="text-sm font-medium text-muted-foreground">Tenant statuses</h2>
        <ul className="flex flex-wrap gap-2">
          {RENT_STATUSES.map((status) => (
            <li key={status} className="rounded-full border px-3 py-1 text-sm">
              {RENT_STATUS_LABELS[status]}
            </li>
          ))}
        </ul>
      </section>

      <a href="/api/health" className={buttonVariants({ variant: "outline", size: "lg", className: "w-full" })}>
        Check Supabase connection
      </a>
    </main>
  );
}
