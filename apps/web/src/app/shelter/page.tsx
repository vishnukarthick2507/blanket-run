"use client";

import Link from "next/link";
import {
  ArrowRight,
  ClipboardCheck,
  ClipboardList,
  PackageCheck,
  PlusCircle,
} from "lucide-react";
import { RequestStatusBadge } from "@/components/donations/DonationStatusBadge";
import { ButtonLink } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/Feedback";
import { PageHeader } from "@/components/ui/PageHeader";
import { StatCard } from "@/components/ui/StatCard";
import { useAuth } from "@/lib/auth/AuthContext";
import { getDataProvider } from "@/lib/data";
import { ITEM_TYPE_LABELS, URGENCY_LABELS } from "@/lib/domain/status";
import { useResource } from "@/lib/hooks/useResource";
import type { DeliveryTask, Paginated, ShelterRequest } from "@/lib/types";
import { formatDate, pluralise } from "@/lib/utils";

interface ShelterOverviewData {
  requests: Paginated<ShelterRequest>;
  receipts: Paginated<DeliveryTask>;
}

const OPEN_STATUSES = [
  "SUBMITTED",
  "UNDER_REVIEW",
  "APPROVED",
  "PARTIALLY_ALLOCATED",
];

export default function ShelterOverviewPage() {
  const { session } = useAuth();
  const { data, error, loading, reload } =
    useResource<ShelterOverviewData>(async () => {
      const provider = getDataProvider();
      const requests = await provider.listRequests({ pageSize: 100 });
      let receipts: Paginated<DeliveryTask> = { items: [], nextToken: null };
      try {
        receipts = await provider.listTasks({
          scope: "awaiting_receipt",
          pageSize: 100,
        });
      } catch {
        // The awaiting-receipt list is a proposed endpoint in API mode. The rest
        // of the overview still loads.
      }
      return { requests, receipts };
    }, [session?.shelterId]);

  const requests = data?.requests.items ?? [];
  const awaitingReceipt = data?.receipts.items ?? [];
  const openRequests = requests.filter((request) =>
    OPEN_STATUSES.includes(request.status),
  ).length;
  const fullyAllocated = requests.filter(
    (request) => request.status === "FULLY_ALLOCATED",
  ).length;
  const fulfilled = requests.filter(
    (request) => request.status === "FULFILLED",
  ).length;

  return (
    <>
      <PageHeader
        eyebrow="Shelter dashboard"
        title={session?.shelterName ?? "Shelter dashboard"}
        description="Request blankets and jackets for the people you support, and confirm what actually arrives."
        actions={
          <ButtonLink href="/shelter/requests/new">
            <PlusCircle aria-hidden className="size-4" />
            Create request
          </ButtonLink>
        }
      />

      {loading ? (
        <LoadingState label="Loading shelter activity…" />
      ) : error ? (
        <ErrorState error={error} onRetry={reload} />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard
              label="Open requests"
              value={openRequests}
              icon={ClipboardList}
              tone="amber"
              hint="Submitted, under review, approved, or partly allocated"
            />
            <StatCard
              label="Fully allocated"
              value={fullyAllocated}
              icon={PackageCheck}
              hint="Reserved and waiting for delivery"
            />
            <StatCard
              label="Fulfilled"
              value={fulfilled}
              icon={ClipboardCheck}
              hint="Every delivery was confirmed"
            />
            <StatCard
              label="Awaiting receipt confirmation"
              value={awaitingReceipt.length}
              icon={ClipboardCheck}
              tone="amber"
              hint="Deliveries awaiting your confirmation"
            />
          </div>

          {awaitingReceipt.length > 0 ? (
            <Card>
              <CardHeader
                title="Deliveries waiting for receipt confirmation"
                description="Confirm the quantity received when the volunteer hands over the items."
                action={
                  <ButtonLink
                    href="/shelter/receipts"
                    size="sm"
                    variant="secondary"
                  >
                    Open receipts
                    <ArrowRight aria-hidden className="size-4" />
                  </ButtonLink>
                }
              />
              <CardBody className="space-y-3">
                {awaitingReceipt.map((task) => (
                  <div
                    key={task.taskId}
                    className="flex flex-col gap-2 rounded-xl border border-amber-brand-200 bg-amber-brand-50/60 p-4 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div>
                      <p className="text-sm font-semibold text-forest-900">
                        {task.quantity}{" "}
                        {pluralise(
                          task.quantity,
                          ITEM_TYPE_LABELS[task.itemType].toLowerCase(),
                        )}{" "}
                        awaiting receipt confirmation
                      </p>
                      <p className="mt-1 text-xs text-ink-500">
                        From {task.centreName}
                        {task.volunteerName
                          ? ` · Volunteer ${task.volunteerName}`
                          : ""}
                      </p>
                    </div>
                    <ButtonLink
                      href={`/shelter/receipts/${task.taskId}`}
                      size="sm"
                    >
                      Confirm receipt
                    </ButtonLink>
                  </div>
                ))}
              </CardBody>
            </Card>
          ) : null}

          <Card>
            <CardHeader
              title="Recent requests"
              action={
                <ButtonLink href="/shelter/requests" variant="ghost" size="sm">
                  View all
                  <ArrowRight aria-hidden className="size-4" />
                </ButtonLink>
              }
            />
            {requests.length === 0 ? (
              <CardBody>
                <EmptyState
                  title="No requests yet"
                  description="Create a request when your shelter needs blankets or jackets."
                  actionLabel="Create request"
                  actionHref="/shelter/requests/new"
                />
              </CardBody>
            ) : (
              <ul className="divide-y divide-cream-100">
                {requests.slice(0, 5).map((request) => (
                  <li key={request.requestId}>
                    <Link
                      href={`/shelter/requests/${request.requestId}`}
                      className="flex flex-col gap-2 px-5 py-4 transition-colors hover:bg-cream-50 sm:flex-row sm:items-center sm:justify-between sm:px-6"
                    >
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="font-semibold text-forest-900">
                            {request.quantity}{" "}
                            {pluralise(
                              request.quantity,
                              ITEM_TYPE_LABELS[request.itemType].toLowerCase(),
                            )}
                          </p>
                          <RequestStatusBadge status={request.status} />
                          <span className="rounded-full border border-cream-300 bg-white px-2.5 py-1 text-xs font-semibold text-ink-700">
                            {URGENCY_LABELS[request.urgency]}
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-ink-500">
                          Allocated {request.allocatedQuantity} of{" "}
                          {request.quantity} · Needed by{" "}
                          {formatDate(request.neededBy)}
                        </p>
                      </div>
                      <ArrowRight
                        aria-hidden
                        className="size-4 shrink-0 text-forest-600"
                      />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </>
      )}
    </>
  );
}
