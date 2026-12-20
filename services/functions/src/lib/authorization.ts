// Trusted authorization helpers. Roles come from the verified JWT, and scope
// (centre, shelter, organisation) comes from active membership records in the
// database. Client-supplied roles and organisation identifiers are never used.

import type { Principal } from "./auth.js";
import { ForbiddenError, UnauthorizedError } from "./errors.js";

export interface MembershipLike {
  userId: string;
  orgId: string;
  role: string;
  status: string;
  centreId?: string;
  shelterId?: string;
  version?: number;
}

export interface MembershipReader {
  listByUser(userId: string): Promise<MembershipLike[]>;
}

// isPlatformAdmin checks whether the verified JWT contains a platform-admin role.
// Client-supplied registration attributes or ClientMetadata are never trusted.
export function isPlatformAdmin(principal: Principal): boolean {
  return (
    principal.role === "PLATFORM_ADMIN" ||
    principal.groups.includes("PLATFORM_ADMIN")
  );
}

// requirePlatformAdmin verifies that the principal has platform-admin authority.
// This checks the JWT role (trusted because Cognito triggers prevent user-controlled
// assignment). This is the original JWT-only check for backwards compatibility.
export function requirePlatformAdmin(principal: Principal): void {
  if (!isPlatformAdmin(principal)) {
    throw new ForbiddenError("Platform administrator access required.");
  }
}

// hasActivePlatformAdminMembership checks whether the principal has an active
// trusted platform-admin membership record in the database.
// This is the revocation-aware check - even if the JWT contains the role,
// if the membership is revoked, this returns false.
export async function hasActivePlatformAdminMembership(
  principal: Principal,
  membershipReader: MembershipReader,
): Promise<boolean> {
  if (!isPlatformAdmin(principal)) return false;
  if (!principal.userId) return false;
  const ids = [
    ...new Set([
      principal.userId,
      ...(principal.email ? [principal.email] : []),
    ]),
  ];
  const results = await Promise.all(
    ids.map((id) => membershipReader.listByUser(id)),
  );
  return results
    .flat()
    .some((m) => m.role === "PLATFORM_ADMIN" && m.status === "ACTIVE");
}

// requirePlatformAdminWithMembership is an async version that also verifies
// active membership status for revocation support.
// Global administrators without an org unit are still authorized if the JWT role
// is preserved by a trusted administrator (not user-controlled registration).
// Revoked memberships are denied even if the JWT still contains the role.
export async function requirePlatformAdminWithMembership(
  principal: Principal,
  membershipReader: MembershipReader,
): Promise<void> {
  if (!isPlatformAdmin(principal)) {
    throw new ForbiddenError("Platform administrator access required.");
  }
  if (!principal.userId) {
    throw new ForbiddenError("Your user identifier is missing.");
  }
  const hasAdminMembership = await hasActivePlatformAdminMembership(
    principal,
    membershipReader,
  );
  // If no ACTIVE platform-admin membership exists, deny access.
  // This supports revocation: if the user's membership is deactivated, they lose
  // access even though the JWT still contains the role.
  // If no memberships exist at all, also deny (fail closed).
  if (!hasAdminMembership) {
    throw new ForbiddenError(
      "Your platform administrator membership is not active or does not exist.",
    );
  }
}

// requireRole checks that the principal has the required role.
export function requireRole(principal: Principal, role: string): void {
  if (principal.role !== role) {
    throw new ForbiddenError("Your role does not allow this action.");
  }
}

// ResourceAuthorizer class with trusted authorization helpers.
export class ResourceAuthorizer {
  constructor(private readonly memberships: MembershipReader) {}

  private async activeMemberships(
    principal: Principal,
  ): Promise<MembershipLike[]> {
    if (!principal.userId) {
      throw new UnauthorizedError();
    }
    // Memberships are assigned by email and keyed by USER#<email>, while JWT
    // subjects use the Cognito sub. Check both verified identifiers.
    const identifiers = new Set<string>([principal.userId]);
    if (principal.email) identifiers.add(principal.email);
    const results = await Promise.all(
      [...identifiers].map((id) => this.memberships.listByUser(id)),
    );
    const seen = new Set<string>();
    const active: MembershipLike[] = [];
    for (const item of results.flat()) {
      if (item.status !== "ACTIVE") continue;
      if (item.userId !== principal.userId && item.userId !== principal.email) {
        continue;
      }
      const key = `${item.userId}#${item.orgId}#${item.role}`;
      if (seen.has(key)) continue;
      seen.add(key);
      active.push(item);
    }
    return active;
  }

  async hasRole(principal: Principal, role: string): Promise<boolean> {
    return principal.role === role;
  }

  async hasCentreScope(
    principal: Principal,
    centreId: string,
  ): Promise<boolean> {
    // Platform Admin must also pass the active membership check.
    if (isPlatformAdmin(principal)) {
      const active = await this.activeMemberships(principal);
      return active.some(
        (m) => m.role === "PLATFORM_ADMIN" && m.status === "ACTIVE",
      );
    }
    if (principal.role !== "CENTRE_STAFF" || !centreId) return false;
    const active = await this.activeMemberships(principal);
    return active.some(
      (m) =>
        m.role === "CENTRE_STAFF" && !!m.centreId && m.centreId === centreId,
    );
  }

  async hasShelterScope(principal: Principal, orgId: string): Promise<boolean> {
    // Platform Admin must also pass the active membership check.
    if (isPlatformAdmin(principal)) {
      const active = await this.activeMemberships(principal);
      return active.some(
        (m) =>
          m.role === "PLATFORM_ADMIN" &&
          m.status === "ACTIVE" &&
          (m.orgId === orgId || m.shelterId === orgId),
      );
    }
    if (principal.role !== "SHELTER_STAFF" || !orgId) return false;
    const active = await this.activeMemberships(principal);
    return active.some(
      (m) =>
        m.role === "SHELTER_STAFF" &&
        (m.orgId === orgId || m.shelterId === orgId),
    );
  }

  async requireCentreStaff(
    principal: Principal,
    centreId?: string,
  ): Promise<void> {
    // Platform Admin bypass only if they also have active membership.
    if (isPlatformAdmin(principal)) {
      const active = await this.activeMemberships(principal);
      const hasAdminMembership = active.some(
        (m) => m.role === "PLATFORM_ADMIN" && m.status === "ACTIVE",
      );
      if (!hasAdminMembership) {
        throw new ForbiddenError(
          "Your platform administrator membership is not active.",
        );
      }
      return; // Admin bypasses centre staff check
    }
    if (principal.role !== "CENTRE_STAFF") {
      throw new ForbiddenError("Centre staff access required.");
    }
    const active = (await this.activeMemberships(principal)).filter(
      (m) => m.role === "CENTRE_STAFF" && !!m.centreId,
    );
    if (active.length === 0) {
      throw new ForbiddenError("Active centre staff membership required.");
    }
    if (
      centreId !== undefined &&
      !active.some((m) => m.centreId === centreId)
    ) {
      throw new ForbiddenError(
        "Your account is not assigned to this collection centre.",
      );
    }
  }

  async requireShelterStaff(
    principal: Principal,
    orgId?: string,
  ): Promise<string[]> {
    // Platform Admin must also pass the active membership check.
    if (isPlatformAdmin(principal)) {
      const active = await this.activeMemberships(principal);
      const hasAdminMembership = active.some(
        (m) => m.role === "PLATFORM_ADMIN" && m.status === "ACTIVE",
      );
      if (!hasAdminMembership) {
        throw new ForbiddenError(
          "Your platform administrator membership is not active.",
        );
      }
      return orgId ? [orgId] : [];
    }
    if (principal.role !== "SHELTER_STAFF") {
      throw new ForbiddenError("Shelter staff access required.");
    }
    const active = (await this.activeMemberships(principal)).filter(
      (m) => m.role === "SHELTER_STAFF",
    );
    if (active.length === 0) {
      throw new ForbiddenError("Active shelter staff membership required.");
    }
    const orgIds = active.map((m) => m.orgId);
    if (orgId !== undefined && !orgIds.includes(orgId)) {
      throw new ForbiddenError(
        "Your account is not assigned to this shelter organisation.",
      );
    }
    return orgIds;
  }

  async requireNgoAdmin(
    principal: Principal,
    orgId?: string,
  ): Promise<string[]> {
    if (isPlatformAdmin(principal)) {
      const active = await this.activeMemberships(principal);
      const hasAdminMembership = active.some(
        (m) => m.role === "PLATFORM_ADMIN" && m.status === "ACTIVE",
      );
      if (!hasAdminMembership) {
        throw new ForbiddenError(
          "Your platform administrator membership is not active.",
        );
      }
      return orgId ? [orgId] : [];
    }
    if (principal.role !== "NGO_ADMIN") {
      throw new ForbiddenError("NGO administrator access required.");
    }
    const active = (await this.activeMemberships(principal)).filter(
      (m) => m.role === "NGO_ADMIN",
    );
    if (active.length === 0) {
      throw new ForbiddenError("Active NGO administrator membership required.");
    }
    const orgIds = active.map((m) => m.orgId);
    if (orgId !== undefined && !orgIds.includes(orgId)) {
      throw new ForbiddenError(
        "Your account is not assigned to this NGO organisation.",
      );
    }
    return orgIds;
  }

  async requireVolunteer(principal: Principal): Promise<void> {
    if (principal.role !== "VOLUNTEER") {
      throw new ForbiddenError("Volunteer access required.");
    }
  }

  async requireVolunteerOrAdmin(principal: Principal): Promise<void> {
    // Platform Admin must also have active membership.
    if (isPlatformAdmin(principal)) {
      const active = await this.activeMemberships(principal);
      const hasAdminMembership = active.some(
        (m) => m.role === "PLATFORM_ADMIN" && m.status === "ACTIVE",
      );
      if (!hasAdminMembership) {
        throw new ForbiddenError(
          "Your platform administrator membership is not active.",
        );
      }
      return;
    }
    if (principal.role !== "VOLUNTEER") {
      throw new ForbiddenError("Volunteer access required.");
    }
  }

  async requireDonorOwner(
    principal: Principal,
    donorUserId: string,
  ): Promise<void> {
    // Platform Admin must also have active membership.
    if (isPlatformAdmin(principal)) {
      const active = await this.activeMemberships(principal);
      const hasAdminMembership = active.some(
        (m) => m.role === "PLATFORM_ADMIN" && m.status === "ACTIVE",
      );
      if (!hasAdminMembership) {
        throw new ForbiddenError(
          "Your platform administrator membership is not active.",
        );
      }
      return;
    }
    if (principal.role !== "DONOR" || principal.userId !== donorUserId) {
      throw new ForbiddenError("You can only access your own donations.");
    }
  }

  async requirePlatformAdmin(principal: Principal): Promise<void> {
    if (!isPlatformAdmin(principal)) {
      throw new ForbiddenError("Platform administrator access required.");
    }
    const active = await this.activeMemberships(principal);
    const hasAdminMembership = active.some(
      (m) => m.role === "PLATFORM_ADMIN" && m.status === "ACTIVE",
    );
    if (!hasAdminMembership) {
      throw new ForbiddenError(
        "Your platform administrator membership is not active or does not exist.",
      );
    }
  }

  async isActivePlatformAdmin(principal: Principal): Promise<boolean> {
    if (!isPlatformAdmin(principal)) return false;
    const active = await this.activeMemberships(principal);
    return active.some(
      (m) => m.role === "PLATFORM_ADMIN" && m.status === "ACTIVE",
    );
  }
}
