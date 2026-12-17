import {
  Building2,
  ClipboardCheck,
  HandHeart,
  HeartHandshake,
  PackageCheck,
  ShieldCheck,
  Truck,
} from "lucide-react";
import type { Metadata } from "next";
import { PublicFooter } from "@/components/layout/PublicFooter";
import { PublicHeader } from "@/components/layout/PublicHeader";
import { ButtonLink } from "@/components/ui/Button";
import { PageHeader } from "@/components/ui/PageHeader";

export const metadata: Metadata = { title: "How it works" };

const ROLE_STEPS = [
  {
    icon: HandHeart,
    role: "Donors",
    steps: [
      "Create a pledge with item type (blanket or jacket), quantity, and condition.",
      "Choose a preferred collection centre and add any helpful notes.",
      "Take the items to the centre. The pledge stays pending until the centre receives it.",
      "Follow verification and delivery on the donation tracking page.",
    ],
  },
  {
    icon: Building2,
    role: "Collection centres",
    steps: [
      "Record the physical receipt of each pending donation.",
      "Verify the items: record the verified (accepted) quantity and the rejected quantity, and set the condition.",
      "Only accepted, non-damaged items enter available stock. Accepted and rejected quantities stay separate and must add up to the received quantity.",
      "Reserve available stock against approved shelter requests and review the inventory ledger.",
    ],
  },
  {
    icon: HeartHandshake,
    role: "Shelters",
    steps: [
      "Submit a request for blankets or jackets with quantity, urgency, and the area where items are needed.",
      "Track allocations as verified stock is reserved from a collection centre.",
      "When a delivery arrives, confirm the quantity received and record any missing or damaged items. Missing or damaged items do not return to available stock without physical return and verification by the centre.",
      "The request is fulfilled once every allocated delivery is confirmed.",
    ],
  },
  {
    icon: Truck,
    role: "Volunteers",
    steps: [
      "Browse open delivery tasks. Open tasks show the pickup centre and delivery area only.",
      "Claim a task. Only one volunteer can claim each task.",
      "Confirm pickup at the centre, start the delivery, then confirm the handover at the shelter.",
      "The task waits for receipt confirmation after handover. Only the shelter can confirm receipt and complete the delivery.",
    ],
  },
];

const STATUS_FLOW = [
  {
    label: "Pledge submitted",
    detail: "Pending verification. Stock is unchanged.",
  },
  {
    label: "Physical receipt recorded",
    detail: "Received quantity is stored.",
  },
  {
    label: "Verification recorded",
    detail: "Accepted and rejected quantities are separated.",
  },
  {
    label: "Stock available",
    detail: "Verified items can be reserved for approved requests.",
  },
  {
    label: "Reserved and handed over",
    detail:
      "Stock moves from available to reserved. The volunteer delivers and confirms handover; the task waits for receipt confirmation.",
  },
  {
    label: "Shelter confirms receipt",
    detail:
      "Shelter staff confirm received, missing, and damaged quantities. Only then does the delivery complete.",
  },
];

export default function HowItWorksPage() {
  return (
    <div className="flex min-h-screen flex-col">
      <PublicHeader />
      <main id="main" className="flex-1">
        <section className="border-b border-cream-200 bg-cream-100/60">
          <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6 sm:py-18 lg:px-8">
            <PageHeader
              eyebrow="How it works"
              title="Every donation has a clear next step."
              description="Blanket Run follows the real handover of items. A digital step happens only after the physical step it describes."
            />
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-4 py-14 sm:px-6 lg:px-8">
          <div className="grid gap-5 md:grid-cols-2">
            {ROLE_STEPS.map((group) => {
              const Icon = group.icon;
              return (
                <article
                  key={group.role}
                  className="rounded-2xl border border-cream-200 bg-white p-6 shadow-[var(--shadow-card)] sm:p-7"
                >
                  <div className="flex items-center gap-3">
                    <span className="flex size-11 items-center justify-center rounded-xl bg-forest-50 text-forest-700">
                      <Icon aria-hidden className="size-5" />
                    </span>
                    <h2 className="text-xl font-semibold text-forest-900">
                      {group.role}
                    </h2>
                  </div>
                  <ol className="mt-5 space-y-3.5">
                    {group.steps.map((step, index) => (
                      <li
                        key={step}
                        className="flex gap-3 text-sm leading-6 text-ink-700"
                      >
                        <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-amber-brand-50 text-[11px] font-bold text-amber-brand-600">
                          {index + 1}
                        </span>
                        {step}
                      </li>
                    ))}
                  </ol>
                </article>
              );
            })}
          </div>
        </section>

        <section className="border-y border-cream-200 bg-forest-800 text-cream-50">
          <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6 lg:px-8">
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-amber-brand-300">
              The stock journey
            </p>
            <h2 className="mt-2 font-display text-3xl font-semibold text-cream-50">
              Available stock never appears from a pledge alone.
            </h2>
            <ol className="mt-9 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {STATUS_FLOW.map((stage, index) => (
                <li
                  key={stage.label}
                  className="rounded-2xl bg-white/5 p-5 ring-1 ring-white/10"
                >
                  <div className="flex items-center gap-3">
                    <span className="flex size-7 items-center justify-center rounded-full bg-amber-brand-500/25 text-xs font-bold text-amber-brand-200">
                      {index + 1}
                    </span>
                    <p className="text-sm font-semibold text-cream-50">
                      {stage.label}
                    </p>
                  </div>
                  <p className="mt-2 text-sm leading-6 text-cream-200/75">
                    {stage.detail}
                  </p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className="mx-auto grid max-w-6xl gap-6 px-4 py-14 sm:px-6 lg:grid-cols-3 lg:px-8">
          <div className="rounded-2xl border border-cream-200 bg-white p-6">
            <PackageCheck aria-hidden className="size-5 text-forest-600" />
            <h3 className="mt-4 text-lg font-semibold text-forest-900">
              Receipt and verification are separate
            </h3>
            <p className="mt-2 text-sm leading-6 text-ink-500">
              Receiving records what arrived. Verification records what was
              accepted. A donation can be partially accepted, and both
              quantities stay visible.
            </p>
          </div>
          <div className="rounded-2xl border border-cream-200 bg-white p-6">
            <ClipboardCheck aria-hidden className="size-5 text-forest-600" />
            <h3 className="mt-4 text-lg font-semibold text-forest-900">
              Stock cannot go negative
            </h3>
            <p className="mt-2 text-sm leading-6 text-ink-500">
              A reservation succeeds only when enough available stock exists.
              Failed attempts never oversubscribe inventory.
            </p>
          </div>
          <div className="rounded-2xl border border-cream-200 bg-white p-6">
            <ShieldCheck aria-hidden className="size-5 text-forest-600" />
            <h3 className="mt-4 text-lg font-semibold text-forest-900">
              Server-side authorisation
            </h3>
            <p className="mt-2 text-sm leading-6 text-ink-500">
              Dashboards are shown based on your role, but the server checks
              every request against your role, organisation, and assignment.
            </p>
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-4 pb-16 sm:px-6 lg:px-8">
          <div className="flex flex-col items-start justify-between gap-5 rounded-3xl border border-cream-200 bg-cream-100/70 p-7 sm:flex-row sm:items-center sm:p-9">
            <div className="max-w-xl">
              <h2 className="text-2xl font-semibold text-forest-900">
                Ready to start a run?
              </h2>
              <p className="mt-2 text-sm leading-6 text-ink-500">
                Sign in with a demo account to explore each dashboard, or create
                an account to register your interest.
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              <ButtonLink href="/login">Sign in</ButtonLink>
              <ButtonLink href="/register" variant="secondary">
                Create an account
              </ButtonLink>
            </div>
          </div>
        </section>
      </main>
      <PublicFooter />
    </div>
  );
}
