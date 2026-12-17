import type { Metadata } from "next";
import { ShelterRequestForm } from "@/components/shelter/ShelterRequestForm";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { PageHeader } from "@/components/ui/PageHeader";

export const metadata: Metadata = { title: "Create shelter request" };

const STEPS = [
  "Submit the request with item type, quantity, and urgency.",
  "The request is reviewed and approved by an authorised reviewer.",
  "Available verified stock is reserved against the approved request.",
  "A volunteer delivers the items. Confirm the quantity received to complete the request.",
];

export default function NewShelterRequestPage() {
  return (
    <>
      <PageHeader
        eyebrow="New request"
        title="Request blankets or jackets"
        description="Tell us what your shelter needs. Requests go to review before any stock is reserved."
      />

      <div className="grid gap-6 lg:grid-cols-[1.4fr_0.6fr]">
        <Card>
          <CardHeader
            title="Request details"
            description="Fields marked * are required."
          />
          <CardBody>
            <ShelterRequestForm />
          </CardBody>
        </Card>

        <Card className="self-start">
          <CardHeader title="What happens next" />
          <CardBody>
            <ol className="space-y-4">
              {STEPS.map((step, index) => (
                <li key={step} className="flex gap-3">
                  <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-forest-700 text-[11px] font-bold text-cream-50">
                    {index + 1}
                  </span>
                  <p className="text-sm leading-6 text-ink-700">{step}</p>
                </li>
              ))}
            </ol>
          </CardBody>
        </Card>
      </div>
    </>
  );
}
