"use client";

import { PlusCircle } from "lucide-react";
import { ButtonLink } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { DonationList } from "@/components/donations/DonationList";
import { ListFooter } from "@/components/ui/DetailList";
import { ErrorState, LoadingState } from "@/components/ui/Feedback";
import { PageHeader } from "@/components/ui/PageHeader";
import { useAuth } from "@/lib/auth/AuthContext";
import { getDataProvider } from "@/lib/data";
import { usePaginatedResource } from "@/lib/hooks/useResource";
import type { Donation, Paginated } from "@/lib/types";

export default function MyDonationsPage() {
  const { session } = useAuth();
  const { items, error, loading, loadingMore, hasMore, loadMore, reload } =
    usePaginatedResource<Donation>(
      (nextToken) =>
        getDataProvider().listDonations({
          scope: "mine",
          pageSize: 20,
          ...(nextToken ? { nextToken } : {}),
        }) as Promise<Paginated<Donation>>,
      [session?.userId],
    );

  return (
    <>
      <PageHeader
        eyebrow="My donations"
        title="Every pledge you have made"
        description="Open a donation to see its history, or follow its status from pledge to confirmed delivery."
        actions={
          <ButtonLink href="/donor/donate">
            <PlusCircle aria-hidden className="size-4" />
            Submit donation
          </ButtonLink>
        }
      />

      {loading ? (
        <LoadingState label="Loading your donations…" />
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
          <DonationList donations={items} />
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
