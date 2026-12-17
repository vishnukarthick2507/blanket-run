"use client";

import { Alert } from "@/components/ui/Alert";
import { Card } from "@/components/ui/Card";
import { ListFooter } from "@/components/ui/DetailList";
import { ErrorState, LoadingState } from "@/components/ui/Feedback";
import { PageHeader } from "@/components/ui/PageHeader";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { Table, Td, Th } from "@/components/ui/Table";
import { useAuth } from "@/lib/auth/AuthContext";
import { getDataProvider, isMockDataSource } from "@/lib/data";
import {
  ITEM_TYPE_LABELS,
  LEDGER_ENTRY_LABELS,
  VERIFIED_CONDITION_LABELS,
} from "@/lib/domain/status";
import { usePaginatedResource } from "@/lib/hooks/useResource";
import type { LedgerEntry } from "@/lib/types";
import { formatDateTime } from "@/lib/utils";

export default function InventoryLedgerPage() {
  const { session } = useAuth();
  const centreId = session?.centreId ?? "";
  const { items, error, loading, loadingMore, hasMore, loadMore, reload } =
    usePaginatedResource<LedgerEntry>(
      (nextToken) =>
        getDataProvider().listLedger(centreId, {
          pageSize: 20,
          ...(nextToken ? { nextToken } : {}),
        }),
      [centreId],
    );

  return (
    <>
      <PageHeader
        backHref="/centre/inventory"
        backLabel="Inventory"
        eyebrow="Inventory ledger"
        title="Every stock movement, in order"
        description="Receipts, reservations, releases, deliveries, and adjustments are recorded as ledger entries and never silently overwritten."
      />

      {!isMockDataSource() ? (
        <Alert tone="info" title="Awaiting backend approval">
          The ledger read endpoint is proposed and not in the /v1 contract yet.
        </Alert>
      ) : null}

      {!centreId ? (
        <ErrorState
          error={new Error("No collection centre is linked to your account.")}
        />
      ) : loading ? (
        <LoadingState label="Loading ledger entries…" />
      ) : error && items.length === 0 ? (
        <ErrorState error={error} onRetry={reload} />
      ) : (
        <Card>
          <Table
            caption="Inventory ledger"
            head={
              <>
                <Th>Recorded</Th>
                <Th>Type</Th>
                <Th>Item</Th>
                <Th className="text-right">Quantity</Th>
                <Th>Reference</Th>
                <Th>Note</Th>
              </>
            }
          >
            {items.map((entry) => {
              const meta = LEDGER_ENTRY_LABELS[entry.entryType];
              return (
                <tr key={entry.entryId}>
                  <Td className="whitespace-nowrap text-xs">
                    {formatDateTime(entry.createdAt)}
                  </Td>
                  <Td>
                    <StatusBadge label={meta.label} tone={meta.tone} />
                  </Td>
                  <Td>
                    <span className="font-medium text-forest-900">
                      {ITEM_TYPE_LABELS[entry.itemType]}
                    </span>
                    <span className="block text-xs text-ink-500">
                      {VERIFIED_CONDITION_LABELS[entry.condition]}
                    </span>
                  </Td>
                  <Td
                    className={`text-right font-semibold tabular-nums ${
                      entry.quantity < 0 ? "text-red-700" : "text-forest-900"
                    }`}
                  >
                    {entry.quantity > 0 ? `+${entry.quantity}` : entry.quantity}
                  </Td>
                  <Td className="font-mono text-xs">
                    {entry.referenceId ?? "—"}
                  </Td>
                  <Td className="max-w-xs text-xs">{entry.note ?? "—"}</Td>
                </tr>
              );
            })}
          </Table>
          {items.length === 0 ? (
            <p className="px-5 py-10 text-center text-sm text-ink-500 sm:px-6">
              No ledger entries have been recorded for this centre yet.
            </p>
          ) : null}
          {error ? (
            <div className="px-5 pb-4 sm:px-6">
              <ErrorState
                error={error}
                title="Could not load more entries"
                onRetry={loadMore}
              />
            </div>
          ) : null}
          {items.length > 0 ? (
            <ListFooter
              count={items.length}
              itemLabel="entry"
              hasMore={hasMore}
              loadingMore={loadingMore}
              onLoadMore={loadMore}
            />
          ) : null}
        </Card>
      )}
    </>
  );
}
