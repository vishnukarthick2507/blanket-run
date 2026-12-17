import { Compass } from "lucide-react";
import { ButtonLink } from "@/components/ui/Button";
import { PublicFooter } from "@/components/layout/PublicFooter";
import { PublicHeader } from "@/components/layout/PublicHeader";

export default function NotFound() {
  return (
    <div className="flex min-h-screen flex-col">
      <PublicHeader />
      <main
        id="main"
        className="flex flex-1 items-center justify-center px-4 py-20"
      >
        <div className="mx-auto max-w-lg text-center">
          <span className="mx-auto flex size-14 items-center justify-center rounded-full bg-forest-50 text-forest-700">
            <Compass aria-hidden className="size-6" />
          </span>
          <p className="mt-6 text-xs font-semibold uppercase tracking-[0.18em] text-amber-brand-600">
            Page not found
          </p>
          <h1 className="mt-2 font-display text-3xl font-semibold text-forest-900 sm:text-4xl">
            This page has moved on.
          </h1>
          <p className="mt-3 text-sm leading-6 text-ink-500">
            The link may be old, or the record may no longer be available for
            your account. Check the address, or return to a place you know.
          </p>
          <div className="mt-7 flex flex-wrap justify-center gap-3">
            <ButtonLink href="/">Back to home</ButtonLink>
            <ButtonLink href="/login" variant="secondary">
              Sign in
            </ButtonLink>
          </div>
        </div>
      </main>
      <PublicFooter />
    </div>
  );
}
