import { describe, expect, it } from "vitest";
import { ResourceAuthorizer } from "../src/lib/authorization.js";
import { requirePlatformAdminWithMembership } from "../src/lib/authorization.js";
import type {
  MembershipLike,
  MembershipReader,
} from "../src/lib/authorization.js";
import type { Principal } from "../src/lib/auth.js";

// In-memory mock membership reader for unit tests
class MockMembershipReader implements MembershipReader {
  private memberships = new Map<string, MembershipLike[]>();

  async listByUser(userId: string): Promise<MembershipLike[]> {
    return this.memberships.get(userId) ?? [];
  }

  setMemberships(userId: string, memberships: MembershipLike[]): void {
    this.memberships.set(userId, memberships);
  }

  clear(): void {
    this.memberships.clear();
  }
}

function createPrincipal(
  userId: string,
  role: string,
  groups: string[] = [],
): Principal {
  return {
    userId,
    role,
    groups,
    tokenUse: "access",
  };
}

describe("Authorization — Platform Admin", () => {
  it("Active trusted Platform Admin is allowed", async () => {
    const reader = new MockMembershipReader();
    const authorizer = new ResourceAuthorizer(reader);

    reader.setMemberships("user-123", [
      {
        userId: "user-123",
        orgId: "org-1",
        role: "PLATFORM_ADMIN",
        status: "ACTIVE",
      },
    ]);

    const principal: Principal = createPrincipal("user-123", "PLATFORM_ADMIN");
    const result = await authorizer.isActivePlatformAdmin(principal);
    expect(result).toBe(true);
  });

  it("Revoked Platform Admin with still-valid JWT is denied", async () => {
    const reader = new MockMembershipReader();
    const authorizer = new ResourceAuthorizer(reader);

    reader.setMemberships("user-123", [
      {
        userId: "user-123",
        orgId: "org-1",
        role: "PLATFORM_ADMIN",
        status: "REVOKED",
      },
    ]);

    const principal: Principal = createPrincipal("user-123", "PLATFORM_ADMIN");
    const result = await authorizer.isActivePlatformAdmin(principal);
    expect(result).toBe(false);
  });

  it("DONOR is denied platform admin access", async () => {
    const reader = new MockMembershipReader();
    const authorizer = new ResourceAuthorizer(reader);

    const principal: Principal = createPrincipal("user-123", "DONOR");
    await expect(authorizer.requirePlatformAdmin(principal)).rejects.toThrow(
      "Platform administrator access required",
    );
  });

  it("VOLUNTEER is denied platform admin access", async () => {
    const reader = new MockMembershipReader();
    const authorizer = new ResourceAuthorizer(reader);

    const principal: Principal = createPrincipal("user-123", "VOLUNTEER");
    await expect(authorizer.requirePlatformAdmin(principal)).rejects.toThrow(
      "Platform administrator access required",
    );
  });

  it("CENTRE_STAFF is denied platform admin access", async () => {
    const reader = new MockMembershipReader();
    const authorizer = new ResourceAuthorizer(reader);

    const principal: Principal = createPrincipal("user-123", "CENTRE_STAFF");
    await expect(authorizer.requirePlatformAdmin(principal)).rejects.toThrow(
      "Platform administrator access required",
    );
  });

  it("SHELTER_STAFF is denied platform admin access", async () => {
    const reader = new MockMembershipReader();
    const authorizer = new ResourceAuthorizer(reader);

    const principal: Principal = createPrincipal("user-123", "SHELTER_STAFF");
    await expect(authorizer.requirePlatformAdmin(principal)).rejects.toThrow(
      "Platform administrator access required",
    );
  });

  it("NGO_ADMIN is denied platform admin access", async () => {
    const reader = new MockMembershipReader();
    const authorizer = new ResourceAuthorizer(reader);

    const principal: Principal = createPrincipal("user-123", "NGO_ADMIN");
    await expect(authorizer.requirePlatformAdmin(principal)).rejects.toThrow(
      "Platform administrator access required",
    );
  });

  it("Demo PLATFORM_ADMIN is denied against real production API resources", async () => {
    const reader = new MockMembershipReader();
    const authorizer = new ResourceAuthorizer(reader);

    const principal: Principal = createPrincipal(
      "user-demo-platform-admin",
      "PLATFORM_ADMIN",
    );

    await expect(authorizer.requirePlatformAdmin(principal)).rejects.toThrow(
      "Your platform administrator membership is not active or does not exist",
    );
  });

  it("Membership revocation takes effect immediately on subsequent requests", async () => {
    const reader = new MockMembershipReader();
    const authorizer = new ResourceAuthorizer(reader);

    reader.setMemberships("user-456", [
      {
        userId: "user-456",
        orgId: "org-1",
        role: "PLATFORM_ADMIN",
        status: "ACTIVE",
      },
    ]);

    const principal: Principal = createPrincipal("user-456", "PLATFORM_ADMIN");

    // Active admin should be allowed
    expect(await authorizer.isActivePlatformAdmin(principal)).toBe(true);

    // Now revoke membership
    reader.setMemberships("user-456", [
      {
        userId: "user-456",
        orgId: "org-1",
        role: "PLATFORM_ADMIN",
        status: "REVOKED",
      },
    ]);

    // Revoked admin should be denied on next request
    expect(await authorizer.isActivePlatformAdmin(principal)).toBe(false);
  });

  it("requirePlatformAdminWithMembership with ACTIVE membership allows access", async () => {
    const reader = new MockMembershipReader();

    reader.setMemberships("user-789", [
      {
        userId: "user-789",
        orgId: "org-1",
        role: "PLATFORM_ADMIN",
        status: "ACTIVE",
      },
    ]);

    const principal: Principal = createPrincipal("user-789", "PLATFORM_ADMIN");
    await expect(
      requirePlatformAdminWithMembership(principal, reader),
    ).resolves.toBeUndefined();
  });

  it("requirePlatformAdminWithMembership with REVOKED membership denies access", async () => {
    const reader = new MockMembershipReader();

    reader.setMemberships("user-789", [
      {
        userId: "user-789",
        orgId: "org-1",
        role: "PLATFORM_ADMIN",
        status: "REVOKED",
      },
    ]);

    const principal: Principal = createPrincipal("user-789", "PLATFORM_ADMIN");
    await expect(
      requirePlatformAdminWithMembership(principal, reader),
    ).rejects.toThrow(
      "Your platform administrator membership is not active or does not exist",
    );
  });
});

describe("Authorization — Centre Scope", () => {
  it("Platform Admin with ACTIVE membership passes centre scope", async () => {
    const reader = new MockMembershipReader();
    const authorizer = new ResourceAuthorizer(reader);

    reader.setMemberships("user-123", [
      {
        userId: "user-123",
        orgId: "org-1",
        role: "PLATFORM_ADMIN",
        status: "ACTIVE",
        centreId: "centre-1",
      },
    ]);

    const principal: Principal = createPrincipal("user-123", "PLATFORM_ADMIN");
    const result = await authorizer.hasCentreScope(principal, "centre-1");
    expect(result).toBe(true);
  });

  it("CENTRE_STAFF with valid membership passes centre scope", async () => {
    const reader = new MockMembershipReader();
    const authorizer = new ResourceAuthorizer(reader);

    reader.setMemberships("user-123", [
      {
        userId: "user-123",
        orgId: "org-1",
        role: "CENTRE_STAFF",
        status: "ACTIVE",
        centreId: "centre-1",
      },
    ]);

    const principal: Principal = createPrincipal("user-123", "CENTRE_STAFF");
    const result = await authorizer.hasCentreScope(principal, "centre-1");
    expect(result).toBe(true);
  });

  it("CENTRE_STAFF without matching centreId is denied", async () => {
    const reader = new MockMembershipReader();
    const authorizer = new ResourceAuthorizer(reader);

    reader.setMemberships("user-123", [
      {
        userId: "user-123",
        orgId: "org-1",
        role: "CENTRE_STAFF",
        status: "ACTIVE",
        centreId: "centre-1",
      },
    ]);

    const principal: Principal = createPrincipal("user-123", "CENTRE_STAFF");
    const result = await authorizer.hasCentreScope(principal, "centre-2");
    expect(result).toBe(false);
  });

  it("Non-staff and non-admin is denied centre scope", async () => {
    const reader = new MockMembershipReader();
    const authorizer = new ResourceAuthorizer(reader);

    const principal: Principal = createPrincipal("user-123", "DONOR");
    const result = await authorizer.hasCentreScope(principal, "centre-1");
    expect(result).toBe(false);
  });
});

describe("Authorization — Shelter Scope", () => {
  it("Platform Admin with ACTIVE membership passes shelter scope", async () => {
    const reader = new MockMembershipReader();
    const authorizer = new ResourceAuthorizer(reader);

    reader.setMemberships("user-123", [
      {
        userId: "user-123",
        orgId: "org-1",
        role: "PLATFORM_ADMIN",
        status: "ACTIVE",
        shelterId: "shelter-1",
      },
    ]);

    const principal: Principal = createPrincipal("user-123", "PLATFORM_ADMIN");
    const result = await authorizer.hasShelterScope(principal, "org-1");
    expect(result).toBe(true);
  });

  it("SHELTER_STAFF with valid membership passes shelter scope", async () => {
    const reader = new MockMembershipReader();
    const authorizer = new ResourceAuthorizer(reader);

    reader.setMemberships("user-123", [
      {
        userId: "user-123",
        orgId: "org-1",
        role: "SHELTER_STAFF",
        status: "ACTIVE",
        shelterId: "shelter-org-1",
      },
    ]);

    const principal: Principal = createPrincipal("user-123", "SHELTER_STAFF");
    const result = await authorizer.hasShelterScope(principal, "org-1");
    expect(result).toBe(true);
  });

  it("SHELTER_STAFF assigned to different org is denied", async () => {
    const reader = new MockMembershipReader();
    const authorizer = new ResourceAuthorizer(reader);

    reader.setMemberships("user-123", [
      {
        userId: "user-123",
        orgId: "org-1",
        role: "SHELTER_STAFF",
        status: "ACTIVE",
        shelterId: "shelter-org-1",
      },
    ]);

    const principal: Principal = createPrincipal("user-123", "SHELTER_STAFF");
    const result = await authorizer.hasShelterScope(principal, "org-2");
    expect(result).toBe(false);
  });

  it("Non-staff and non-admin is denied shelter scope", async () => {
    const reader = new MockMembershipReader();
    const authorizer = new ResourceAuthorizer(reader);

    const principal: Principal = createPrincipal("user-123", "DONOR");
    const result = await authorizer.hasShelterScope(principal, "org-1");
    expect(result).toBe(false);
  });
});

describe("Authorization — Session and Role Checks", () => {
  it("requireVolunteer allows VOLUNTEER role", async () => {
    const reader = new MockMembershipReader();
    const authorizer = new ResourceAuthorizer(reader);

    const principal: Principal = createPrincipal("user-123", "VOLUNTEER");
    await expect(
      authorizer.requireVolunteer(principal),
    ).resolves.toBeUndefined();
  });

  it("requireVolunteer denies DONOR role", async () => {
    const reader = new MockMembershipReader();
    const authorizer = new ResourceAuthorizer(reader);

    const principal: Principal = createPrincipal("user-123", "DONOR");
    await expect(authorizer.requireVolunteer(principal)).rejects.toThrow(
      "Volunteer access required",
    );
  });

  it("requireDonorOwner with matching userId allows access", async () => {
    const reader = new MockMembershipReader();
    const authorizer = new ResourceAuthorizer(reader);

    const principal: Principal = createPrincipal("user-123", "DONOR");
    await expect(
      authorizer.requireDonorOwner(principal, "user-123"),
    ).resolves.toBeUndefined();
  });

  it("requireDonorOwner with mismatched userId denies access", async () => {
    const reader = new MockMembershipReader();
    const authorizer = new ResourceAuthorizer(reader);

    const principal: Principal = createPrincipal("user-123", "DONOR");
    await expect(
      authorizer.requireDonorOwner(principal, "other-user"),
    ).rejects.toThrow("You can only access your own donations");
  });
});
