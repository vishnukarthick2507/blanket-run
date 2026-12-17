"use client";

import { ButtonLink } from "@/components/ui/Button";
import { Card, CardHeader } from "@/components/ui/Card";
import { DonationList } from "@/components/donations/DonationList";
import { ErrorState, LoadingState } from "@/components/ui/Feedback";
import { PageHeader } from "@/components/ui/PageHeader";
import { useAuth } from "@/lib/auth/AuthContext";
import { getDataProvider } from "@/lib/data";
import { useResource } from "@/lib/hooks/useResource";
import type { Donation, Paginated } from "@/lib/types";

export default function PendingDonationsPage() {
  const { session } = useAuth();
  const { data, error, loading, reload } = useResource<{
    pending: Paginated<Donation>;
    received: Paginated<Donation>;
  }>(async () => {
    const provider = getDataProvider();
    const [pending, received] = await Promise.all([
      provider.listDonations({ scope: "pending", pageSize: 100 }),
      provider.listDonations({ scope: "received", pageSize: 100 }),
    ]);
    return { pending, received };
  }, [session?.centreId]);

  return (
    <>
      <PageHeader
        eyebrow="Pending donations"
        title="Donations in the centre queue"
        description="Pledges wait here until you record physical receipt. Received donations then wait for verification."
      />

      {loading ? (
        <LoadingState label="Loading pending donations…" />
      ) : error || !data ? (
        <ErrorState error={error} onRetry={reload} />
      ) : (
        <>
          <Card>
            <CardHeader
              title="Awaiting physical receipt"
              description="Record the items when the donor arrives at the centre."
              action={
                <ButtonLink
                  href="/centre/receive"
                  variant="secondary"
                  size="sm"
                >
                  Open receive queue
                </ButtonLink>
              }
            />
            <DonationList
              donations={data.pending.items}
              hrefBase="/centre/receive"
              emptyTitle="Nothing is waiting for receipt"
              emptyDescription="New donor pledges assigned to your centre will appear here."
              showDonor
            />
          </Card>

          <Card>
            <CardHeader
              title="Awaiting verification"
              description="Physical receipt is recorded. Inspect the items and verify the accepted quantity."
              action={
                <ButtonLink href="/centre/verify" variant="secondary" size="sm">
                  Open verification queue
                </ButtonLink>
              }
            />
            <DonationList
              donations={data.received.items}
              hrefBase="/centre/verify"
              emptyTitle="Nothing is waiting for verification"
              emptyDescription="Donations appear here after you record physical receipt."
              showDonor
            />
          </Card>
        </>
      )}
    </>
  );
}
