import {
  AdminUpdateUserAttributesCommand,
  CognitoIdentityProviderClient,
  ListUsersCommand,
} from "@aws-sdk/client-cognito-identity-provider";
import {
  MembershipAssignSchema,
  MembershipActivationSchema,
  MembershipUpdateSchema,
  MembershipRevokeSchema,
} from "@blanket-run/shared";
import { MembershipRepository } from "../repositories/memberships.js";
import { OrganisationRepository } from "../repositories/organisations.js";
import { AuditRepository } from "../repositories/audit.js";
import {
  NotFoundError,
  ValidationError,
  ForbiddenError,
  ConflictError,
} from "../lib/errors.js";
import type { Principal } from "../lib/auth.js";
import { hasActivePlatformAdminMembership } from "../lib/authorization.js";

function isPlatformAdmin(p: Principal): boolean {
  return p.role === "PLATFORM_ADMIN" || p.groups.includes("PLATFORM_ADMIN");
}

export class MembershipService {
  constructor(
    private memberships: MembershipRepository,
    private orgs: OrganisationRepository,
    private audit: AuditRepository,
  ) {}

  private async syncCognitoRole(usernameOrEmail: string, role: string) {
    const userPoolId = process.env.COGNITO_USER_POOL_ID?.trim();
    if (!userPoolId || !usernameOrEmail) return;
    try {
      const client = new CognitoIdentityProviderClient({
        region: process.env.AWS_REGION ?? "ap-south-1",
      });
      let targetUsername = usernameOrEmail;
      if (usernameOrEmail.includes("@")) {
        const listed = await client.send(
          new ListUsersCommand({
            UserPoolId: userPoolId,
            Filter: `email = "${usernameOrEmail}"`,
            Limit: 1,
          }),
        );
        const found = listed.Users?.[0]?.Username;
        if (!found) return;
        targetUsername = found;
      }
      await client.send(
        new AdminUpdateUserAttributesCommand({
          UserPoolId: userPoolId,
          Username: targetUsername,
          UserAttributes: [{ Name: "custom:role", Value: role }],
        }),
      );
    } catch {
      // Best-effort sync (user may not have registered in Cognito yet when invited).
    }
  }

  private async requireAdmin(p: Principal) {
    if (!isPlatformAdmin(p))
      throw new ForbiddenError("Platform admin required.");
    // Check authoritative membership state so revocation takes effect even
    // while a stale JWT still carries the privileged role.
    const hasActive = await hasActivePlatformAdminMembership(
      p,
      this.memberships as any,
    );
    if (!hasActive) {
      throw new ForbiddenError(
        "Your administrative access is not active or has been revoked.",
      );
    }
  }

  async list(p: Principal, orgId: string) {
    await this.requireAdmin(p);
    const org = await this.orgs.get(orgId);
    if (!org) throw new NotFoundError("Organisation not found.");
    return this.memberships.listByOrg(orgId);
  }

  async assign(p: Principal, orgId: string, input: unknown) {
    await this.requireAdmin(p);
    const parsed = MembershipAssignSchema.safeParse(input);
    if (!parsed.success)
      throw new ValidationError(
        "Invalid assignment payload.",
        parsed.error.issues,
      );
    const org = await this.orgs.get(orgId);
    if (!org) throw new NotFoundError("Organisation not found.");
    if (org.approvalStatus !== "APPROVED")
      throw new ConflictError("Organisation is not approved.");
    const now = new Date().toISOString();
    const m = {
      userId: parsed.data.email,
      orgId,
      role: parsed.data.role,
      status: "INVITED" as const,
      ...(parsed.data.centreId !== undefined
        ? { centreId: parsed.data.centreId }
        : {}),
      ...(parsed.data.shelterId !== undefined
        ? { shelterId: parsed.data.shelterId }
        : {}),
      reason: parsed.data.reason,
      createdAt: now,
      updatedAt: now,
      version: 1,
    };
    await this.memberships.put(m as any);
    await this.audit.append({
      eventId: crypto.randomUUID(),
      entityType: "MEMBERSHIP",
      entityId: `${orgId}:${parsed.data.email}`,
      actorUserId: p.userId,
      action: "MEMBERSHIP_ASSIGNED",
      outcome: "SUCCESS",
      createdAt: now,
      details: { role: parsed.data.role, reason: parsed.data.reason },
    });
    return {
      orgId,
      email: parsed.data.email,
      role: parsed.data.role,
      status: "INVITED",
    };
  }

  async activate(p: Principal, orgId: string, userId: string, input: unknown) {
    await this.requireAdmin(p);
    const parsed = MembershipActivationSchema.safeParse(input);
    if (!parsed.success)
      throw new ValidationError(
        "Invalid activation payload.",
        parsed.error.issues,
      );
    const m = await this.memberships.get(userId, orgId);
    if (!m) throw new NotFoundError("Membership not found.");
    if (m.status === "ACTIVE")
      throw new ConflictError("Membership is already active.");
    await this.memberships.updateStatus(
      userId,
      orgId,
      "ACTIVE",
      m.version,
      parsed.data.reason,
    );
    await this.syncCognitoRole(userId, m.role);
    await this.audit.append({
      eventId: crypto.randomUUID(),
      entityType: "MEMBERSHIP",
      entityId: `${orgId}:${userId}`,
      actorUserId: p.userId,
      action: "MEMBERSHIP_ACTIVATED",
      outcome: "SUCCESS",
      createdAt: new Date().toISOString(),
      details: { reason: parsed.data.reason },
    });
    return { orgId, userId, status: "ACTIVE" };
  }

  async update(p: Principal, orgId: string, userId: string, input: unknown) {
    await this.requireAdmin(p);
    const parsed = MembershipUpdateSchema.safeParse(input);
    if (!parsed.success)
      throw new ValidationError("Invalid update payload.", parsed.error.issues);
    const m = await this.memberships.get(userId, orgId);
    if (!m) throw new NotFoundError("Membership not found.");
    const now = new Date().toISOString();
    await this.memberships.put({
      ...m,
      role: parsed.data.role,
      ...(parsed.data.centreId !== undefined
        ? { centreId: parsed.data.centreId }
        : {}),
      ...(parsed.data.shelterId !== undefined
        ? { shelterId: parsed.data.shelterId }
        : {}),
      reason: parsed.data.reason,
      updatedAt: now,
      version: m.version + 1,
    } as any);
    await this.audit.append({
      eventId: crypto.randomUUID(),
      entityType: "MEMBERSHIP",
      entityId: `${orgId}:${userId}`,
      actorUserId: p.userId,
      action: "MEMBERSHIP_UPDATED",
      outcome: "SUCCESS",
      createdAt: now,
      details: { reason: parsed.data.reason },
    });
    return { orgId, userId, role: parsed.data.role };
  }

  async revoke(p: Principal, orgId: string, userId: string, input: unknown) {
    await this.requireAdmin(p);
    const parsed = MembershipRevokeSchema.safeParse(input);
    if (!parsed.success)
      throw new ValidationError("Invalid revoke payload.", parsed.error.issues);
    const m = await this.memberships.get(userId, orgId);
    if (!m) throw new NotFoundError("Membership not found.");
    await this.memberships.updateStatus(
      userId,
      orgId,
      "REVOKED",
      m.version,
      parsed.data.reason,
    );
    await this.syncCognitoRole(userId, "DONOR");
    await this.audit.append({
      eventId: crypto.randomUUID(),
      entityType: "MEMBERSHIP",
      entityId: `${orgId}:${userId}`,
      actorUserId: p.userId,
      action: "MEMBERSHIP_REVOKED",
      outcome: "SUCCESS",
      createdAt: new Date().toISOString(),
      details: { reason: parsed.data.reason },
    });
    return { orgId, userId, status: "REVOKED" };
  }

  async listMyInvitations(p: Principal) {
    const ids = [...new Set([p.userId, ...(p.email ? [p.email] : [])])];
    const lists = await Promise.all(
      ids.map((id) => this.memberships.listByUser(id)),
    );
    const invited = lists.flat().filter((m) => m.status === "INVITED");
    const unique = new Map<string, (typeof invited)[number]>();
    for (const m of invited) unique.set(`${m.userId}#${m.orgId}`, m);
    const results = await Promise.all(
      [...unique.values()].map(async (m) => {
        const org = await this.orgs.get(m.orgId);
        return {
          ...m,
          orgName: org?.name ?? m.orgId,
          orgType: org?.type,
        };
      }),
    );
    return results;
  }

  async acceptInvitation(p: Principal, orgId: string) {
    const candidates = [
      ...new Set([p.email, p.userId].filter(Boolean)),
    ] as string[];
    let match = null as Awaited<ReturnType<MembershipRepository["get"]>>;
    let matchedUserId = "";
    for (const id of candidates) {
      const m = await this.memberships.get(id, orgId);
      if (m) {
        match = m;
        matchedUserId = id;
        break;
      }
    }
    if (!match) {
      throw new NotFoundError("Invitation not found for your account.");
    }
    if (match.status !== "INVITED") {
      throw new ConflictError("Invitation is not in INVITED state.");
    }
    const org = await this.orgs.get(orgId);
    if (!org || org.approvalStatus !== "APPROVED") {
      throw new ConflictError("Organisation is not approved.");
    }
    await this.memberships.updateStatus(
      matchedUserId,
      orgId,
      "ACTIVE",
      match.version,
      "Accepted by invited user",
    );
    await this.syncCognitoRole(p.email ?? p.userId, match.role);
    await this.audit.append({
      eventId: crypto.randomUUID(),
      entityType: "MEMBERSHIP",
      entityId: `${orgId}:${matchedUserId}`,
      actorUserId: p.userId,
      action: "MEMBERSHIP_ACCEPTED",
      outcome: "SUCCESS",
      createdAt: new Date().toISOString(),
      details: { role: match.role },
    });
    return {
      orgId,
      userId: matchedUserId,
      role: match.role,
      status: "ACTIVE",
      ...(match.centreId ? { centreId: match.centreId } : {}),
      ...(match.shelterId ? { shelterId: match.shelterId } : {}),
    };
  }
}
