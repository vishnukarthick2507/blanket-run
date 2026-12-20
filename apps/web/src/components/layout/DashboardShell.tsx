"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Info, LogOut, Menu, X } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { BrandMark } from "@/components/layout/BrandMark";
import { NotificationsPopover } from "@/components/layout/NotificationsPopover";
import { PendingInvitationsBanner } from "@/components/auth/PendingInvitationsBanner";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { useAuth } from "@/lib/auth/AuthContext";
import { ROLE_HOME } from "@/lib/domain/status";
import { ROLE_LABELS } from "@/lib/domain/status";
import {
  AREA_META,
  AREA_NAV,
  isNavItemActive,
  type Area,
} from "@/lib/navigation";
import { cn } from "@/lib/utils";

function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

export function DashboardShell({
  area,
  children,
}: {
  area: Area;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { session, source, signOut, enterDemoRole } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const meta = AREA_META[area];
  const nav = AREA_NAV[area];

  useEffect(() => {
    setMenuOpen(false);
  }, [pathname]);

  const handleSignOut = async () => {
    await signOut();
    router.push("/");
  };

  const handleSwitchRole = async (role: string) => {
    try {
      const session = await enterDemoRole(role as any);
      router.push(ROLE_HOME[session.role]);
    } catch {
      // Fallback to landing page.
      router.push("/");
    }
  };

  const sidebar = (
    <div className="flex h-full flex-col">
      <div className="px-5 pb-5 pt-6">
        <BrandMark href={meta.basePath} inverted />
        <p className="mt-6 text-[11px] font-semibold uppercase tracking-[0.18em] text-cream-200/70">
          {meta.title}
        </p>
      </div>

      <nav
        aria-label={`${meta.title} navigation`}
        className="flex-1 space-y-1 overflow-y-auto px-3 pb-4"
      >
        {nav.map((item) => {
          const active = isNavItemActive(pathname, item.href, nav);
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors",
                active
                  ? "bg-cream-50 text-forest-900 shadow-sm"
                  : "text-cream-100/85 hover:bg-white/10 hover:text-white",
              )}
            >
              <Icon
                aria-hidden
                className={cn(
                  "size-4.5 shrink-0",
                  active ? "text-amber-brand-500" : "text-cream-200/70",
                )}
              />
              {item.label}
            </Link>
          );
        })}
      </nav>

      <div className="border-t border-white/10 p-4">
        {session ? (
          <div className="rounded-xl bg-white/5 p-3">
            <div className="flex items-center gap-3">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-amber-brand-500/90 text-xs font-bold text-forest-900">
                {initials(session.name)}
              </span>
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-white">
                  {session.name}
                </p>
                <p className="truncate text-xs text-cream-200/70">
                  {ROLE_LABELS[session.role]}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleSignOut}
              className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-lg border border-white/15 px-3 py-2 text-xs font-semibold text-cream-100 transition-colors hover:bg-white/10"
            >
              <LogOut aria-hidden className="size-3.5" />
              Sign out
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-cream-50 lg:grid lg:grid-cols-[264px_1fr]">
      <aside className="hidden bg-forest-800 lg:sticky lg:top-0 lg:block lg:h-screen">
        {sidebar}
      </aside>

      {menuOpen ? (
        <div className="fixed inset-0 z-50 lg:hidden">
          <button
            type="button"
            aria-label="Close navigation"
            className="absolute inset-0 bg-forest-900/60"
            onClick={() => setMenuOpen(false)}
          />
          <div className="relative h-full w-72 max-w-[85vw] bg-forest-800 shadow-2xl">
            <button
              type="button"
              aria-label="Close navigation"
              onClick={() => setMenuOpen(false)}
              className="absolute right-3 top-4 inline-flex size-9 items-center justify-center rounded-full text-cream-100 hover:bg-white/10"
            >
              <X aria-hidden className="size-5" />
            </button>
            {sidebar}
          </div>
        </div>
      ) : null}

      <div className="flex min-h-screen min-w-0 flex-col">
        <div className="sticky top-0 z-30 border-b border-cream-200 bg-cream-50/95 backdrop-blur">
          <div className="flex h-16 items-center justify-between gap-3 px-4 sm:px-6 lg:px-10">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setMenuOpen(true)}
                aria-label="Open navigation"
                className="inline-flex size-10 items-center justify-center rounded-full border border-cream-300 bg-white text-forest-800 lg:hidden"
              >
                <Menu aria-hidden className="size-5" />
              </button>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-ink-500">
                  {meta.title}
                </p>
                <p className="text-sm font-semibold text-forest-900">
                  {session
                    ? (session.centreName ??
                      session.shelterName ??
                      session.name)
                    : meta.title}
                </p>
              </div>
            </div>
            {session ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => router.push("/")}
                  className="hidden items-center gap-1 rounded-full border border-cream-300 bg-white px-3 py-2 text-xs font-semibold text-forest-800 hover:bg-cream-100 sm:inline-flex"
                >
                  Back to role selection
                </button>
                <NotificationsPopover />
                <StatusBadge
                  label={ROLE_LABELS[session.role]}
                  tone="green"
                  className="hidden sm:inline-flex"
                />
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="inline-flex items-center gap-2 rounded-full border border-cream-300 bg-white px-3 py-2 text-xs font-semibold text-forest-800 hover:bg-cream-100"
                >
                  <LogOut aria-hidden className="size-3.5" />
                  <span className="hidden sm:inline">Sign out</span>
                </button>
              </div>
            ) : null}
          </div>
          {source === "mock" ? (
            <div className="flex items-center gap-2 border-t border-amber-brand-200 bg-amber-brand-50 px-4 py-2 text-xs text-amber-brand-600 sm:px-6 lg:px-10">
              <Info aria-hidden className="size-3.5 shrink-0" />
              <p>
                <span className="font-semibold">
                  DEMO MODE — Synthetic Data.
                </span>{" "}
                This area uses labelled development data only. No real
                donations, centres, or shelters are connected.
              </p>
            </div>
          ) : null}
        </div>

        <main id="main" className="flex-1 px-4 py-6 sm:px-6 lg:px-10 lg:py-8">
          <div className="mx-auto w-full max-w-6xl space-y-6">
            <PendingInvitationsBanner />
            {children}
          </div>
        </main>
      </div>
    </div>
  );
}
