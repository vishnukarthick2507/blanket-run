"use client";

import { ArrowRight, Building2, Clock, ScrollText, Users } from "lucide-react";
import { ButtonLink } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { ErrorState, LoadingState } from "@/components/ui/Feedback";
import { PageHeader } from "@/components/ui/PageHeader";
import { StatCard } from "@/components/ui/StatCard";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { Timeline } from "@/components/ui/Timeline";
import { useAuth } from "@/lib/auth/AuthContext";
import { getDataProvider, isMockDataSource } from "@/lib/data";
import { AUDIT_OUTCOME, ORG_APPROVAL } from "@/lib/domain/status";
import { useResource } from "@/lib/hooks/useResource";
import type {
  AuditEvent,
  Organisation,
  Paginated,
  UserSummary,
} from "@/lib/types";

interface AdminOverview {
  organisations: Paginated<Organisation>;
  users: Paginated<UserSummary>;
  audit: Paginated<AuditEvent>;
}

export default function AdminOverviewPage() {
  const { session } = useAuth();
  const { data, error, loading, reload } =
    useResource<AdminOverview>(async () => {
      const provider = getDataProvider();
      const [organisations, users, audit] = await Promise.all([
        provider.listOrganisations(),
        provider.listUsers(),
        provider.listAuditEvents({ pageSize: 6 }),
      ]);
      return { organisations, users, audit };
    }, [session?.userId]);

  const organisations = data?.organisations.items ?? [];
  const users = data?.users.items ?? [];
  const audit = data?.audit.items ?? [];
  const pending = organisations.filter(
    (org) => org.approvalStatus === "PENDING",
  ).length;
  const approved = organisations.filter(
    (org) => org.approvalStatus === "APPROVED",
  ).length;
  const activeUsers = users.filter((user) => user.status === "ACTIVE").length;

  return (
    <>
      <PageHeader
        eyebrow="Platform administration"
        title="Platform overview"
        description="Review organisation approvals, manage users, and check the audit history."
        actions={
          <ButtonLink href="/admin/organisations">
            Review organisations
            <ArrowRight aria-hidden className="size-4" />
          </ButtonLink>
        }
      />

      {!isMockDataSource() ? (
        <p className="rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-sky-900">
          The admin list endpoints are proposed and await backend approval. In
          API mode, this page shows the backend message for each missing
          endpoint.
        </p>
      ) : null}

      {loading ? (
        <LoadingState label="Loading platform overview…" />
      ) : error ? (
        <ErrorState error={error} onRetry={reload} />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard
              label="Pending approvals"
              value={pending}
              icon={Clock}
              tone="amber"
              hint="Organisations waiting for review"
            />
            <StatCard
              label="Approved organisations"
              value={approved}
              icon={Building2}
              hint="Can operate on the platform"
            />
            <StatCard
              label="Active users"
              value={activeUsers}
              icon={Users}
              hint="Accounts with active status"
            />
            <StatCard
              label="Recent audit events"
              value={audit.length}
              icon={ScrollText}
              tone="neutral"
              hint="Latest recorded actions"
            />
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader
                title="Organisations waiting for review"
                action={
                  <ButtonLink
                    href="/admin/organisations"
                    variant="ghost"
                    size="sm"
                  >
                    All organisations
                  </ButtonLink>
                }
              />
              <CardBody className="space-y-3">
                {organisations.filter((org) => org.approvalStatus === "PENDING")
                  .length === 0 ? (
                  <p className="text-sm text-ink-500">
                    No organisations are waiting for approval.
                  </p>
                ) : (
                  organisations
                    .filter((org) => org.approvalStatus === "PENDING")
                    .map((org) => (
                      <div
                        key={org.orgId}
                        className="flex items-center justify-between gap-3 rounded-xl border border-cream-200 bg-cream-50 px-4 py-3"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-forest-900">
                            {org.name}
                          </p>
                          <p className="text-xs text-ink-500">
                            {org.city} · Submitted {org.createdAt.slice(0, 10)}
                          </p>
                        </div>
                        <StatusBadge
                          label={ORG_APPROVAL[org.approvalStatus].label}
                          tone={ORG_APPROVAL[org.approvalStatus].tone}
                        />
                      </div>
                    ))
                )}
              </CardBody>
            </Card>

            <Card>
              <CardHeader
                title="Latest audit events"
                action={
                  <ButtonLink href="/admin/audit" variant="ghost" size="sm">
                    Audit history
                  </ButtonLink>
                }
              />
              <CardBody>
                <Timeline
                  items={audit.map((event) => ({
                    id: event.eventId,
                    title: event.action.replaceAll("_", " ").toLowerCase(),
                    description: `${event.actorName} · ${event.entityType} ${event.entityId}${event.reason ? ` · ${event.reason}` : ""}`,
                    time: event.createdAt,
                    tone: AUDIT_OUTCOME[event.outcome].tone,
                  }))}
                />
              </CardBody>
            </Card>
          </div>

          <Card>
            <CardHeader title="Next steps for a new organisation" />
            <CardBody className="grid gap-4 sm:grid-cols-3">
              {[
                {
                  step: "1",
                  title: "Review the submission",
                  body: "Check the organisation name, type, city, and contact email.",
                },
                {
                  step: "2",
                  title: "Record a decision",
                  body: "Approve or reject with a reason. The decision is audited.",
                },
                {
                  step: "3",
                  title: "Members can operate",
                  body: "Only approved organisations can receive, verify, request, or deliver stock.",
                },
              ].map((item) => (
                <div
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
                </div>
              ))}
            </CardBody>
          </Card>
        </>
      )}
    </>
  );
}
