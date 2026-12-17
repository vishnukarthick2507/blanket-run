import Link from "next/link";
import { ChevronRight, Package } from "lucide-react";
import { DonationStatusBadge } from "@/components/donations/DonationStatusBadge";
import { EmptyState } from "@/components/ui/Feedback";
import { ITEM_TYPE_LABELS } from "@/lib/domain/status";
import { formatDate, pluralise } from "@/lib/utils";
import type { Donation } from "@/lib/types";

export function DonationList({
  donations,
  hrefBase = "/donor/donations",
  emptyTitle = "No donations yet",
  emptyDescription = "When you submit a pledge, it will appear here with its current status.",
  showDonor = false,
}: {
  donations: Donation[];
  hrefBase?: string;
  emptyTitle?: string;
  emptyDescription?: string;
  showDonor?: boolean;
}) {
  if (donations.length === 0) {
    return (
      <EmptyState
        icon={<Package aria-hidden className="size-5" />}
        title={emptyTitle}
        description={emptyDescription}
        {...(hrefBase.startsWith("/donor")
          ? { actionLabel: "Submit a donation", actionHref: "/donor/donate" }
          : {})}
      />
    );
  }

  return (
    <ul className="divide-y divide-cream-100">
      {donations.map((donation) => (
        <li key={donation.donationId}>
          <Link
            href={`${hrefBase}/${donation.donationId}`}
            className="group flex flex-col gap-3 px-5 py-4 transition-colors hover:bg-cream-50 sm:flex-row sm:items-center sm:justify-between sm:px-6"
          >
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <p className="font-semibold text-forest-900">
                  {donation.quantity}{" "}
                  {pluralise(
                    donation.quantity,
                    ITEM_TYPE_LABELS[donation.itemType].toLowerCase(),
                  )}
                </p>
                <DonationStatusBadge status={donation.status} />
              </div>
              <p className="mt-1 text-xs text-ink-500">
                {showDonor && donation.donorName
                  ? `${donation.donorName} · `
                  : ""}
                {donation.centreName ?? "Centre to be assigned"} · Submitted{" "}
                {formatDate(donation.createdAt)}
              </p>
              {donation.verifiedQuantity !== undefined ||
              donation.rejectedQuantity !== undefined ? (
                <p className="mt-1 text-xs text-ink-500">
                  Accepted {donation.verifiedQuantity ?? 0}
                  {donation.rejectedQuantity
                    ? ` · Rejected ${donation.rejectedQuantity}`
                    : ""}
                </p>
              ) : null}
            </div>
            <span className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-forest-700 group-hover:text-forest-900">
              View details
              <ChevronRight aria-hidden className="size-4" />
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
