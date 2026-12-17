"use client";

import {
  ArrowRight,
  ClipboardCheck,
  Package,
  PackageCheck,
  PlusCircle,
  Truck,
} from "lucide-react";
import { ButtonLink } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { DonationList } from "@/components/donations/DonationList";
import { ErrorState, LoadingState } from "@/components/ui/Feedback";
import { PageHeader } from "@/components/ui/PageHeader";
import { StatCard } from "@/components/ui/StatCard";
import { useAuth } from "@/lib/auth/AuthContext";
import { getDataProvider } from "@/lib/data";
import { useResource } from "@/lib/hooks/useResource";
import type { Paginated, Donation } from "@/lib/types";

export default function DonorOverviewPage() {
  const { session } = useAuth();
  const { data, error, loading, reload } = useResource<Paginated<Donation>>(
    () => getDataProvider().listDonations({ scope: "mine", pageSize: 100 }),
    [session?.userId],
  );

  const donations = data?.items ?? [];
  const pending = donations.filter(
    (item) => item.status === "PENDING_VERIFICATION",
  ).length;
  const atCentre = donations.filter(
    (item) => item.status === "RECEIVED",
  ).length;
  const verified = donations.filter((item) =>
    [
      "VERIFIED",
      "AVAILABLE",
      "PARTIALLY_ALLOCATED",
      "FULLY_ALLOCATED",
    ].includes(item.status),
  ).length;
  const delivered = donations.filter(
    (item) => item.status === "DELIVERED",
  ).length;
  const firstName = session?.name.split(" ")[0] ?? "there";

  return (
    <>
      <PageHeader
        eyebrow="Donor dashboard"
        title={`Welcome back, ${firstName}`}
        description="Submit a pledge and follow every step, from the collection centre to the shelter."
        actions={
          <ButtonLink href="/donor/donate">
            <PlusCircle aria-hidden className="size-4" />
            Submit donation
          </ButtonLink>
        }
      />

      {loading ? (
        <LoadingState label="Loading your donations…" />
      ) : error ? (
        <ErrorState error={error} onRetry={reload} />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard
              label="Pending verification"
              value={pending}
              icon={Package}
              tone="amber"
              hint="Waiting for the centre to receive the items"
            />
            <StatCard
              label="Received at centre"
              value={atCentre}
              icon={Truck}
              tone="neutral"
              hint="Physical receipt recorded, verification next"
            />
            <StatCard
              label="Verified"
              value={verified}
              icon={ClipboardCheck}
              hint="Accepted into available stock or allocated"
            />
            <StatCard
              label="Delivered"
              value={delivered}
              icon={PackageCheck}
              hint="Shelter confirmed receipt"
            />
          </div>

          <Card>
            <CardHeader
              title="Your recent donations"
              description="Counts on this page come from your own demo pledges."
              action={
                <ButtonLink href="/donor/donations" variant="ghost" size="sm">
                  View all
                  <ArrowRight aria-hidden className="size-4" />
                </ButtonLink>
              }
            />
            <DonationList donations={donations.slice(0, 5)} />
          </Card>

          <Card>
            <CardHeader
              title="What happens after you submit"
              description="A pledge does not increase stock. The centre records two separate facts."
            />
            <CardBody>
              <ol className="grid gap-4 sm:grid-cols-3">
                {[
                  {
                    step: "1",
                    title: "Physical receipt",
                    body: "Centre staff record the quantity that arrived. Your donation status moves to received.",
                  },
                  {
                    step: "2",
                    title: "Verification",
                    body: "Staff inspect the items and record accepted and rejected quantities separately.",
                  },
                  {
                    step: "3",
                    title: "Allocation and delivery",
                    body: "Accepted stock is reserved for approved shelter requests and delivered by volunteers.",
                  },
                ].map((item) => (
                  <li
                    key={item.step}
                    className="rounded-xl border border-cream-200 bg-cream-50 p-4"
                  >
                    <span className="flex size-7 items-center justify-center rounded-full bg-forest-700 text-xs font-bold text-cream-50">
                      {item.step}
                    </span>
                    <p className="mt-3 text-sm font-semibold text-forest-900">
                      {item.title}
                    </p>
                    <p className="mt-1 text-sm leading-6 text-ink-500">
                      {item.body}
                    </p>
                  </li>
                ))}
              </ol>
            </CardBody>
          </Card>
        </>
      )}
    </>
  );
}
