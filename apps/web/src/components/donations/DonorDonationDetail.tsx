"use client";

import { ArrowRight, ClipboardCheck } from "lucide-react";
import {
  DonationProgress,
  DonationEventsTimeline,
} from "@/components/donations/DonationTimeline";
import { DonationStatusBadge } from "@/components/donations/DonationStatusBadge";
import { EvidenceGallery } from "@/components/donations/EvidenceGallery";
import { Alert } from "@/components/ui/Alert";
import { ButtonLink } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { DetailList } from "@/components/ui/DetailList";
import { ErrorState, LoadingState } from "@/components/ui/Feedback";
import { PageHeader } from "@/components/ui/PageHeader";
import { getDataProvider } from "@/lib/data";
import {
  DONATION_CONDITION_LABELS,
  ITEM_TYPE_LABELS,
  VERIFIED_CONDITION_LABELS,
} from "@/lib/domain/status";
import { useResource } from "@/lib/hooks/useResource";
import type { DonationDetail } from "@/lib/types";
import { formatDateTime, pluralise } from "@/lib/utils";

export function DonorDonationDetail({ donationId }: { donationId: string }) {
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

  const { donation, events } = data;
  const itemLabel = ITEM_TYPE_LABELS[donation.itemType].toLowerCase();

  return (
    <>
      <PageHeader
        backHref="/donor/donations"
        backLabel="My donations"
        eyebrow="Donation details"
        title={`${donation.quantity} ${pluralise(donation.quantity, itemLabel)}`}
        description={`Reference ${donation.donationId}`}
        actions={
          <>
            <DonationStatusBadge status={donation.status} />
            <ButtonLink
              href={`/donor/donations/${donation.donationId}/tracking`}
              variant="secondary"
            >
              Track status
              <ArrowRight aria-hidden className="size-4" />
            </ButtonLink>
          </>
        }
      />

      <div className="grid gap-6 lg:grid-cols-[1.2fr_0.8fr]">
        <div className="space-y-6">
          <Card>
            <CardHeader title="Pledge summary" />
            <CardBody>
              <DetailList
                items={[
                  {
                    label: "Donation reference",
                    value: (
                      <span className="font-mono text-xs">
                        {donation.donationId}
                      </span>
                    ),
                  },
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
                    label: "Collection centre",
                    value: donation.centreName ?? "To be assigned",
                  },
                  {
                    label: "Submitted",
                    value: formatDateTime(donation.createdAt),
                  },
                ]}
              />
              {donation.notes ? (
                <div className="mt-5 rounded-xl border border-cream-200 bg-cream-50 p-4">
                  <p className="text-xs font-semibold uppercase tracking-[0.08em] text-ink-500">
                    Your notes
                  </p>
                  <p className="mt-1.5 text-sm leading-6 text-ink-700">
                    {donation.notes}
                  </p>
                </div>
              ) : null}
              <EvidenceGallery evidence={data.evidence} />
            </CardBody>
          </Card>

          <Card>
            <CardHeader
              title="Verification outcome"
              description="Accepted and rejected quantities are recorded separately."
            />
            <CardBody>
              {donation.receivedQuantity === undefined ? (
                <Alert tone="info">
                  The collection centre has not recorded physical receipt yet.
                  Your pledge does not count as stock until then.
                </Alert>
              ) : (
                <div className="space-y-5">
                  <div className="grid gap-4 sm:grid-cols-3">
                    <div className="rounded-xl border border-cream-200 bg-cream-50 p-4">
                      <p className="text-xs font-semibold uppercase tracking-[0.08em] text-ink-500">
                        Received
                      </p>
                      <p className="mt-1 font-display text-2xl font-semibold text-forest-900">
                        {donation.receivedQuantity}
                      </p>
                    </div>
                    <div className="rounded-xl border border-forest-200 bg-forest-50 p-4">
                      <p className="text-xs font-semibold uppercase tracking-[0.08em] text-forest-700">
                        Accepted
                      </p>
                      <p className="mt-1 font-display text-2xl font-semibold text-forest-900">
                        {donation.verifiedQuantity ?? "—"}
                      </p>
                    </div>
                    <div className="rounded-xl border border-amber-brand-200 bg-amber-brand-50 p-4">
                      <p className="text-xs font-semibold uppercase tracking-[0.08em] text-amber-brand-600">
                        Rejected
                      </p>
                      <p className="mt-1 font-display text-2xl font-semibold text-forest-900">
                        {donation.rejectedQuantity ?? "—"}
                      </p>
                    </div>
                  </div>
                  {donation.verifiedQuantity === undefined ? (
                    <Alert tone="warning">
                      Verification is pending at the collection centre.
                    </Alert>
                  ) : (
                    <DetailList
                      items={[
                        {
                          label: "Verified condition",
                          value: donation.verifiedCondition
                            ? VERIFIED_CONDITION_LABELS[
                                donation.verifiedCondition
                              ]
                            : "—",
                        },
                        {
                          label: "Last updated",
                          value: formatDateTime(donation.updatedAt),
                        },
                      ]}
                    />
                  )}
                  {donation.staffNotes ? (
                    <div className="rounded-xl border border-cream-200 bg-cream-50 p-4">
                      <p className="text-xs font-semibold uppercase tracking-[0.08em] text-ink-500">
                        Centre notes
                      </p>
                      <p className="mt-1.5 text-sm leading-6 text-ink-700">
                        {donation.staffNotes}
                      </p>
                    </div>
                  ) : null}
                </div>
              )}
            </CardBody>
          </Card>
        </div>

        <Card className="self-start">
          <CardHeader
            title="Donation history"
            description="Newest events appear at the bottom."
          />
          <CardBody>
            <DonationEventsTimeline events={events} />
          </CardBody>
        </Card>
      </div>
    </>
  );
}

export function DonorDonationTracking({ donationId }: { donationId: string }) {
  const { data, error, loading, reload } = useResource<DonationDetail>(
    () => getDataProvider().getDonation(donationId),
    [donationId],
  );

  if (loading) return <LoadingState label="Loading status…" />;
  if (error || !data) {
    return (
      <ErrorState
        error={error ?? new Error("Donation not found.")}
        title="We could not load this status"
        onRetry={reload}
      />
    );
  }

  const { donation, events } = data;
  const stoppedMessage =
    donation.status === "REJECTED"
      ? "The collection centre rejected these items. They did not enter stock."
      : donation.status === "CANCELLED"
        ? "This pledge was cancelled and did not enter stock."
        : undefined;

  return (
    <>
      <PageHeader
        backHref={`/donor/donations/${donation.donationId}`}
        backLabel="Donation details"
        eyebrow="Status tracking"
        title={`${donation.quantity} ${pluralise(donation.quantity, ITEM_TYPE_LABELS[donation.itemType].toLowerCase())}`}
        description="Follow the physical journey of your donation. Each stage is recorded by the people who handle the items."
        actions={<DonationStatusBadge status={donation.status} />}
      />

      <Card>
        <CardHeader
          title="Journey"
          description={
            donation.centreName
              ? `Collection centre: ${donation.centreName}`
              : undefined
          }
          action={
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-forest-700">
              <ClipboardCheck aria-hidden className="size-3.5" />
              {formatDateTime(donation.updatedAt)}
            </span>
          }
        />
        <CardBody>
          <DonationProgress
            status={donation.status}
            cancelledOrRejected={stoppedMessage}
          />
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Recorded events" />
        <CardBody>
          <DonationEventsTimeline events={events} />
        </CardBody>
      </Card>
    </>
  );
}
