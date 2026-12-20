"use client";

import { useState, type FormEvent } from "react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { ErrorState, LoadingState } from "@/components/ui/Feedback";
import { SelectField, TextField } from "@/components/ui/Field";
import { PageHeader } from "@/components/ui/PageHeader";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { Table, Td, Th } from "@/components/ui/Table";
import { createIdempotencyKey, getErrorMessage } from "@/lib/api/client";
import { useAuth } from "@/lib/auth/AuthContext";
import { getDataProvider } from "@/lib/data";
import {
  ORG_APPROVAL,
  ORG_TYPE_LABELS,
  ROLE_LABELS,
} from "@/lib/domain/status";
import { useMutation, useResource } from "@/lib/hooks/useResource";
import type {
  MembershipRecord,
  Organisation,
  Paginated,
  Role,
  UserSummary,
} from "@/lib/types";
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
  const approvedOrgs = organisations.filter(
    (o) => o.approvalStatus === "APPROVED",
  );

  const [selectedOrgId, setSelectedOrgId] = useState("");
  const effectiveOrgId = selectedOrgId || approvedOrgs[0]?.orgId || "";
  const effectiveOrg = approvedOrgs.find((o) => o.orgId === effectiveOrgId);

  const { data: memberships, reload: reloadMemberships } = useResource<
    MembershipRecord[]
  >(async () => {
    if (!effectiveOrgId) return [];
    return getDataProvider().listMemberships(effectiveOrgId);
  }, [effectiveOrgId]);

  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<
    "CENTRE_STAFF" | "SHELTER_STAFF" | "NGO_ADMIN"
  >("CENTRE_STAFF");
  const [inviteReason, setInviteReason] = useState(
    "Assigned by platform administrator",
  );
  const [memberNotice, setMemberNotice] = useState<string | null>(null);
  const memberMutation = useMutation();

  const onInviteStaff = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!effectiveOrgId) return;
    setMemberNotice(null);
    const payload = {
      email: inviteEmail.trim(),
      role: inviteRole,
      ...(inviteRole === "CENTRE_STAFF" ? { centreId: effectiveOrgId } : {}),
      ...(inviteRole === "SHELTER_STAFF" ? { shelterId: effectiveOrgId } : {}),
      reason: inviteReason.trim(),
    };
    const res = await memberMutation.run(() =>
      getDataProvider().assignMembership(
        effectiveOrgId,
        payload,
        createIdempotencyKey(),
      ),
    );
    if (res) {
      setMemberNotice(`Invited ${inviteEmail.trim()} as ${inviteRole}.`);
      setInviteEmail("");
      reloadMemberships();
    }
  };

  const onActivate = async (userId: string) => {
    if (!effectiveOrgId) return;
    setMemberNotice(null);
    const res = await memberMutation.run(() =>
      getDataProvider().activateMembership(
        effectiveOrgId,
        userId,
        { reason: "Activated by platform administrator" },
        createIdempotencyKey(),
      ),
    );
    if (res) {
      setMemberNotice(`Activated membership for ${userId}.`);
      reloadMemberships();
    }
  };

  const onRevoke = async (userId: string) => {
    if (!effectiveOrgId) return;
    setMemberNotice(null);
    const res = await memberMutation.run(() =>
      getDataProvider().revokeMembership(
        effectiveOrgId,
        userId,
        { reason: "Revoked by platform administrator" },
        createIdempotencyKey(),
      ),
    );
    if (res) {
      setMemberNotice(`Revoked membership for ${userId}.`);
      reloadMemberships();
    }
  };

  return (
    <>
      <PageHeader
        eyebrow="User and organisation management"
        title="People and organisations"
        description="Review who can operate on Blanket Run. Roles and organisation approval are controlled by platform staff and enforced by the backend."
      />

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

          <Card>
            <CardHeader
              title="Staff invitations & memberships"
              description="Invite staff to approved organisations, activate pending memberships, or revoke access."
            />
            <CardBody className="space-y-5">
              {memberNotice ? (
                <Alert tone="success">{memberNotice}</Alert>
              ) : null}
              {memberMutation.error ? (
                <Alert tone="error" title="Membership update failed">
                  {getErrorMessage(memberMutation.error)}
                </Alert>
              ) : null}
              {approvedOrgs.length === 0 ? (
                <Alert tone="info">
                  Approve at least one organisation before assigning staff
                  memberships.
                </Alert>
              ) : (
                <>
                  <SelectField
                    label="Approved organisation"
                    name="selectedOrgId"
                    value={effectiveOrgId}
                    onChange={(e) => {
                      const nextOrg = approvedOrgs.find(
                        (o) => o.orgId === e.target.value,
                      );
                      setSelectedOrgId(e.target.value);
                      if (nextOrg?.type === "COLLECTION_CENTRE")
                        setInviteRole("CENTRE_STAFF");
                      else if (nextOrg?.type === "SHELTER")
                        setInviteRole("SHELTER_STAFF");
                      else if (nextOrg?.type === "NGO")
                        setInviteRole("NGO_ADMIN");
                    }}
                  >
                    {approvedOrgs.map((o) => (
                      <option key={o.orgId} value={o.orgId}>
                        {o.name} ({ORG_TYPE_LABELS[o.type]})
                      </option>
                    ))}
                  </SelectField>

                  <form
                    onSubmit={onInviteStaff}
                    className="grid gap-4 rounded-xl border border-cream-200 bg-cream-50 p-4 sm:grid-cols-3"
                  >
                    <TextField
                      label="Staff email"
                      name="inviteEmail"
                      type="email"
                      required
                      value={inviteEmail}
                      onChange={(e) => setInviteEmail(e.target.value)}
                    />
                    <SelectField
                      label="Role"
                      name="inviteRole"
                      value={inviteRole}
                      onChange={(e) =>
                        setInviteRole(
                          e.target.value as
                            "CENTRE_STAFF" | "SHELTER_STAFF" | "NGO_ADMIN",
                        )
                      }
                    >
                      <option value="CENTRE_STAFF">Centre staff</option>
                      <option value="SHELTER_STAFF">Shelter staff</option>
                      <option value="NGO_ADMIN">NGO admin</option>
                    </SelectField>
                    <TextField
                      label="Audit reason"
                      name="inviteReason"
                      required
                      value={inviteReason}
                      onChange={(e) => setInviteReason(e.target.value)}
                    />
                    <div className="sm:col-span-3">
                      <Button type="submit" disabled={memberMutation.pending}>
                        {memberMutation.pending
                          ? "Inviting…"
                          : `Invite to ${effectiveOrg?.name ?? "organisation"}`}
                      </Button>
                    </div>
                  </form>

                  {(memberships ?? []).length > 0 ? (
                    <Table
                      caption="Organisation memberships"
                      head={
                        <>
                          <Th>User / Email</Th>
                          <Th>Role</Th>
                          <Th>Status</Th>
                          <Th>Actions</Th>
                        </>
                      }
                    >
                      {(memberships ?? []).map((m) => (
                        <tr key={`${m.userId}#${m.orgId}`}>
                          <Td className="font-semibold text-forest-900">
                            {m.userId}
                          </Td>
                          <Td>{ROLE_LABELS[m.role as Role] ?? m.role}</Td>
                          <Td>{m.status}</Td>
                          <Td>
                            <div className="flex flex-wrap gap-2">
                              {m.status !== "ACTIVE" ? (
                                <Button
                                  size="sm"
                                  disabled={memberMutation.pending}
                                  onClick={() => void onActivate(m.userId)}
                                >
                                  Activate
                                </Button>
                              ) : null}
                              {m.status !== "REVOKED" ? (
                                <Button
                                  size="sm"
                                  variant="secondary"
                                  disabled={memberMutation.pending}
                                  onClick={() => void onRevoke(m.userId)}
                                >
                                  Revoke
                                </Button>
                              ) : null}
                            </div>
                          </Td>
                        </tr>
                      ))}
                    </Table>
                  ) : (
                    <p className="text-xs text-ink-500">
                      No memberships assigned to this organisation yet.
                    </p>
                  )}
                </>
              )}
            </CardBody>
          </Card>
        </>
      )}
    </>
  );
}
