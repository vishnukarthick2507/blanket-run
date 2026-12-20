import { describe, expect, it, vi } from "vitest";
import { MembershipService } from "../src/services/memberships.js";
import type { Principal } from "../src/lib/auth.js";

const invitedUser: Principal = {
  userId: "sub-123",
  email: "staff@example.com",
  role: "DONOR",
  groups: [],
  tokenUse: "id",
};

describe("MembershipService invitation acceptance", () => {
  it("lists and accepts an INVITED membership by email", async () => {
    const memberships = {
      async listByUser(id: string) {
        if (id === "staff@example.com") {
          return [
            {
              userId: "staff@example.com",
              orgId: "centre-1",
              role: "CENTRE_STAFF",
              centreId: "centre-1",
              status: "INVITED",
              version: 1,
            },
          ];
        }
        return [];
      },
      async get(userId: string, orgId: string) {
        if (userId === "staff@example.com" && orgId === "centre-1") {
          return {
            userId,
            orgId,
            role: "CENTRE_STAFF",
            centreId: "centre-1",
            status: "INVITED",
            version: 1,
          };
        }
        return null;
      },
      updateStatus: vi.fn(),
    } as any;
    const orgs = {
      async get(orgId: string) {
        return {
          orgId,
          name: "North Centre",
          type: "COLLECTION_CENTRE",
          approvalStatus: "APPROVED",
        };
      },
    } as any;
    const audit = { append: vi.fn() } as any;

    const svc = new MembershipService(memberships, orgs, audit);
    const list = await svc.listMyInvitations(invitedUser);
    expect(list).toHaveLength(1);
    expect(list[0]?.orgName).toBe("North Centre");

    const accepted = await svc.acceptInvitation(invitedUser, "centre-1");
    expect(accepted.status).toBe("ACTIVE");
    expect(accepted.role).toBe("CENTRE_STAFF");
    expect(memberships.updateStatus).toHaveBeenCalledWith(
      "staff@example.com",
      "centre-1",
      "ACTIVE",
      1,
      "Accepted by invited user",
    );
    expect(audit.append).toHaveBeenCalledTimes(1);
  });
});
