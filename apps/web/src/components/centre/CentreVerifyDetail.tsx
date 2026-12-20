"use client";

import { useState } from "react";
import { Alert } from "@/components/ui/Alert";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { DetailList } from "@/components/ui/DetailList";
import { ErrorState, LoadingState } from "@/components/ui/Feedback";
import { PageHeader } from "@/components/ui/PageHeader";
import { VerifyDonationForm } from "@/components/centre/VerifyDonationForm";
import { DonationStatusBadge } from "@/components/donations/DonationStatusBadge";
import { EvidenceGallery } from "@/components/donations/EvidenceGallery";
import { createIdempotencyKey, getErrorMessage } from "@/lib/api/client";
import { getDataProvider } from "@/lib/data";
import {
  DONATION_CONDITION_LABELS,
  ITEM_TYPE_LABELS,
} from "@/lib/domain/status";
import { useResource } from "@/lib/hooks/useResource";
import type { DonationDetail } from "@/lib/types";
import { formatDateTime, pluralise } from "@/lib/utils";

export function CentreVerifyDetail({ donationId }: { donationId: string }) {
  const { data, error, loading, reload } = useResource<DonationDetail>(
    () => getDataProvider().getDonation(donationId),
    [donationId],
  );
  const [posting, setPosting] = useState(false);
  const [postError, setPostError] = useState<unknown>(null);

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
  const makeAvailable = async () => {
    setPosting(true);
    setPostError(null);
    try {
      await getDataProvider().makeDonationAvailable(
        donation.donationId,
        createIdempotencyKey(),
      );
      reload();
    } catch (caught) {
      setPostError(caught);
    } finally {
      setPosting(false);
    }
  };

  return (
    <>
      <PageHeader
        backHref="/centre/verify"
        backLabel="Verification queue"
        eyebrow="Verification"
        title={`Verify ${donation.receivedQuantity ?? donation.quantity} received ${pluralise(donation.receivedQuantity ?? donation.quantity, label)}`}
        description={`Reference ${donation.donationId}`}
        actions={<DonationStatusBadge status={donation.status} />}
      />

      <div className="grid gap-6 lg:grid-cols-[0.9fr_1.1fr]">
        <Card className="self-start">
          <CardHeader title="Received donation" />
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
                  label: "Quantity received",
                  value: donation.receivedQuantity ?? "—",
                },
                {
                  label: "Condition at pledge",
                  value: DONATION_CONDITION_LABELS[donation.condition],
                },
                {
                  label: "Received at",
                  value: formatDateTime(donation.updatedAt),
                },
                { label: "Donor notes", value: donation.notes ?? "None" },
              ]}
            />
            <EvidenceGallery evidence={data.evidence} />
            <Alert tone="info" className="mt-5">
              Accepted (verified) items are posted to available stock after
              verification. Rejected and damaged items never increase stock and
              stay separate in the donation record.
            </Alert>
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="Record verification"
            description="Verify the accepted quantity and condition."
          />
          <CardBody>
            {donation.status === "RECEIVED" ? (
              <VerifyDonationForm donation={donation} onVerified={reload} />
            ) : donation.status === "VERIFIED" ? (
              <div className="space-y-4">
                <Alert tone="info" title="Verification recorded">
                  The verified quantity is not yet in available stock. Post it
                  to inventory to finish this donation.
                </Alert>
                {postError ? (
                  <Alert tone="error" title="Stock posting failed">
                    {getErrorMessage(postError)}
                  </Alert>
                ) : null}
                <div className="flex flex-wrap gap-3">
                  <Button
                    type="button"
                    onClick={makeAvailable}
                    disabled={posting}
                  >
                    {posting
                      ? "Posting stock…"
                      : "Make verified stock available"}
                  </Button>
                  <ButtonLink href="/centre/verify" variant="secondary">
                    Back to verification queue
                  </ButtonLink>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <Alert
                  tone="info"
                  title="Verification is not pending for this donation"
                >
                  This donation is currently marked as{" "}
                  {donation.status.replaceAll("_", " ").toLowerCase()}. Only
                  received donations can be verified.
                </Alert>
                <ButtonLink href="/centre/verify" variant="secondary">
                  Back to verification queue
                </ButtonLink>
              </div>
            )}
          </CardBody>
        </Card>
      </div>
    </>
  );
}
