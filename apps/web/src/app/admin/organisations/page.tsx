"use client";

import { Building2 } from "lucide-react";
import { OrganisationReviewForm } from "@/components/admin/OrganisationReviewForm";
import { Alert } from "@/components/ui/Alert";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/Feedback";
import { PageHeader } from "@/components/ui/PageHeader";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { useAuth } from "@/lib/auth/AuthContext";
import { getDataProvider, isMockDataSource } from "@/lib/data";
import { ORG_APPROVAL, ORG_TYPE_LABELS } from "@/lib/domain/status";
import { useResource } from "@/lib/hooks/useResource";
import type { Organisation, Paginated } from "@/lib/types";
import { formatDate } from "@/lib/utils";

export default function OrganisationApprovalsPage() {
  const { session } = useAuth();
  const { data, error, loading, reload } = useResource<Paginated<Organisation>>(
    () => getDataProvider().listOrganisations(),
    [session?.userId],
  );

  const organisations = data?.items ?? [];
  const pending = organisations.filter(
    (org) => org.approvalStatus === "PENDING",
  );
  const reviewed = organisations.filter(
    (org) => org.approvalStatus !== "PENDING",
  );

  return (
    <>
      <PageHeader
        eyebrow="Organisation approvals"
        title="Review organisations"
        description="Collection centres, shelters, and NGOs need platform approval before they can operate. Registration does not grant access automatically."
      />

      {!isMockDataSource() ? (
        <Alert tone="info" title="Awaiting backend approval">
          Listing and reviewing organisations use proposed admin endpoints that
          are not in the /v1 contract yet.
        </Alert>
      ) : null}

      {loading ? (
        <LoadingState label="Loading organisations…" />
      ) : error ? (
        <ErrorState error={error} onRetry={reload} />
      ) : (
        <>
          <section
            className="space-y-4"
            aria-label="Organisations waiting for review"
          >
            <h2 className="text-lg font-semibold text-forest-900">
              Waiting for review ({pending.length})
            </h2>
            {pending.length === 0 ? (
              <EmptyState
                icon={<Building2 aria-hidden className="size-5" />}
                title="No organisations are waiting for approval"
                description="New submissions from the registration page will appear here."
              />
            ) : (
              pending.map((org) => (
                <Card key={org.orgId}>
                  <CardHeader
                    title={org.name}
                    description={`${ORG_TYPE_LABELS[org.type]} · ${org.city} · ${org.contactEmail}`}
                    action={
                      <StatusBadge
                        label={ORG_APPROVAL[org.approvalStatus].label}
                        tone={ORG_APPROVAL[org.approvalStatus].tone}
                      />
                    }
                  />
                  <CardBody className="space-y-4">
                    {org.description ? (
                      <p className="text-sm leading-6 text-ink-700">
                        {org.description}
                      </p>
                    ) : null}
                    <p className="text-xs text-ink-500">
                      Reference {org.orgId} · Submitted{" "}
                      {formatDate(org.createdAt)}
                    </p>
                    <div className="border-t border-cream-200 pt-4">
                      <OrganisationReviewForm
                        organisation={org}
                        onReviewed={reload}
                      />
                    </div>
                  </CardBody>
                </Card>
              ))
            )}
          </section>

          <section className="space-y-4" aria-label="Reviewed organisations">
            <h2 className="text-lg font-semibold text-forest-900">
              Reviewed organisations ({reviewed.length})
            </h2>
            {reviewed.length === 0 ? (
              <p className="text-sm text-ink-500">
                No organisations have been reviewed yet.
              </p>
            ) : (
              <div className="grid gap-4 md:grid-cols-2">
                {reviewed.map((org) => (
                  <Card key={org.orgId} className="p-5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-forest-900">
                          {org.name}
                        </p>
                        <p className="mt-0.5 text-xs text-ink-500">
                          {ORG_TYPE_LABELS[org.type]} · {org.city}
                        </p>
                        <p className="mt-0.5 text-xs text-ink-500">
                          {org.contactEmail}
                        </p>
                      </div>
                      <StatusBadge
                        label={ORG_APPROVAL[org.approvalStatus].label}
                        tone={ORG_APPROVAL[org.approvalStatus].tone}
                      />
                    </div>
                    {org.reviewReason ? (
                      <p className="mt-3 rounded-lg bg-cream-50 px-3 py-2 text-xs leading-5 text-ink-500">
                        Reason: {org.reviewReason}
                      </p>
                    ) : null}
                    <p className="mt-3 text-xs text-ink-500">
                      Updated {formatDate(org.updatedAt)}
                    </p>
                  </Card>
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </>
  );
}
