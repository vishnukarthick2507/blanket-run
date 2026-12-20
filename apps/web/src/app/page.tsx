import {
  ArrowRight,
  Building2,
  ClipboardCheck,
  HandHeart,
  HeartHandshake,
  PackageCheck,
  ShieldCheck,
  Truck,
  Users,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { PublicFooter } from "@/components/layout/PublicFooter";
import { PublicHeader } from "@/components/layout/PublicHeader";
import { ButtonLink } from "@/components/ui/Button";

export const metadata: Metadata = {
  title: "Blanket Run — Warmth reaches further when we work together",
};

const PARTICIPANTS = [
  {
    icon: HandHeart,
    title: "Donors",
    description:
      "Pledge blankets or jackets you no longer need. Choose a collection centre and follow the journey.",
  },
  {
    icon: Building2,
    title: "Collection centres",
    description:
      "Record physical receipt, verify every item, and keep stock balances that match what is on the shelf.",
  },
  {
    icon: HeartHandshake,
    title: "Shelters",
    description:
      "Request blankets and jackets for the people you support, and confirm what actually arrives.",
  },
  {
    icon: Truck,
    title: "Volunteers",
    description:
      "Claim open delivery tasks, confirm pickup, and hand items over at the shelter.",
  },
];

const JOURNEY = [
  {
    step: "01",
    title: "Pledge",
    description:
      "A donor submits a pledge with item type, quantity, and condition. Stock does not change yet.",
  },
  {
    step: "02",
    title: "Receive and verify",
    description:
      "Collection-centre staff record the items received, then verify the accepted and rejected quantities separately.",
  },
  {
    step: "03",
    title: "Request and allocate",
    description:
      "Shelters request items. Verified stock is reserved against approved requests, never beyond what is available.",
  },
  {
    step: "04",
    title: "Deliver and confirm",
    description:
      "Volunteers claim delivery tasks. The delivery is complete only when the shelter confirms receipt.",
  },
];

const PRINCIPLES = [
  {
    icon: PackageCheck,
    title: "Stock is earned by verification",
    description:
      "A pledge never increases inventory. Only physically received and verified items become available stock.",
  },
  {
    icon: ClipboardCheck,
    title: "Every change has a record",
    description:
      "Receipts, verifications, reservations, and deliveries are recorded as ledger and audit events.",
  },
  {
    icon: ShieldCheck,
    title: "Private details stay private",
    description:
      "Shelter details are shared only with the people who need them for a delivery. Access is checked on the server.",
  },
  {
    icon: Users,
    title: "Roles are approved, not assumed",
    description:
      "Organisations are approved before they can operate. Registering an account does not grant extra access.",
  },
];

export default function HomePage() {
  return (
    <div className="flex min-h-screen flex-col">
      <PublicHeader />

      <main id="main" className="flex-1">
        <section className="relative overflow-hidden border-b border-cream-200 bg-cream-50">
          <div
            aria-hidden
            className="pointer-events-none absolute -right-24 -top-24 size-[28rem] rounded-full bg-forest-100/60 blur-3xl"
          />
          <div className="mx-auto grid max-w-6xl items-center gap-14 px-4 py-16 sm:px-6 sm:py-22 lg:grid-cols-[1.1fr_0.9fr] lg:px-8">
            <div className="relative">
              <p className="inline-flex items-center gap-2 rounded-full border border-forest-200 bg-white px-3.5 py-1.5 text-xs font-semibold uppercase tracking-[0.16em] text-forest-700">
                <span
                  aria-hidden
                  className="size-1.5 rounded-full bg-amber-brand-500"
                />
                Community donation coordination
              </p>
              <h1 className="mt-6 max-w-2xl text-4xl font-semibold leading-[1.08] text-forest-900 sm:text-5xl lg:text-6xl">
                Warmth reaches further when we work together.
              </h1>
              <p className="mt-6 max-w-xl text-base leading-7 text-ink-700 sm:text-lg">
                Blanket Run connects donors, collection centres, shelters and
                volunteers so that every blanket and jacket is tracked from a
                pledge to a confirmed delivery.
              </p>
              <div className="mt-9 flex flex-wrap gap-3">
                <ButtonLink href="/register" size="lg">
                  Get started
                  <ArrowRight aria-hidden className="size-4" />
                </ButtonLink>
                <ButtonLink href="/how-it-works" variant="secondary" size="lg">
                  See how it works
                </ButtonLink>
                <ButtonLink href="/login?demo=DONOR" variant="secondary" size="lg">
                  Explore Demo
                </ButtonLink>
              </div>
              <p className="mt-6 text-sm text-ink-500">
                Already have an account?{" "}
                <Link
                  href="/login"
                  className="font-semibold text-forest-700 underline decoration-forest-200 underline-offset-4 hover:text-forest-900"
                >
                  Sign in
                </Link>
              </p>
            </div>

            <div className="relative">
              <div className="rounded-3xl border border-forest-700/20 bg-forest-800 p-6 text-cream-50 shadow-[var(--shadow-lift)] sm:p-8">
                <div className="flex items-center justify-between gap-3">
                  <p className="text-xs font-semibold uppercase tracking-[0.18em] text-cream-200/70">
                    The Blanket Run journey
                  </p>
                  <span className="rounded-full bg-amber-brand-500/20 px-2.5 py-1 text-[11px] font-semibold text-amber-brand-200">
                    One traceable path
                  </span>
                </div>
                <ol className="mt-6 space-y-3">
                  {JOURNEY.map((item, index) => (
                    <li
                      key={item.step}
                      className="flex items-start gap-4 rounded-2xl bg-white/5 p-4 ring-1 ring-white/10"
                    >
                      <span className="font-display text-lg font-semibold text-amber-brand-300">
                        {item.step}
                      </span>
                      <div>
                        <p className="text-sm font-semibold text-cream-50">
                          {item.title}
                        </p>
                        <p className="mt-1 text-xs leading-5 text-cream-200/75">
                          {index === 0
                            ? "A pledge waits for the centre. Nothing is added to stock yet."
                            : item.description}
                        </p>
                      </div>
                    </li>
                  ))}
                </ol>
              </div>
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-20 lg:px-8">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-amber-brand-600">
              Built for everyone in the chain
            </p>
            <h2 className="mt-2 text-3xl font-semibold text-forest-900 sm:text-4xl">
              Four roles. One shared view of every donation.
            </h2>
          </div>
          <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {PARTICIPANTS.map((participant) => {
              const Icon = participant.icon;
              return (
                <article
                  key={participant.title}
                  className="rounded-2xl border border-cream-200 bg-white p-6 shadow-[var(--shadow-card)]"
                >
                  <span className="flex size-11 items-center justify-center rounded-xl bg-forest-50 text-forest-700">
                    <Icon aria-hidden className="size-5" />
                  </span>
                  <h3 className="mt-5 text-lg font-semibold text-forest-900">
                    {participant.title}
                  </h3>
                  <p className="mt-2 text-sm leading-6 text-ink-500">
                    {participant.description}
                  </p>
                </article>
              );
            })}
          </div>
        </section>

        <section className="border-y border-cream-200 bg-cream-100/60">
          <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-20 lg:px-8">
            <div className="max-w-2xl">
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-amber-brand-600">
                From pledge to receipt
              </p>
              <h2 className="mt-2 text-3xl font-semibold text-forest-900 sm:text-4xl">
                A clear path for every item.
              </h2>
              <p className="mt-3 text-base leading-7 text-ink-500">
                Blanket Run keeps the physical and digital journey in step. Each
                step is visible to the people who need it.
              </p>
            </div>
            <ol className="mt-10 grid gap-5 md:grid-cols-2 lg:grid-cols-4">
              {JOURNEY.map((item) => (
                <li
                  key={item.step}
                  className="rounded-2xl border border-cream-200 bg-white p-6"
                >
                  <span className="font-display text-2xl font-semibold text-forest-300">
                    {item.step}
                  </span>
                  <h3 className="mt-3 text-lg font-semibold text-forest-900">
                    {item.title}
                  </h3>
                  <p className="mt-2 text-sm leading-6 text-ink-500">
                    {item.description}
                  </p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-20 lg:px-8">
          <div className="grid gap-12 lg:grid-cols-[0.8fr_1.2fr]">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-amber-brand-600">
                Trust by design
              </p>
              <h2 className="mt-2 text-3xl font-semibold text-forest-900 sm:text-4xl">
                Built on simple rules that protect every handover.
              </h2>
              <p className="mt-4 text-base leading-7 text-ink-500">
                The platform enforces its rules on the server. The interface
                makes each step clear so that volunteers, centre staff, and
                shelter teams can trust what they see.
              </p>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              {PRINCIPLES.map((principle) => {
                const Icon = principle.icon;
                return (
                  <div
                    key={principle.title}
                    className="rounded-2xl border border-cream-200 bg-white p-5"
                  >
                    <span className="flex size-9 items-center justify-center rounded-lg bg-amber-brand-50 text-amber-brand-600">
                      <Icon aria-hidden className="size-4.5" />
                    </span>
                    <h3 className="mt-4 text-base font-semibold text-forest-900">
                      {principle.title}
                    </h3>
                    <p className="mt-1.5 text-sm leading-6 text-ink-500">
                      {principle.description}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-4 pb-20 sm:px-6 lg:px-8">
          <div className="flex flex-col items-start justify-between gap-6 rounded-3xl bg-forest-800 px-6 py-10 text-cream-50 sm:px-10 md:flex-row md:items-center">
            <div className="max-w-xl">
              <h2 className="font-display text-3xl font-semibold text-cream-50">
                Have blankets or jackets to give?
              </h2>
              <p className="mt-2 text-sm leading-6 text-cream-200/80">
                Start a pledge in minutes. Your collection centre will confirm
                receipt and verification, and you can follow every step.
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              <ButtonLink href="/register" variant="amber" size="lg">
                Create an account
              </ButtonLink>
              <ButtonLink
                href="/login"
                variant="secondary"
                size="lg"
                className="border-white/20 bg-transparent text-cream-50 hover:border-white/40 hover:bg-white/10"
              >
                Sign in
              </ButtonLink>
            </div>
          </div>
          <p className="mt-6 text-center text-xs text-ink-500">
            Development preview. Blanket Run currently coordinates blankets and
            jackets only. There are no payments, cash donations, or fundraising.
          </p>
        </section>
      </main>

      <PublicFooter />
    </div>
  );
}
