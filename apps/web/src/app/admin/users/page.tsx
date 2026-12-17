"use client";

import { Alert } from "@/components/ui/Alert";
import { Card, CardHeader } from "@/components/ui/Card";
import { ErrorState, LoadingState } from "@/components/ui/Feedback";
import { PageHeader } from "@/components/ui/PageHeader";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { Table, Td, Th } from "@/components/ui/Table";
import { useAuth } from "@/lib/auth/AuthContext";
import { getDataProvider, isMockDataSource } from "@/lib/data";
import {
  ORG_APPROVAL,
  ORG_TYPE_LABELS,
  ROLE_LABELS,
} from "@/lib/domain/status";
import { useResource } from "@/lib/hooks/useResource";
import type { Organisation, Paginated, Role, UserSummary } from "@/lib/types";
import { formatDate } from "@/lib/utils";

const MEMBER_STATUS_TONES: Record<
  UserSummary["status"],
  "green" | "amber" | "red"
> = {
  ACTIVE: "green",
  INVITED: "amber",
  SUSPENDED: "red",
};

export default function UsersAndOrganisationsPage() {
  const { session } = useAuth();
  const { data, error, loading, reload } = useResource<{
    users: Paginated<UserSummary>;
    organisations: Paginated<Organisation>;
  }>(async () => {
    const provider = getDataProvider();
    const [users, organisations] = await Promise.all([
      provider.listUsers(),
      provider.listOrganisations(),
    ]);
    return { users, organisations };
  }, [session?.userId]);

  const users = data?.users.items ?? [];
  const organisations = data?.organisations.items ?? [];

  return (
    <>
      <PageHeader
        eyebrow="User and organisation management"
        title="People and organisations"
        description="Review who can operate on Blanket Run. Roles and organisation approval are controlled by platform staff and enforced by the backend."
      />

      {!isMockDataSource() ? (
        <Alert tone="info" title="Awaiting backend approval">
          User and organisation directory endpoints are proposed and await
          backend approval.
        </Alert>
      ) : null}

      {loading ? (
        <LoadingState label="Loading users and organisations…" />
      ) : error ? (
        <ErrorState error={error} onRetry={reload} />
      ) : (
        <>
          <Card>
            <CardHeader
              title={`Users (${users.length})`}
              description="All demo accounts and their memberships."
            />
            <Table
              caption="Users"
              head={
                <>
                  <Th>Name</Th>
                  <Th>Email</Th>
                  <Th>Role</Th>
                  <Th>Organisation</Th>
                  <Th>Status</Th>
                  <Th>Joined</Th>
                </>
              }
            >
              {users.map((user) => (
                <tr key={user.userId}>
                  <Td className="font-semibold text-forest-900">{user.name}</Td>
                  <Td>{user.email}</Td>
                  <Td>{ROLE_LABELS[user.role as Role]}</Td>
                  <Td>{user.organisationName ?? "—"}</Td>
                  <Td>
                    <StatusBadge
                      label={
                        user.status.charAt(0) +
                        user.status.slice(1).toLowerCase()
                      }
                      tone={MEMBER_STATUS_TONES[user.status]}
                    />
                  </Td>
                  <Td className="whitespace-nowrap text-xs">
                    {formatDate(user.createdAt)}
                  </Td>
                </tr>
              ))}
            </Table>
          </Card>

          <Card>
            <CardHeader
              title={`Organisations (${organisations.length})`}
              description="Approval status for every organisation record."
            />
            <Table
              caption="Organisations"
              head={
                <>
                  <Th>Name</Th>
                  <Th>Type</Th>
                  <Th>City</Th>
                  <Th>Contact</Th>
                  <Th>Approval</Th>
                  <Th>Updated</Th>
                </>
              }
            >
              {organisations.map((org) => (
                <tr key={org.orgId}>
                  <Td className="font-semibold text-forest-900">{org.name}</Td>
                  <Td>{ORG_TYPE_LABELS[org.type]}</Td>
                  <Td>{org.city}</Td>
                  <Td>{org.contactEmail}</Td>
                  <Td>
                    <StatusBadge
                      label={ORG_APPROVAL[org.approvalStatus].label}
                      tone={ORG_APPROVAL[org.approvalStatus].tone}
                    />
                  </Td>
                  <Td className="whitespace-nowrap text-xs">
                    {formatDate(org.updatedAt)}
                  </Td>
                </tr>
              ))}
            </Table>
          </Card>
        </>
      )}
    </>
  );
}
