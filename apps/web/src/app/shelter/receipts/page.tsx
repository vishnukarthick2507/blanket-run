"use client";

import { ChevronRight, ClipboardCheck } from "lucide-react";
import Link from "next/link";
import { Alert } from "@/components/ui/Alert";
import { Card } from "@/components/ui/Card";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/Feedback";
import { PageHeader } from "@/components/ui/PageHeader";
import { useAuth } from "@/lib/auth/AuthContext";
import { getDataProvider, isMockDataSource } from "@/lib/data";
import {
  ITEM_TYPE_LABELS,
  VERIFIED_CONDITION_LABELS,
} from "@/lib/domain/status";
import { useResource } from "@/lib/hooks/useResource";
import type { DeliveryTask, Paginated } from "@/lib/types";
import { formatDateTime, pluralise } from "@/lib/utils";

export default function DeliveryReceiptsPage() {
  const { session } = useAuth();
  const { data, error, loading, reload } = useResource<Paginated<DeliveryTask>>(
    () =>
      getDataProvider().listTasks({ scope: "awaiting_receipt", pageSize: 50 }),
    [session?.shelterId],
  );

  const tasks = data?.items ?? [];

  return (
    <>
      <PageHeader
        eyebrow="Delivery receipt confirmation"
        title="Confirm what arrived"
        description="Check the items handed over by the volunteer, then confirm the quantity received. This completes the delivery."
      />

      {!isMockDataSource() ? (
        <Alert tone="info" title="Awaiting backend approval">
          Listing deliveries that await receipt confirmation is a proposed
          endpoint. The /v1 contract currently documents only the receipt
          confirmation itself.
        </Alert>
      ) : null}

      {loading ? (
        <LoadingState label="Loading deliveries…" />
      ) : error ? (
        <ErrorState error={error} onRetry={reload} />
      ) : tasks.length === 0 ? (
        <EmptyState
          icon={<ClipboardCheck aria-hidden className="size-5" />}
          title="No deliveries are waiting for confirmation"
          description="When a volunteer hands over items in transit, the delivery will appear here for receipt confirmation."
        />
      ) : (
        <Card>
          <ul className="divide-y divide-cream-100">
            {tasks.map((task) => (
              <li key={task.taskId}>
                <Link
                  href={`/shelter/receipts/${task.taskId}`}
                  className="group flex flex-col gap-2 px-5 py-4 transition-colors hover:bg-cream-50 sm:flex-row sm:items-center sm:justify-between sm:px-6"
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-forest-900">
                      {task.quantity}{" "}
                      {pluralise(
                        task.quantity,
                        ITEM_TYPE_LABELS[task.itemType].toLowerCase(),
                      )}{" "}
                      · {VERIFIED_CONDITION_LABELS[task.condition]}
                    </p>
                    <p className="mt-1 text-xs text-ink-500">
                      Awaiting confirmation · From {task.centreName}
                      {task.volunteerName
                        ? ` · Volunteer ${task.volunteerName}`
                        : ""}{" "}
                      · Updated {formatDateTime(task.updatedAt)}
                    </p>
                  </div>
                  <span className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-forest-700 group-hover:text-forest-900">
                    Confirm receipt
                    <ChevronRight aria-hidden className="size-4" />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </>
  );
}
