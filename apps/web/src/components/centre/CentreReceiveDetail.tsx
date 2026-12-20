"use client";

import { Alert } from "@/components/ui/Alert";
import { ButtonLink } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { DetailList } from "@/components/ui/DetailList";
import { ErrorState, LoadingState } from "@/components/ui/Feedback";
import { PageHeader } from "@/components/ui/PageHeader";
import { ReceiveDonationForm } from "@/components/centre/ReceiveDonationForm";
import { DonationStatusBadge } from "@/components/donations/DonationStatusBadge";
import { EvidenceGallery } from "@/components/donations/EvidenceGallery";
import { getDataProvider } from "@/lib/data";
import {
  DONATION_CONDITION_LABELS,
  ITEM_TYPE_LABELS,
} from "@/lib/domain/status";
import { useResource } from "@/lib/hooks/useResource";
import type { DonationDetail } from "@/lib/types";
import { formatDateTime, pluralise } from "@/lib/utils";

export function CentreReceiveDetail({ donationId }: { donationId: string }) {
  const { data, error, loading, reload } = useResource<DonationDetail>(
    () => getDataProvider().getDonation(donationId),
    [donationId],
  );

  if (loading) return <LoadingState label="Loading donation…" />;
  if (error || !data) {
    return (
      <ErrorState
        error={error ?? new Error("Donation not found.")}
        title="We could not open this donation"
        onRetry={reload}
      />
    );
  }

  const { donation } = data;
  const label = ITEM_TYPE_LABELS[donation.itemType].toLowerCase();

  return (
    <>
      <PageHeader
        backHref="/centre/receive"
        backLabel="Receive queue"
        eyebrow="Physical receipt"
        title={`${donation.quantity} ${pluralise(donation.quantity, label)} from ${donation.donorName ?? "donor"}`}
        description={`Reference ${donation.donationId}`}
        actions={<DonationStatusBadge status={donation.status} />}
      />

      <div className="grid gap-6 lg:grid-cols-[0.9fr_1.1fr]">
        <Card className="self-start">
          <CardHeader title="Pledge details" />
          <CardBody>
            <DetailList
              items={[
                { label: "Donor", value: donation.donorName ?? "—" },
                {
                  label: "Item type",
                  value: ITEM_TYPE_LABELS[donation.itemType],
                },
                { label: "Pledged quantity", value: donation.quantity },
                {
                  label: "Condition at pledge",
                  value: DONATION_CONDITION_LABELS[donation.condition],
                },
                {
                  label: "Submitted",
                  value: formatDateTime(donation.createdAt),
                },
                { label: "Donor notes", value: donation.notes ?? "None" },
              ]}
            />
            <EvidenceGallery evidence={data.evidence} />
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="Record what arrived"
            description="Count the items before you record receipt."
          />
          <CardBody>
            {donation.status === "PENDING_VERIFICATION" ? (
              <ReceiveDonationForm donation={donation} onReceived={reload} />
            ) : (
              <div className="space-y-4">
                <Alert
                  tone="info"
                  title="Receipt is not pending for this donation"
                >
                  This donation is currently marked as{" "}
                  {donation.status.replaceAll("_", " ").toLowerCase()}. Receipt
                  can be recorded only once.
                </Alert>
                <div className="flex flex-wrap gap-3">
                  {donation.status === "RECEIVED" ? (
                    <ButtonLink href={`/centre/verify/${donation.donationId}`}>
                      Go to verification
                    </ButtonLink>
                  ) : null}
                  <ButtonLink href="/centre/receive" variant="secondary">
                    Back to receive queue
                  </ButtonLink>
                </div>
              </div>
            )}
          </CardBody>
        </Card>
      </div>
    </>
  );
}
