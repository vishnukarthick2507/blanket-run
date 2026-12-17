import { CheckCircle2 } from "lucide-react";
import type { Metadata } from "next";
import { DonationForm } from "@/components/donations/DonationForm";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { PageHeader } from "@/components/ui/PageHeader";

export const metadata: Metadata = { title: "Submit donation" };

const NOTES = [
  "Your pledge starts as pending verification. It does not increase inventory.",
  "Take the items to the collection centre. Staff record receipt and then verify the condition.",
  "Accepted and rejected quantities are kept separate, so you always see the true outcome.",
  "The centre's verified stock is reserved for approved shelter requests and delivered by volunteers.",
];

export default function DonatePage() {
  return (
    <>
      <PageHeader
        eyebrow="New pledge"
        title="Submit a donation"
        description="Tell us what you would like to give. Blankets and jackets only for now."
      />

      <div className="grid gap-6 lg:grid-cols-[1.4fr_0.6fr]">
        <Card>
          <CardHeader
            title="Donation details"
            description="Fields marked * are required."
          />
          <CardBody>
            <DonationForm />
          </CardBody>
        </Card>

        <Card className="self-start bg-forest-800 text-cream-50">
          <CardBody className="space-y-4 py-6">
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-amber-brand-300">
              Good to know
            </p>
            <ul className="space-y-3.5">
              {NOTES.map((note) => (
                <li
                  key={note}
                  className="flex gap-3 text-sm leading-6 text-cream-100/90"
                >
                  <CheckCircle2
                    aria-hidden
                    className="mt-0.5 size-4 shrink-0 text-amber-brand-300"
                  />
                  {note}
                </li>
              ))}
            </ul>
          </CardBody>
        </Card>
      </div>
    </>
  );
}
