import { CheckCircle2, HeartHandshake, ShieldCheck } from "lucide-react";
import type { Metadata } from "next";
import { PublicFooter } from "@/components/layout/PublicFooter";
import { PublicHeader } from "@/components/layout/PublicHeader";
import { ButtonLink } from "@/components/ui/Button";
import { PageHeader } from "@/components/ui/PageHeader";

export const metadata: Metadata = { title: "About" };

const BELIEFS = [
  {
    icon: HeartHandshake,
    title: "Coordination over collection",
    body: "Many people want to help and many shelters need warm items. The gap is usually coordination. Blanket Run closes that gap with one shared record of what was promised, received, verified, reserved, and delivered.",
  },
  {
    icon: ShieldCheck,
    title: "Honest information",
    body: "Stock shown on the platform is stock that was physically received and verified. Pending pledges never count as available inventory. Accepted and rejected quantities are kept separate.",
  },
  {
    icon: CheckCircle2,
    title: "Clear responsibilities",
    body: "Each role has a defined part in the journey: donors pledge, collection centres receive and verify, shelter staff request and confirm, and volunteers move items between them.",
  },
];

export default function AboutPage() {
  return (
    <div className="flex min-h-screen flex-col">
      <PublicHeader />
      <main id="main" className="flex-1">
        <section className="border-b border-cream-200 bg-cream-100/60">
          <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6 sm:py-18 lg:px-8">
            <PageHeader
              eyebrow="About Blanket Run"
              title="A dependable bridge between giving and receiving."
              description="Blanket Run is a community donation coordination platform. It helps donors, collection centres, shelters and volunteers move blankets and jackets from a first pledge to a confirmed delivery, with a clear record at every step."
            />
          </div>
        </section>

        <section className="mx-auto grid max-w-6xl gap-10 px-4 py-14 sm:px-6 lg:grid-cols-[1.1fr_0.9fr] lg:px-8">
          <div className="space-y-5">
            <h2 className="text-2xl font-semibold text-forest-900 sm:text-3xl">
              The problem we solve
            </h2>
            <p className="text-base leading-7 text-ink-700">
              Winter donation drives often run on spreadsheets, phone calls, and
              goodwill. A donor does not know whether a centre received the
              items. A shelter does not know when a delivery will arrive. A
              volunteer may not know which centre has stock ready.
            </p>
            <p className="text-base leading-7 text-ink-700">
              Blanket Run gives every participant a role-based dashboard. Each
              donation has a status that reflects the physical world. Each stock
              change has a ledger entry. Each sensitive action has an audit
              record.
            </p>
            <p className="text-base leading-7 text-ink-700">
              The first release focuses on blankets and jackets. There are no
              payments, cash donations, or fundraising tools, so the team stays
              focused on the handover that matters most.
            </p>
          </div>
          <div className="rounded-3xl border border-forest-700/15 bg-forest-800 p-7 text-cream-50 sm:p-8">
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-cream-200/70">
              What Blanket Run is not
            </p>
            <ul className="mt-5 space-y-4 text-sm leading-6 text-cream-100/90">
              <li className="flex gap-3">
                <span
                  aria-hidden
                  className="mt-2 size-1.5 shrink-0 rounded-full bg-amber-brand-300"
                />
                It is not a payment or fundraising platform. No money changes
                hands here.
              </li>
              <li className="flex gap-3">
                <span
                  aria-hidden
                  className="mt-2 size-1.5 shrink-0 rounded-full bg-amber-brand-300"
                />
                It does not claim organisations as partners until they are
                verified and approved.
              </li>
              <li className="flex gap-3">
                <span
                  aria-hidden
                  className="mt-2 size-1.5 shrink-0 rounded-full bg-amber-brand-300"
                />
                It does not mark a delivery complete before the shelter confirms
                receipt.
              </li>
              <li className="flex gap-3">
                <span
                  aria-hidden
                  className="mt-2 size-1.5 shrink-0 rounded-full bg-amber-brand-300"
                />
                It does not show private shelter details to people outside the
                delivery.
              </li>
            </ul>
          </div>
        </section>

        <section className="border-y border-cream-200 bg-cream-100/60">
          <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6 lg:px-8">
            <h2 className="text-2xl font-semibold text-forest-900 sm:text-3xl">
              What guides the platform
            </h2>
            <div className="mt-8 grid gap-5 md:grid-cols-3">
              {BELIEFS.map((belief) => {
                const Icon = belief.icon;
                return (
                  <article
                    key={belief.title}
                    className="rounded-2xl border border-cream-200 bg-white p-6 shadow-[var(--shadow-card)]"
                  >
                    <span className="flex size-11 items-center justify-center rounded-xl bg-forest-50 text-forest-700">
                      <Icon aria-hidden className="size-5" />
                    </span>
                    <h3 className="mt-5 text-lg font-semibold text-forest-900">
                      {belief.title}
                    </h3>
                    <p className="mt-2 text-sm leading-6 text-ink-500">
                      {belief.body}
                    </p>
                  </article>
                );
              })}
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-4 py-14 sm:px-6 lg:px-8">
          <div className="flex flex-col items-start gap-5 rounded-3xl border border-cream-200 bg-white p-7 shadow-[var(--shadow-card)] sm:flex-row sm:items-center sm:justify-between sm:p-9">
            <div className="max-w-xl">
              <h2 className="text-2xl font-semibold text-forest-900">
                Want to take part?
              </h2>
              <p className="mt-2 text-sm leading-6 text-ink-500">
                Create an account as a donor or volunteer, or register your
                collection centre or shelter for approval. Platform staff review
                every organisation before it can operate.
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              <ButtonLink href="/register">Create an account</ButtonLink>
              <ButtonLink href="/how-it-works" variant="secondary">
                How it works
              </ButtonLink>
            </div>
          </div>
        </section>
      </main>
      <PublicFooter />
    </div>
  );
}
