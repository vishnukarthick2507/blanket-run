"use client";

import Link from "next/link";
import { Truck } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/Feedback";
import { PageHeader } from "@/components/ui/PageHeader";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { Table, Td, Th } from "@/components/ui/Table";
import { useAuth } from "@/lib/auth/AuthContext";
import { getDataProvider } from "@/lib/data";
import {
  ALLOCATION_STATUS,
  ITEM_TYPE_LABELS,
  VERIFIED_CONDITION_LABELS,
} from "@/lib/domain/status";
import { useResource } from "@/lib/hooks/useResource";
import type { Allocation, ShelterRequest } from "@/lib/types";
import { formatDateTime } from "@/lib/utils";

interface AllocationRow extends Allocation {
  requestQuantity: number;
}

export default function AllocationTrackingPage() {
  const { session } = useAuth();
  const { data, error, loading, reload } = useResource<
    AllocationRow[]
  >(async () => {
    const requests: ShelterRequest[] = (
      await getDataProvider().listRequests({ pageSize: 100 })
    ).items;
    return requests
      .flatMap((request) =>
        request.allocations.map((allocation) => ({
          ...allocation,
          requestQuantity: request.quantity,
        })),
      )
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [session?.shelterId]);

  const allocations = data ?? [];

  return (
    <>
      <PageHeader
        eyebrow="Allocation tracking"
        title="Stock reserved for your shelter"
        description="Each allocation comes from a collection centre's available verified stock. Deliveries are complete only after you confirm receipt."
      />

      {loading ? (
        <LoadingState label="Loading allocations…" />
      ) : error ? (
        <ErrorState error={error} onRetry={reload} />
      ) : allocations.length === 0 ? (
        <EmptyState
          icon={<Truck aria-hidden className="size-5" />}
          title="No allocations yet"
          description="Once a request is approved and stock is reserved, the allocation will be shown here."
          actionLabel="View my requests"
          actionHref="/shelter/requests"
        />
      ) : (
        <Card>
          <Table
            caption="Allocations for your shelter"
            head={
              <>
                <Th>Allocation</Th>
                <Th>Request</Th>
                <Th>Collection centre</Th>
                <Th>Item</Th>
                <Th className="text-right">Quantity</Th>
                <Th>Status</Th>
                <Th>Reserved on</Th>
              </>
            }
          >
            {allocations.map((allocation) => {
              const meta = ALLOCATION_STATUS[allocation.status];
              return (
                <tr key={allocation.allocationId}>
                  <Td className="font-mono text-xs">
                    {allocation.allocationId}
                  </Td>
                  <Td>
                    <Link
                      href={`/shelter/requests/${allocation.requestId}`}
                      className="font-semibold text-forest-700 underline decoration-forest-200 underline-offset-4 hover:text-forest-900"
                    >
                      {allocation.requestId}
                    </Link>
                    <span className="block text-xs text-ink-500">
                      {allocation.requestQuantity} requested
                    </span>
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
          <p className="border-t border-cream-200 px-5 py-4 text-xs text-ink-500 sm:px-6">
            Delivery is complete only after your shelter confirms receipt. Open
            deliveries that are in transit appear on the{" "}
            <Link
              href="/shelter/receipts"
              className="font-semibold text-forest-700 underline underline-offset-4"
            >
              delivery receipts page
            </Link>
            .
          </p>
        </Card>
      )}
    </>
  );
}
