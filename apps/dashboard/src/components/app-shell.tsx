"use client";

import { cn } from "cn";
import {
  ActivityIcon,
  ArchiveIcon,
  BellIcon,
  CreditCardIcon,
  LogOutIcon,
  MenuIcon,
  PlusIcon,
  SettingsIcon,
  UsersIcon,
  XIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { Brand } from "@/components/brand";
import { Button, buttonVariants } from "@/components/ui/button";
import { Drawer, DrawerClose, DrawerContent, DrawerTitle, DrawerTrigger } from "@/components/ui/drawer";

type AppShellProps = {
  landlordName: string;
  alertsCount: number;
  archivedCount: number;
  signOutAction: () => Promise<void>;
  children: React.ReactNode;
};

export function AppShell({ landlordName, alertsCount, archivedCount, signOutAction, children }: AppShellProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <div className="flex min-h-dvh w-full bg-background">
      {/* Desktop persistent sidebar */}
      <aside
        aria-label="Sidebar"
        className="hidden lg:sticky lg:top-0 lg:flex lg:h-dvh lg:w-[17rem] lg:shrink-0 lg:flex-col lg:border-r lg:border-border/70 lg:bg-card/95 lg:backdrop-blur-xl"
      >
        <Suspense fallback={<SidebarFallback landlordName={landlordName} />}>
          <SidebarInner
            landlordName={landlordName}
            alertsCount={alertsCount}
            archivedCount={archivedCount}
            signOutAction={signOutAction}
          />
        </Suspense>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Mobile & tablet header */}
        <header className="sticky top-0 z-30 flex h-15 items-center justify-between gap-3 border-b border-border/70 bg-background/85 px-4 backdrop-blur-xl backdrop-saturate-150 sm:px-6 lg:hidden">
          <div className="flex items-center gap-2.5">
            <Drawer open={mobileOpen} onOpenChange={setMobileOpen} swipeDirection="left">
              <DrawerTrigger
                render={
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label="Open navigation menu"
                    className="size-9 rounded-xl text-foreground/80"
                  />
                }
              >
                <MenuIcon className="size-5" />
              </DrawerTrigger>
              <DrawerContent className="p-0 sm:max-w-[18.5rem]">
                <DrawerTitle className="sr-only">Navigation menu</DrawerTitle>
                <div className="flex h-full flex-col bg-card">
                  <div className="flex items-center justify-between border-b border-border/60 px-4 py-3.5">
                    <Brand />
                    <DrawerClose
                      render={
                        <Button variant="ghost" size="icon-sm" aria-label="Close navigation menu" className="rounded-lg" />
                      }
                    >
                      <XIcon className="size-4" />
                    </DrawerClose>
                  </div>
                  <div className="flex min-h-0 flex-1 flex-col">
                    <Suspense fallback={<SidebarFallback landlordName={landlordName} />}>
                      <SidebarInner
                        landlordName={landlordName}
                        alertsCount={alertsCount}
                        archivedCount={archivedCount}
                        signOutAction={signOutAction}
                        onNavigate={() => setMobileOpen(false)}
                        hideBrand
                      />
                    </Suspense>
                  </div>
                </div>
              </DrawerContent>
            </Drawer>
            <Link href="/" aria-label="Kiraya home" className="rounded-lg">
              <Brand />
            </Link>
          </div>

          <div className="flex items-center gap-1.5">
            <Link
              href="/alerts"
              className="relative grid size-9 place-items-center rounded-xl text-foreground/80 transition-colors hover:bg-muted hover:text-foreground"
              aria-label={alertsCount ? `Alerts: ${alertsCount}` : "Alerts"}
            >
              <BellIcon className="size-[1.15rem]" />
              {alertsCount > 0 ? (
                <span className="absolute top-1 right-1 grid min-w-4 place-items-center rounded-full bg-destructive px-1 text-[0.625rem] leading-4 font-semibold text-white ring-2 ring-background">
                  {alertsCount}
                </span>
              ) : null}
            </Link>
            <Link
              href="/tenants/new"
              className={buttonVariants({
                size: "sm",
                className: "h-9 gap-1 rounded-xl px-3 font-medium shadow-[0_6px_16px_-6px_rgb(37_99_235/0.6)]",
              })}
            >
              <PlusIcon aria-hidden className="size-4" />
              <span>Add</span>
            </Link>
          </div>
        </header>

        {/* Main workspace canvas */}
        <main className="relative isolate flex-1">
          <div
            aria-hidden
            className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-64 bg-[radial-gradient(60rem_22rem_at_45%_-10%,oklch(0.92_0.045_264/0.45),transparent_70%)]"
          />
          <div className="mx-auto w-full max-w-6xl px-4 pt-5 pb-24 sm:px-6 md:pt-7 md:pb-14 lg:px-8">{children}</div>
        </main>
      </div>
    </div>
  );
}

function SidebarInner({
  landlordName,
  alertsCount,
  archivedCount,
  signOutAction,
  onNavigate,
  hideBrand = false,
}: {
  landlordName: string;
  alertsCount: number;
  archivedCount: number;
  signOutAction: () => Promise<void>;
  onNavigate?: () => void;
  hideBrand?: boolean;
}) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const isArchivedView = pathname === "/" && searchParams.get("archived") === "1";

  const workspaceItems = [
    {
      label: "Tenants",
      href: "/",
      icon: UsersIcon,
      active: (pathname === "/" && !isArchivedView) || (pathname.startsWith("/tenants/") && pathname !== "/tenants/new"),
      badge: null as number | null,
      badgeTone: "neutral" as const,
    },
    {
      label: "Alerts",
      href: "/alerts",
      icon: BellIcon,
      active: pathname.startsWith("/alerts"),
      badge: alertsCount > 0 ? alertsCount : null,
      badgeTone: "danger" as const,
    },
    {
      label: "Payments",
      href: "/payments",
      icon: CreditCardIcon,
      active: pathname.startsWith("/payments"),
      badge: null as number | null,
      badgeTone: "neutral" as const,
    },
    {
      label: "Activity",
      href: "/activity",
      icon: ActivityIcon,
      active: pathname.startsWith("/activity"),
      badge: null as number | null,
      badgeTone: "neutral" as const,
    },
  ];

  const manageItems = [
    {
      label: "Archived",
      href: "/?archived=1",
      icon: ArchiveIcon,
      active: isArchivedView,
      badge: archivedCount > 0 ? archivedCount : null,
      badgeTone: "neutral" as const,
    },
    {
      label: "Settings",
      href: "/settings",
      icon: SettingsIcon,
      active: pathname.startsWith("/settings"),
      badge: null as number | null,
      badgeTone: "neutral" as const,
    },
  ];

  const initial = landlordName.trim().charAt(0).toUpperCase() || "K";

  return (
    <div className="flex h-full flex-col">
      {!hideBrand ? (
        <div className="flex items-center justify-between px-5 pt-5 pb-4">
          <Link href="/" onClick={onNavigate} aria-label="Kiraya home" className="rounded-lg">
            <Brand size="lg" />
          </Link>
          <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[0.6875rem] font-semibold tracking-wide text-primary ring-1 ring-primary/15">
            IST
          </span>
        </div>
      ) : null}

      <div className={cn("px-4", hideBrand ? "pt-4 pb-3" : "pb-4")}>
        <Link
          href="/tenants/new"
          onClick={onNavigate}
          className={buttonVariants({
            size: "lg",
            className:
              "h-10.5 w-full justify-center gap-2 rounded-xl bg-linear-to-r from-blue-600 to-indigo-600 font-medium text-white shadow-[0_8px_20px_-8px_rgb(37_99_235/0.65)] transition-all hover:from-blue-600/95 hover:to-indigo-600/95 active:scale-[0.99]",
          })}
        >
          <PlusIcon aria-hidden className="size-4" />
          Add tenant
        </Link>
      </div>

      <nav aria-label="Main navigation" className="flex-1 space-y-6 overflow-y-auto px-3 py-2">
        <NavGroup title="Workspace" items={workspaceItems} onNavigate={onNavigate} />
        <NavGroup title="Manage" items={manageItems} onNavigate={onNavigate} />
      </nav>

      <div className="mt-auto border-t border-border/60 p-3">
        <div className="flex items-center gap-2.5 rounded-2xl bg-muted/50 p-2.5 ring-1 ring-foreground/[0.04]">
          <span
            aria-hidden
            className="grid size-9 shrink-0 place-items-center rounded-xl bg-linear-to-br from-slate-800 to-slate-600 text-xs font-semibold text-white shadow-sm"
          >
            {initial}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium leading-tight">{landlordName}</p>
            <p className="truncate text-xs text-muted-foreground">Landlord</p>
          </div>
          <form action={signOutAction}>
            <Button
              type="submit"
              variant="ghost"
              size="icon-sm"
              title="Log out"
              aria-label="Log out"
              className="rounded-xl text-muted-foreground hover:bg-background hover:text-foreground"
            >
              <LogOutIcon className="size-4" />
            </Button>
          </form>
        </div>
      </div>
    </div>
  );
}

function NavGroup({
  title,
  items,
  onNavigate,
}: {
  title: string;
  items: {
    label: string;
    href: string;
    icon: typeof UsersIcon;
    active: boolean;
    badge: number | null;
    badgeTone: "danger" | "neutral";
  }[];
  onNavigate?: () => void;
}) {
  return (
    <div className="space-y-1">
      <p className="px-3 pb-1 text-[0.6875rem] font-semibold tracking-wider text-muted-foreground/80 uppercase">{title}</p>
      <ul className="space-y-0.5">
        {items.map((item) => {
          const Icon = item.icon;
          return (
            <li key={item.label}>
              <Link
                href={item.href}
                onClick={onNavigate}
                aria-current={item.active ? "page" : undefined}
                className={cn(
                  "group flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-all",
                  item.active
                    ? "bg-primary/[0.09] text-primary shadow-[inset_0_0_0_1px_oklch(0.546_0.215_262.9/0.16)]"
                    : "text-foreground/75 hover:bg-muted/80 hover:text-foreground",
                )}
              >
                <Icon
                  aria-hidden
                  className={cn(
                    "size-[1.125rem] shrink-0 transition-colors",
                    item.active ? "text-primary" : "text-muted-foreground group-hover:text-foreground",
                  )}
                />
                <span className="flex-1 truncate">{item.label}</span>
                {item.badge !== null ? (
                  <span
                    className={cn(
                      "grid min-w-5 place-items-center rounded-full px-1.5 py-0.5 text-[0.6875rem] leading-none font-semibold tabular-nums",
                      item.badgeTone === "danger"
                        ? "bg-destructive text-white shadow-xs"
                        : "bg-muted text-muted-foreground ring-1 ring-foreground/[0.06]",
                    )}
                  >
                    {item.badge}
                  </span>
                ) : null}
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function SidebarFallback({ landlordName }: { landlordName: string }) {
  return (
    <div className="flex h-full flex-col p-4">
      <Brand size="lg" />
      <div className="mt-auto text-sm text-muted-foreground">{landlordName}</div>
    </div>
  );
}
