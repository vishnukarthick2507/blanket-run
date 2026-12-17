"use client";

import { ArrowRight, PackageCheck, PackageOpen, Warehouse } from "lucide-react";
import { InventoryAdjustmentForm } from "@/components/centre/InventoryAdjustmentForm";
import { ButtonLink } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/Feedback";
import { PageHeader } from "@/components/ui/PageHeader";
import { StatCard } from "@/components/ui/StatCard";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { Table, Td, Th } from "@/components/ui/Table";
import { useAuth } from "@/lib/auth/AuthContext";
import { getDataProvider } from "@/lib/data";
import {
  ITEM_TYPE_LABELS,
  VERIFIED_CONDITION_LABELS,
} from "@/lib/domain/status";
import { useResource } from "@/lib/hooks/useResource";
import type { InventoryBalance } from "@/lib/types";
import { formatDateTime } from "@/lib/utils";

export default function InventoryPage() {
  const { session } = useAuth();
  const centreId = session?.centreId ?? "";
  const { data, error, loading, reload } = useResource<InventoryBalance[]>(
    () =>
      centreId ? getDataProvider().getInventory(centreId) : Promise.resolve([]),
    [centreId],
  );

  const balances = data ?? [];
  const totalAvailable = balances.reduce(
    (sum, row) => sum + row.availableQty,
    0,
  );
  const totalReserved = balances.reduce((sum, row) => sum + row.reservedQty, 0);
  const totalDelivered = balances.reduce(
    (sum, row) => sum + row.deliveredQty,
    0,
  );

  return (
    <>
      <PageHeader
        eyebrow="Inventory management"
        title="Verified stock balances"
        description="Only physically received and verified items appear here. Balances are split by item type and condition."
        actions={
          <ButtonLink href="/centre/inventory/ledger" variant="secondary">
            View ledger
            <ArrowRight aria-hidden className="size-4" />
          </ButtonLink>
        }
      />

      {!centreId ? (
        <EmptyState
          title="No centre linked"
          description="Ask a platform admin to link your account to a collection centre."
        />
      ) : loading ? (
        <LoadingState label="Loading inventory…" />
      ) : error ? (
        <ErrorState error={error} onRetry={reload} />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-3">
            <StatCard
              label="Available"
              value={totalAvailable}
              icon={Warehouse}
              hint="Ready to reserve for approved requests"
            />
            <StatCard
              label="Reserved"
              value={totalReserved}
              icon={PackageOpen}
              tone="amber"
              hint="Held for requests and awaiting delivery"
            />
            <StatCard
              label="Delivered"
              value={totalDelivered}
              icon={PackageCheck}
              hint="Receipt confirmed by shelters"
            />
          </div>

          <Card>
            <CardHeader
              title="Stock by item and condition"
              description="Damaged items are never available for allocation."
            />
            {balances.length === 0 ? (
              <CardBody>
                <EmptyState
                  title="No verified stock yet"
                  description="Verify a received donation to add the first items to inventory."
                  actionLabel="Open verification queue"
                  actionHref="/centre/verify"
                />
              </CardBody>
            ) : (
              <Table
                caption="Inventory balances"
                head={
                  <>
                    <Th>Item</Th>
                    <Th>Condition</Th>
                    <Th className="text-right">Available</Th>
                    <Th className="text-right">Reserved</Th>
                    <Th className="text-right">Delivered</Th>
                    <Th>Last updated</Th>
                  </>
                }
              >
                {balances.map((row) => (
                  <tr key={`${row.itemType}-${row.condition}`}>
                    <Td className="font-semibold text-forest-900">
                      {ITEM_TYPE_LABELS[row.itemType]}
                    </Td>
                    <Td>
                      <StatusBadge
                        label={VERIFIED_CONDITION_LABELS[row.condition]}
                        tone={
                          row.condition === "DAMAGED"
                            ? "red"
                            : row.condition === "GOOD"
                              ? "green"
                              : "blue"
                        }
                      />
                    </Td>
                    <Td className="text-right font-semibold tabular-nums text-forest-900">
                      {row.availableQty}
                    </Td>
                    <Td className="text-right tabular-nums">
                      {row.reservedQty}
                    </Td>
                    <Td className="text-right tabular-nums">
                      {row.deliveredQty}
                    </Td>
                    <Td className="whitespace-nowrap text-xs">
                      {formatDateTime(row.updatedAt)}
                    </Td>
                  </tr>
                ))}
              </Table>
            )}
          </Card>

          <Card>
            <CardHeader
              title="Manual stock adjustment"
              description="Use this for audited corrections, such as damaged stock write-offs. Every adjustment needs a reason."
            />
            <CardBody>
              <InventoryAdjustmentForm
                centreId={centreId}
                onAdjusted={reload}
              />
            </CardBody>
          </Card>
        </>
      )}
    </>
  );
}
