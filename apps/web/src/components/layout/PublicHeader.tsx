"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, X } from "lucide-react";
import { useState } from "react";
import { BrandMark } from "@/components/layout/BrandMark";
import { ButtonLink } from "@/components/ui/Button";
import { useAuth } from "@/lib/auth/AuthContext";
import { ROLE_HOME } from "@/lib/domain/status";
import { cn } from "@/lib/utils";

const LINKS = [
  { href: "/about", label: "About" },
  { href: "/how-it-works", label: "How it works" },
  { href: "/contact", label: "Contact" },
];

export function PublicHeader() {
  const pathname = usePathname();
  const { session, source } = useAuth();
  const [open, setOpen] = useState(false);

  return (
    <header className="sticky top-0 z-40 border-b border-cream-200/80 bg-cream-50/90 backdrop-blur-md">
      <div className="mx-auto flex h-18 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <BrandMark />

        <nav aria-label="Primary" className="hidden items-center gap-1 md:flex">
          {LINKS.map((link) => {
            const active = pathname === link.href;
            return (
              <Link
                key={link.href}
                href={link.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "rounded-full px-4 py-2 text-sm font-medium transition-colors",
                  active
                    ? "bg-forest-50 text-forest-800"
                    : "text-ink-700 hover:bg-cream-100 hover:text-forest-900",
                )}
              >
                {link.label}
              </Link>
            );
          })}
        </nav>

        <div className="hidden items-center gap-2 md:flex">
          {source === "mock" ? (
            <span className="rounded-full border border-amber-brand-200 bg-amber-brand-50 px-2.5 py-1 text-[11px] font-semibold text-amber-brand-600">
              Demo mode
            </span>
          ) : null}
          {session ? (
            <ButtonLink href={ROLE_HOME[session.role]} size="sm">
              Open dashboard
            </ButtonLink>
          ) : (
            <>
              <ButtonLink href="/login" variant="ghost" size="sm">
                Sign in
              </ButtonLink>
              <ButtonLink href="/register" size="sm">
                Get started
              </ButtonLink>
            </>
          )}
        </div>

        <button
          type="button"
          className="inline-flex size-10 items-center justify-center rounded-full border border-cream-300 bg-white text-forest-800 md:hidden"
          aria-expanded={open}
          aria-controls="public-mobile-nav"
          aria-label={open ? "Close menu" : "Open menu"}
          onClick={() => setOpen((value) => !value)}
        >
          {open ? (
            <X aria-hidden className="size-5" />
          ) : (
            <Menu aria-hidden className="size-5" />
          )}
        </button>
      </div>

      {open ? (
        <div
          id="public-mobile-nav"
          className="border-t border-cream-200 bg-cream-50 px-4 pb-5 pt-3 md:hidden"
        >
          {source === "mock" ? (
            <p className="mb-2 inline-flex rounded-full border border-amber-brand-200 bg-amber-brand-50 px-2.5 py-1 text-[11px] font-semibold text-amber-brand-600">
              Demo mode — fictional sample data
            </p>
          ) : null}
          <nav aria-label="Mobile" className="flex flex-col gap-1">
            {LINKS.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                onClick={() => setOpen(false)}
                className="rounded-xl px-3 py-2.5 text-sm font-medium text-ink-700 hover:bg-cream-100"
              >
                {link.label}
              </Link>
            ))}
          </nav>
          <div className="mt-4 flex flex-col gap-2">
            {session ? (
              <ButtonLink
                href={ROLE_HOME[session.role]}
                size="sm"
                onClick={() => setOpen(false)}
              >
                Open dashboard
              </ButtonLink>
            ) : (
              <>
                <ButtonLink
                  href="/login"
                  variant="secondary"
                  size="sm"
                  onClick={() => setOpen(false)}
                >
                  Sign in
                </ButtonLink>
                <ButtonLink
                  href="/register"
                  size="sm"
                  onClick={() => setOpen(false)}
                >
                  Get started
                </ButtonLink>
              </>
            )}
          </div>
        </div>
      ) : null}
    </header>
  );
}
