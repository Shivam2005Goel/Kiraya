import Link from "next/link";
import { Suspense } from "react";
import { SavedToast } from "@/components/saved-toast";
import { Button } from "@/components/ui/button";
import { requireLandlord } from "@/lib/auth.ts";
import { signOut } from "../(auth)/actions";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { landlord } = await requireLandlord();
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col">
      <header className="sticky top-0 z-10 flex items-center justify-between border-b bg-background/95 px-4 py-3 backdrop-blur">
        <Link href="/" className="text-lg font-semibold tracking-tight">
          Kiraya
        </Link>
        <div className="flex items-center gap-2">
          <span className="max-w-32 truncate text-sm text-muted-foreground">{landlord.name}</span>
          <form action={signOut}>
            <Button type="submit" variant="ghost" size="sm">
              Log out
            </Button>
          </form>
        </div>
      </header>
      <main className="flex-1 px-4 pt-4 pb-28">{children}</main>
      <Suspense>
        <SavedToast />
      </Suspense>
    </div>
  );
}
