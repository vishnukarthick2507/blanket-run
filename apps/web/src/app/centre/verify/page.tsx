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

export default function VerifyDonationsPage() {
  const { session } = useAuth();
  const { items, error, loading, loadingMore, hasMore, loadMore, reload } =
    usePaginatedResource<Donation>(
      (nextToken) =>
        getDataProvider().listDonations({
          scope: "received",
          pageSize: 20,
          ...(nextToken ? { nextToken } : {}),
        }),
      [session?.centreId],
    );

  return (
    <>
      <PageHeader
        eyebrow="Verify donations"
        title="Inspect and verify received items"
        description="Record the accepted quantity, the condition, and any rejected items. Verification is what moves stock into inventory."
      />

      {loading ? (
        <LoadingState label="Loading donations to verify…" />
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
            hrefBase="/centre/verify"
            emptyTitle="No donations are waiting for verification"
            emptyDescription="Record physical receipt first. Received donations then appear here."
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
