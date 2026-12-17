"use client";

import { ArrowRight, ClipboardCheck, Package, Warehouse } from "lucide-react";
import { AllocationForm } from "@/components/centre/AllocationForm";
import { ApproveRequestButton } from "@/components/centre/ApproveRequestButton";
import { RequestStatusBadge } from "@/components/donations/DonationStatusBadge";
import { Alert } from "@/components/ui/Alert";
import { ButtonLink } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/Feedback";
import { PageHeader } from "@/components/ui/PageHeader";
import { StatCard } from "@/components/ui/StatCard";
import { useAuth } from "@/lib/auth/AuthContext";
import { getDataProvider } from "@/lib/data";
import { ITEM_TYPE_LABELS, URGENCY_LABELS } from "@/lib/domain/status";
import { remainingToAllocate } from "@/lib/domain/workflow";
import { useResource } from "@/lib/hooks/useResource";
import type {
  InventoryBalance,
  Paginated,
  ShelterRequest,
  Donation,
} from "@/lib/types";
import { formatDate } from "@/lib/utils";

interface CentreOverviewData {
  inventory: InventoryBalance[];
  pending: Paginated<Donation>;
  received: Paginated<Donation>;
  requests: Paginated<ShelterRequest>;
}

export default function CentreOverviewPage() {
  const { session } = useAuth();
  const centreId = session?.centreId ?? "";
  const centreName = session?.centreName ?? "Collection centre";

  const { data, error, loading, reload } =
    useResource<CentreOverviewData>(async () => {
      if (!centreId) {
        return {
          inventory: [],
          pending: { items: [], nextToken: null },
          received: { items: [], nextToken: null },
          requests: { items: [], nextToken: null },
        };
      }
      const provider = getDataProvider();
      const [inventory, pending, received, requests] = await Promise.all([
        provider.getInventory(centreId),
        provider.listDonations({ scope: "pending", pageSize: 100 }),
        provider.listDonations({ scope: "received", pageSize: 100 }),
        provider.listRequests({ pageSize: 100 }),
      ]);
      return { inventory, pending, received, requests };
    }, [centreId]);

  if (!centreId) {
    return (
      <>
        <PageHeader
          eyebrow="Collection centre"
          title="No centre is linked yet"
        />
        <Alert tone="info" title="Centre assignment needed">
          {session?.role === "NGO_ADMIN"
            ? "NGO admin accounts do not automatically receive centre verification or inventory privileges. Platform staff must assign your membership to an approved centre and grant permissions separately."
            : "Your account does not have an assigned collection centre. Ask a platform admin to link your membership to a centre."}
        </Alert>
      </>
    );
  }

  return (
    <>
      <PageHeader
        eyebrow="Collection centre"
        title={centreName}
        description="Receive donations, verify items, and keep stock balances accurate."
        actions={
          <>
            <ButtonLink href="/centre/receive" variant="secondary">
              Receive donations
            </ButtonLink>
            <ButtonLink href="/centre/verify">
              Verify donations
              <ArrowRight aria-hidden className="size-4" />
            </ButtonLink>
          </>
        }
      />

      {loading ? (
        <LoadingState label="Loading centre activity…" />
      ) : error || !data ? (
        <ErrorState error={error} onRetry={reload} />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard
              label="Awaiting receipt"
              value={data.pending.items.length}
              icon={Package}
              tone="amber"
              hint="Pledges not yet received at the centre"
            />
            <StatCard
              label="Awaiting verification"
              value={data.received.items.length}
              icon={ClipboardCheck}
              tone="neutral"
              hint="Received, waiting for inspection"
            />
            <StatCard
              label="Available stock"
              value={data.inventory.reduce(
                (sum, row) => sum + row.availableQty,
                0,
              )}
              icon={Warehouse}
              hint="Verified items ready to reserve"
            />
            <StatCard
              label="Reserved for requests"
              value={data.inventory.reduce(
                (sum, row) => sum + row.reservedQty,
                0,
              )}
              icon={ArrowRight}
              tone="amber"
              hint="Held for approved shelter requests"
            />
          </div>

          <Card>
            <CardHeader
              title="Requests waiting for approval"
              description="Review new shelter requests before stock can be reserved for them."
            />
            <CardBody className="space-y-3">
              {(() => {
                const submitted = data.requests.items.filter((request) =>
                  ["SUBMITTED", "UNDER_REVIEW"].includes(request.status),
                );
                if (submitted.length === 0) {
                  return (
                    <EmptyState
                      title="No requests need approval"
                      description="New shelter requests appear here for review."
                    />
                  );
                }
                return submitted.map((request) => (
                  <article
                    key={request.requestId}
                    className="flex flex-col gap-3 rounded-2xl border border-cream-200 bg-cream-50 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5"
                  >
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-base font-semibold text-forest-900">
                          {request.quantity}{" "}
                          {ITEM_TYPE_LABELS[request.itemType].toLowerCase()}
                          (s) requested
                        </h3>
                        <RequestStatusBadge status={request.status} />
                        <span className="rounded-full border border-cream-300 bg-white px-2.5 py-1 text-xs font-semibold text-ink-700">
                          {URGENCY_LABELS[request.urgency]} urgency
                        </span>
                      </div>
                      <p className="mt-1.5 text-xs text-ink-500">
                        {request.deliveryArea ?? "Delivery area not given"} ·
                        Needed by {formatDate(request.neededBy)} · Request{" "}
                        {request.requestId}
                      </p>
                      <p className="mt-1 text-xs text-ink-500">
                        Private shelter notes are not shown to centre staff.
                      </p>
                    </div>
                    <ApproveRequestButton
                      requestId={request.requestId}
                      onApproved={reload}
                    />
                  </article>
                ));
              })()}
            </CardBody>
          </Card>

          <Card>
            <CardHeader
              title="Approved requests waiting for stock"
              description="Only available verified stock can be reserved. Allocation uses a documented API endpoint."
              action={
                <ButtonLink href="/centre/inventory" variant="ghost" size="sm">
                  View inventory
                  <ArrowRight aria-hidden className="size-4" />
                </ButtonLink>
              }
            />
            <CardBody className="space-y-4">
              {(() => {
                const waiting = data.requests.items.filter(
                  (request) =>
                    ["APPROVED", "PARTIALLY_ALLOCATED"].includes(
                      request.status,
                    ) && remainingToAllocate(request) > 0,
                );
                if (waiting.length === 0) {
                  return (
                    <EmptyState
                      title="No approved request needs stock"
                      description="New approved shelter requests will appear here for allocation."
                    />
                  );
                }
                return waiting.map((request) => (
                  <article
                    key={request.requestId}
                    className="rounded-2xl border border-cream-200 bg-cream-50 p-4 sm:p-5"
                  >
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-base font-semibold text-forest-900">
                            {request.quantity}{" "}
                            {ITEM_TYPE_LABELS[request.itemType].toLowerCase()}
                            (s) requested
                          </h3>
                          <RequestStatusBadge status={request.status} />
                          <span className="rounded-full border border-cream-300 bg-white px-2.5 py-1 text-xs font-semibold text-ink-700">
                            {URGENCY_LABELS[request.urgency]} urgency
                          </span>
                        </div>
                        <p className="mt-1.5 text-xs text-ink-500">
                          {request.deliveryArea ?? "Delivery area not given"} ·
                          Needed by {formatDate(request.neededBy)} · Request{" "}
                          {request.requestId}
                        </p>
                        <p className="mt-1 text-xs text-ink-500">
                          Allocated {request.allocatedQuantity} of{" "}
                          {request.quantity}. Private shelter notes are not
                          shown to centre staff.
                        </p>
                      </div>
                    </div>
                    <div className="mt-4 border-t border-cream-200 pt-4">
                      <AllocationForm
                        key={`${request.requestId}-${request.allocatedQuantity}`}
                        request={request}
                        centreId={centreId}
                        centreName={centreName}
                        balances={data.inventory}
                        onAllocated={reload}
                      />
                    </div>
                  </article>
                ));
              })()}
            </CardBody>
          </Card>
        </>
      )}
    </>
  );
}
