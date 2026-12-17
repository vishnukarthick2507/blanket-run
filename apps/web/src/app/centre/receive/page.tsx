"use client";

import { Card } from "@/components/ui/Card";
import { DonationList } from "@/components/donations/DonationList";
import { ListFooter } from "@/components/ui/DetailList";
import { ErrorState, LoadingState } from "@/components/ui/Feedback";
import { PageHeader } from "@/components/ui/PageHeader";
import { useAuth } from "@/lib/auth/AuthContext";
import { getDataProvider } from "@/lib/data";
import { usePaginatedResource } from "@/lib/hooks/useResource";
import type { Donation } from "@/lib/types";

export default function ReceiveDonationsPage() {
  const { session } = useAuth();
  const { items, error, loading, loadingMore, hasMore, loadMore, reload } =
    usePaginatedResource<Donation>(
      (nextToken) =>
        getDataProvider().listDonations({
          scope: "pending",
          pageSize: 20,
          ...(nextToken ? { nextToken } : {}),
        }),
      [session?.centreId],
    );

  return (
    <>
      <PageHeader
        eyebrow="Receive donations"
        title="Record physical receipt"
        description="Open a pending pledge when the donor hands over the items. Receipt does not add stock; verification does."
      />

      {loading ? (
        <LoadingState label="Loading donations to receive…" />
      ) : error && items.length === 0 ? (
        <ErrorState error={error} onRetry={reload} />
      ) : (
        <Card>
          {error ? (
            <div className="px-5 pt-5 sm:px-6">
              <ErrorState
                error={error}
                title="Could not load more donations"
                onRetry={loadMore}
              />
            </div>
          ) : null}
          <DonationList
            donations={items}
            hrefBase="/centre/receive"
            emptyTitle="No donations are waiting for receipt"
            emptyDescription="When a donor submits a pledge for your centre, it will appear here."
            showDonor
          />
          {items.length > 0 ? (
            <ListFooter
              count={items.length}
              itemLabel="donation"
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
