"use client";

import { useState } from "react";
import { Building2, ClipboardCheck, ClipboardList, Truck } from "lucide-react";
import { AllocationForm } from "@/components/centre/AllocationForm";
import { ApproveRequestButton } from "@/components/centre/ApproveRequestButton";
import { RequestStatusBadge } from "@/components/donations/DonationStatusBadge";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/Feedback";
import { SelectField } from "@/components/ui/Field";
import { PageHeader } from "@/components/ui/PageHeader";
import { StatCard } from "@/components/ui/StatCard";
import { getErrorMessage } from "@/lib/api/client";
import { getDataProvider } from "@/lib/data";
import { ITEM_TYPE_LABELS, URGENCY_LABELS } from "@/lib/domain/status";
import { remainingToAllocate } from "@/lib/domain/workflow";
import { useMutation, useResource } from "@/lib/hooks/useResource";
import type {
  InventoryBalance,
  Organisation,
  Paginated,
  ShelterRequest,
} from "@/lib/types";
import { formatDate } from "@/lib/utils";

interface NgoData {
  requests: Paginated<ShelterRequest>;
  centres: Organisation[];
}

export function NgoWorkspace() {
  const { data, error, loading, reload } = useResource<NgoData>(async () => {
    const provider = getDataProvider();
    const [requests, orgs] = await Promise.all([
      provider.listRequests({ pageSize: 100 }),
      provider.listPublicOrganisations({
        type: "COLLECTION_CENTRE",
        status: "APPROVED",
      }),
    ]);
    return { requests, centres: orgs.items };
  }, []);

  const [selectedCentreId, setSelectedCentreId] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const actionMutation = useMutation();

  const effectiveCentreId = selectedCentreId || data?.centres[0]?.orgId || "";

  const { data: centreInventory, reload: reloadInventory } = useResource<
    InventoryBalance[]
  >(async () => {
    if (!effectiveCentreId) return [];
    return getDataProvider().getInventory(effectiveCentreId);
  }, [effectiveCentreId]);

  const onReject = async (requestId: string) => {
    setNotice(null);
    const res = await actionMutation.run(() =>
      getDataProvider().rejectRequest(requestId, "Rejected by NGO admin"),
    );
    if (res) {
      setNotice("Request rejected.");
      reload();
    }
  };

  const onResolveAmendment = async (
    requestId: string,
    decision:
      | "CONTINUE_ORIGINAL"
      | "RETURN_EXCESS"
      | "REASSIGN_EXCESS"
      | "APPROVE_AMENDMENT",
  ) => {
    setNotice(null);
    const res = await actionMutation.run(() =>
      getDataProvider().resolveAmendment(requestId, { decision }),
    );
    if (res) {
      setNotice(`Amendment resolved: ${decision.replaceAll("_", " ")}.`);
      reload();
    }
  };

  if (loading) return <LoadingState label="Loading NGO coordination…" />;
  if (error || !data) return <ErrorState error={error} onRetry={reload} />;

  const requests = data.requests.items;
  const submitted = requests.filter(
    (r) => r.status === "SUBMITTED" || r.status === "UNDER_REVIEW",
  );
  const allocatable = requests.filter(
    (r) =>
      (r.status === "APPROVED" || r.status === "PARTIALLY_ALLOCATED") &&
      remainingToAllocate(r) > 0,
  );
  const pendingAmendments = requests.filter(
    (r) => r.pendingAmendment?.status === "PENDING_APPROVAL",
  );

  return (
    <>
      <PageHeader
        eyebrow="NGO coordination"
        title="Requests & Allocations"
        description="Review shelter requests, approve or reject them, resolve mid-route changes, and allocate verified centre inventory."
      />

      {notice ? <Alert tone="success">{notice}</Alert> : null}
      {actionMutation.error ? (
        <Alert tone="error" title="Action failed">
          {getErrorMessage(actionMutation.error)}
        </Alert>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Pending approval"
          value={submitted.length}
          hint="Awaiting NGO review"
          icon={ClipboardList}
        />
        <StatCard
          label="Ready to allocate"
          value={allocatable.length}
          hint="Approved requests needing stock"
          icon={ClipboardCheck}
        />
        <StatCard
          label="Mid-route changes"
          value={pendingAmendments.length}
          hint="Awaiting authorised decision"
          icon={Truck}
        />
        <StatCard
          label="Approved centres"
          value={data.centres.length}
          hint="Available for allocation"
          icon={Building2}
        />
      </div>

      {pendingAmendments.length > 0 ? (
        <Card>
          <CardHeader
            title="Mid-route requirement changes"
            description="Deliveries already in transit require an explicit decision."
          />
          <CardBody className="space-y-4">
            {pendingAmendments.map((req) => (
              <div
                key={req.requestId}
                className="rounded-xl border border-amber-brand-300 bg-amber-brand-50/50 p-4 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-forest-900">
                    {req.quantity} {ITEM_TYPE_LABELS[req.itemType]} →{" "}
                    {req.pendingAmendment?.requestedQuantity} requested
                  </p>
                  <RequestStatusBadge status={req.status} />
                </div>
                <p className="text-xs text-ink-700">
                  {req.pendingAmendment?.reason}
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={actionMutation.pending}
                    onClick={() =>
                      void onResolveAmendment(
                        req.requestId,
                        "CONTINUE_ORIGINAL",
                      )
                    }
                  >
                    Continue original
                  </Button>
                  <Button
                    size="sm"
                    disabled={actionMutation.pending}
                    onClick={() =>
                      void onResolveAmendment(req.requestId, "RETURN_EXCESS")
                    }
                  >
                    Return excess
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={actionMutation.pending}
                    onClick={() =>
                      void onResolveAmendment(req.requestId, "REASSIGN_EXCESS")
                    }
                  >
                    Reassign excess
                  </Button>
                </div>
              </div>
            ))}
          </CardBody>
        </Card>
      ) : null}

      <Card>
        <CardHeader
          title="Shelter requests waiting for approval"
          description="Approve eligible requests or reject them with a reason."
        />
        <CardBody>
          {submitted.length === 0 ? (
            <EmptyState
              title="No requests waiting for approval"
              description="New shelter requests will appear here."
            />
          ) : (
            <ul className="space-y-4">
              {submitted.map((req) => (
                <li
                  key={req.requestId}
                  className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-cream-200 p-4"
                >
                  <div>
                    <p className="text-sm font-semibold text-forest-900">
                      {req.quantity} {ITEM_TYPE_LABELS[req.itemType]} ·{" "}
                      {URGENCY_LABELS[req.urgency]}
                    </p>
                    <p className="text-xs text-ink-500">
                      Shelter {req.shelterOrgId} ·{" "}
                      {req.deliveryArea ?? "Area not specified"} · Needed{" "}
                      {formatDate(req.neededBy)}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <ApproveRequestButton
                      requestId={req.requestId}
                      onApproved={reload}
                    />
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={actionMutation.pending}
                      onClick={() => void onReject(req.requestId)}
                    >
                      Reject
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          title="Allocate centre stock to approved requests"
          description="Select an approved collection centre to reserve stock and create volunteer delivery tasks."
        />
        <CardBody className="space-y-5">
          {data.centres.length > 0 ? (
            <SelectField
              label="Collection centre"
              name="centreId"
              value={effectiveCentreId}
              onChange={(e) => setSelectedCentreId(e.target.value)}
            >
              {data.centres.map((c) => (
                <option key={c.orgId} value={c.orgId}>
                  {c.name} ({c.city})
                </option>
              ))}
            </SelectField>
          ) : (
            <Alert tone="warning">
              No approved collection centres are available yet.
            </Alert>
          )}

          {allocatable.length === 0 ? (
            <EmptyState
              title="No approved requests waiting for allocation"
              description="Approve a shelter request above to allocate stock."
            />
          ) : effectiveCentreId ? (
            <ul className="space-y-4">
              {allocatable.map((req) => (
                <li
                  key={req.requestId}
                  className="rounded-xl border border-cream-200 p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold text-forest-900">
                        {req.quantity} {ITEM_TYPE_LABELS[req.itemType]} ·{" "}
                        {URGENCY_LABELS[req.urgency]}
                      </p>
                      <p className="text-xs text-ink-500">
                        {remainingToAllocate(req)} remaining to allocate
                      </p>
                    </div>
                    <RequestStatusBadge status={req.status} />
                  </div>
                  <AllocationForm
                    centreId={effectiveCentreId}
                    centreName={
                      data.centres.find((c) => c.orgId === effectiveCentreId)
                        ?.name ?? effectiveCentreId
                    }
                    request={req}
                    balances={centreInventory ?? []}
                    onAllocated={() => {
                      reload();
                      reloadInventory();
                    }}
                  />
                </li>
              ))}
            </ul>
          ) : null}
        </CardBody>
      </Card>
    </>
  );
}
