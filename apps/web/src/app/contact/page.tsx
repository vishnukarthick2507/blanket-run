import { Building2, Clock, MessageSquare, ShieldCheck } from "lucide-react";
import type { Metadata } from "next";
import { PublicFooter } from "@/components/layout/PublicFooter";
import { PublicHeader } from "@/components/layout/PublicHeader";
import { ContactForm } from "@/components/public/ContactForm";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { PageHeader } from "@/components/ui/PageHeader";

export const metadata: Metadata = { title: "Contact" };

const POINTS = [
  {
    icon: MessageSquare,
    title: "General questions",
    body: "Ask about how Blanket Run works, or how your organisation can take part.",
  },
  {
    icon: Building2,
    title: "Collection centres and shelters",
    body: "Tell us about your organisation and where you operate so the review team can follow up.",
  },
  {
    icon: ShieldCheck,
    title: "Privacy and safety",
    body: "Report a concern about a donation, a delivery, or how shelter details are shared.",
  },
];

export default function ContactPage() {
  return (
    <div className="flex min-h-screen flex-col">
      <PublicHeader />
      <main id="main" className="flex-1">
        <section className="border-b border-cream-200 bg-cream-100/60">
          <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6 sm:py-18 lg:px-8">
            <PageHeader
              eyebrow="Contact"
              title="Talk to the Blanket Run team."
              description="Send a question, suggest a collection centre, or raise a concern about a donation. We will reply by email."
            />
          </div>
        </section>

        <section className="mx-auto grid max-w-6xl gap-8 px-4 py-14 sm:px-6 lg:grid-cols-[1.2fr_0.8fr] lg:px-8">
          <Card>
            <CardHeader
              title="Send a message"
              description="All fields are required."
            />
            <CardBody>
              <ContactForm />
            </CardBody>
          </Card>

          <div className="space-y-5">
            {POINTS.map((point) => {
              const Icon = point.icon;
              return (
                <div
                  key={point.title}
                  className="flex gap-4 rounded-2xl border border-cream-200 bg-white p-5"
                >
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-forest-50 text-forest-700">
                    <Icon aria-hidden className="size-4.5" />
                  </span>
                  <div>
                    <h2 className="text-base font-semibold text-forest-900">
                      {point.title}
                    </h2>
                    <p className="mt-1 text-sm leading-6 text-ink-500">
                      {point.body}
                    </p>
                  </div>
                </div>
              );
            })}
            <div className="rounded-2xl border border-dashed border-cream-300 bg-cream-100/60 p-5">
              <p className="flex items-center gap-2 text-sm font-semibold text-forest-900">
                <Clock aria-hidden className="size-4 text-forest-600" />
                Development preview
              </p>
              <p className="mt-1.5 text-sm leading-6 text-ink-500">
                The contact endpoint is proposed and awaits backend approval. In
                demo mode, messages stay in the local browser session and are
                not sent.
              </p>
            </div>
          </div>
        </section>
      </main>
      <PublicFooter />
    </div>
  );
}
