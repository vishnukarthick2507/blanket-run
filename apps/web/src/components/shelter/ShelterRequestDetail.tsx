"use client";

import {
  ALLOCATION_STATUS,
  ITEM_TYPE_LABELS,
  URGENCY_LABELS,
  VERIFIED_CONDITION_LABELS,
} from "@/lib/domain/status";
import { useResource } from "@/lib/hooks/useResource";
import { getDataProvider } from "@/lib/data";
import type { ShelterRequest } from "@/lib/types";
import { formatDate, formatDateTime, pluralise } from "@/lib/utils";
import { RequestStatusBadge } from "@/components/donations/DonationStatusBadge";
import { Alert } from "@/components/ui/Alert";
import { ButtonLink } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { DetailList } from "@/components/ui/DetailList";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/Feedback";
import { PageHeader } from "@/components/ui/PageHeader";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { Table, Td, Th } from "@/components/ui/Table";

export function ShelterRequestDetail({ requestId }: { requestId: string }) {
  const {
    data: request,
    error,
    loading,
    reload,
  } = useResource<ShelterRequest>(
    () => getDataProvider().getRequest(requestId),
    [requestId],
  );

  if (loading) return <LoadingState label="Loading request…" />;
  if (error || !request) {
    return (
      <ErrorState
        error={error ?? new Error("Request not found.")}
        title="We could not open this request"
        onRetry={reload}
      />
    );
  }

  const label = ITEM_TYPE_LABELS[request.itemType].toLowerCase();
  const remaining = Math.max(0, request.quantity - request.allocatedQuantity);

  return (
    <>
      <PageHeader
        backHref="/shelter/requests"
        backLabel="My requests"
        eyebrow="Request details"
        title={`${request.quantity} ${pluralise(request.quantity, label)}`}
        description={`Reference ${request.requestId}`}
        actions={<RequestStatusBadge status={request.status} />}
      />

      <div className="grid gap-6 lg:grid-cols-[1.1fr_0.9fr]">
        <Card>
          <CardHeader title="Request summary" />
          <CardBody className="space-y-5">
            <DetailList
              items={[
                {
                  label: "Item type",
                  value: ITEM_TYPE_LABELS[request.itemType],
                },
                { label: "Quantity requested", value: request.quantity },
                { label: "Urgency", value: URGENCY_LABELS[request.urgency] },
                { label: "Needed by", value: formatDate(request.neededBy) },
                {
                  label: "Delivery area",
                  value: request.deliveryArea ?? "Not given",
                },
                {
                  label: "Allocated",
                  value: `${request.allocatedQuantity} of ${request.quantity}`,
                },
                { label: "Received so far", value: request.fulfilledQuantity },
                { label: "Still to allocate", value: remaining },
                {
                  label: "Submitted",
                  value: formatDateTime(request.createdAt),
                },
                {
                  label: "Last updated",
                  value: formatDateTime(request.updatedAt),
                },
              ]}
            />
            {request.notes ? (
              <div className="rounded-xl border border-cream-200 bg-cream-50 p-4">
                <p className="text-xs font-semibold uppercase tracking-[0.08em] text-ink-500">
                  Your notes
                </p>
                <p className="mt-1.5 text-sm leading-6 text-ink-700">
                  {request.notes}
                </p>
              </div>
            ) : null}
          </CardBody>
        </Card>

        <div className="space-y-6">
          <Card>
            <CardHeader title="What this status means" />
            <CardBody className="space-y-4">
              <RequestStatusBadge status={request.status} />
              <p className="text-sm leading-6 text-ink-500">
                {request.status === "SUBMITTED" &&
                  "Your request waits for review. No stock is reserved yet."}
                {request.status === "UNDER_REVIEW" &&
                  "A reviewer is checking the request. No stock is reserved yet."}
                {request.status === "APPROVED" &&
                  "The request is approved. Stock is reserved from available verified inventory."}
                {request.status === "PARTIALLY_ALLOCATED" &&
                  `${request.allocatedQuantity} of ${request.quantity} items are reserved or delivered. More stock is needed for the rest.`}
                {request.status === "FULLY_ALLOCATED" &&
                  "All requested items are reserved. Deliveries are in progress."}
                {request.status === "FULFILLED" &&
                  "Every allocated delivery was confirmed by your shelter."}
                {request.status === "REJECTED" &&
                  "The request was rejected. You can submit a new request with updated details."}
                {request.status === "CANCELLED" &&
                  "This request was cancelled."}
              </p>
              {request.status === "FULLY_ALLOCATED" ||
              request.status === "PARTIALLY_ALLOCATED" ? (
                <ButtonLink
                  href="/shelter/receipts"
                  variant="secondary"
                  size="sm"
                >
                  Confirm deliveries
                </ButtonLink>
              ) : null}
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Private shelter details" />
            <CardBody>
              <Alert tone="info">
                Your notes and full shelter contact details are shared only with
                the people who need them for a delivery. Collection centre staff
                and open-task volunteers do not see them.
              </Alert>
            </CardBody>
          </Card>
        </div>
      </div>

      <Card>
        <CardHeader
          title="Allocations"
          description="Stock reserved from collection centres for this request."
          action={
            <ButtonLink href="/shelter/allocations" variant="ghost" size="sm">
              Allocation tracking
            </ButtonLink>
          }
        />
        {request.allocations.length === 0 ? (
          <CardBody>
            <EmptyState
              title="No stock allocated yet"
              description="When a collection centre reserves verified stock for this request, the allocation will appear here."
            />
          </CardBody>
        ) : (
          <Table
            caption="Allocations for this request"
            head={
              <>
                <Th>Allocation</Th>
                <Th>Centre</Th>
                <Th>Item</Th>
                <Th className="text-right">Quantity</Th>
                <Th>Status</Th>
                <Th>Reserved on</Th>
              </>
            }
          >
            {request.allocations.map((allocation) => {
              const meta = ALLOCATION_STATUS[allocation.status];
              return (
                <tr key={allocation.allocationId}>
                  <Td className="font-mono text-xs">
                    {allocation.allocationId}
                  </Td>
                  <Td>{allocation.centreName}</Td>
                  <Td>
                    {ITEM_TYPE_LABELS[allocation.itemType]}
                    <span className="block text-xs text-ink-500">
                      {VERIFIED_CONDITION_LABELS[allocation.condition]}
                    </span>
                  </Td>
                  <Td className="text-right font-semibold tabular-nums text-forest-900">
                    {allocation.quantity}
                  </Td>
                  <Td>
                    <StatusBadge label={meta.label} tone={meta.tone} />
                  </Td>
                  <Td className="whitespace-nowrap text-xs">
                    {formatDateTime(allocation.createdAt)}
                  </Td>
                </tr>
              );
            })}
          </Table>
        )}
      </Card>
    </>
  );
}
