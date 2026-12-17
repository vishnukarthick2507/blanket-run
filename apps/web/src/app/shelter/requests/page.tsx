"use client";

import { ChevronRight, ClipboardList, PlusCircle } from "lucide-react";
import Link from "next/link";
import { RequestStatusBadge } from "@/components/donations/DonationStatusBadge";
import { ButtonLink } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { ListFooter } from "@/components/ui/DetailList";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/Feedback";
import { PageHeader } from "@/components/ui/PageHeader";
import { useAuth } from "@/lib/auth/AuthContext";
import { getDataProvider } from "@/lib/data";
import { ITEM_TYPE_LABELS, URGENCY_LABELS } from "@/lib/domain/status";
import { usePaginatedResource } from "@/lib/hooks/useResource";
import type { ShelterRequest } from "@/lib/types";
import { formatDate, pluralise } from "@/lib/utils";

export default function MyRequestsPage() {
  const { session } = useAuth();
  const { items, error, loading, loadingMore, hasMore, loadMore, reload } =
    usePaginatedResource<ShelterRequest>(
      (nextToken) =>
        getDataProvider().listRequests({
          pageSize: 20,
          ...(nextToken ? { nextToken } : {}),
        }),
      [session?.shelterId],
    );

  return (
    <>
      <PageHeader
        eyebrow="My requests"
        title="Requests from your shelter"
        description="Open a request to see its allocations and confirm receipts."
        actions={
          <ButtonLink href="/shelter/requests/new">
            <PlusCircle aria-hidden className="size-4" />
            Create request
          </ButtonLink>
        }
      />

      {loading ? (
        <LoadingState label="Loading requests…" />
      ) : error && items.length === 0 ? (
        <ErrorState error={error} onRetry={reload} />
      ) : items.length === 0 ? (
        <EmptyState
          icon={<ClipboardList aria-hidden className="size-5" />}
          title="No requests yet"
          description="When your shelter needs blankets or jackets, create a request and it will appear here."
          actionLabel="Create request"
          actionHref="/shelter/requests/new"
        />
      ) : (
        <Card>
          <ul className="divide-y divide-cream-100">
            {items.map((request) => (
              <li key={request.requestId}>
                <Link
                  href={`/shelter/requests/${request.requestId}`}
                  className="group flex flex-col gap-2 px-5 py-4 transition-colors hover:bg-cream-50 sm:flex-row sm:items-center sm:justify-between sm:px-6"
                >
                  <div className="min-w-0">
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
                        {URGENCY_LABELS[request.urgency]} urgency
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-ink-500">
                      Allocated {request.allocatedQuantity} of{" "}
                      {request.quantity}
                      {request.fulfilledQuantity > 0
                        ? ` · Received ${request.fulfilledQuantity}`
                        : ""}{" "}
                      · Needed by {formatDate(request.neededBy)} ·{" "}
                      {formatDate(request.createdAt)}
                    </p>
                  </div>
                  <span className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-forest-700 group-hover:text-forest-900">
                    View request
                    <ChevronRight aria-hidden className="size-4" />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          {error ? (
            <div className="px-5 pb-4 sm:px-6">
              <ErrorState
                error={error}
                title="Could not load more requests"
                onRetry={loadMore}
              />
            </div>
          ) : null}
          <ListFooter
            count={items.length}
            itemLabel="request"
            hasMore={hasMore}
            loadingMore={loadingMore}
            onLoadMore={loadMore}
          />
        </Card>
      )}
    </>
  );
}
