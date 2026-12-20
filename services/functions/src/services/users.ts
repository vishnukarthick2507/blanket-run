import { UserRepository } from "../repositories/users.js";
import {
  MembershipRepository,
  type Membership,
} from "../repositories/memberships.js";
import type { OrganisationRepository } from "../repositories/organisations.js";
import { NotFoundError } from "../lib/errors.js";
import type { Principal } from "../lib/auth.js";

export class UserService {
  constructor(
    private users: UserRepository,
    private memberships: MembershipRepository,
    private organisations?: OrganisationRepository,
  ) {}

  async getMe(principal: Principal) {
    let profile = await this.users.get(principal.userId);
    if (!profile) {
      const now = new Date().toISOString();
      profile = {
        userId: principal.userId,
        email: principal.email ?? "",
        name: principal.email ?? principal.userId,
        role: principal.role ?? "DONOR",
        status: "ACTIVE",
        createdAt: now,
        updatedAt: now,
        version: 1,
      };
      await this.users.upsert(profile);
    }
    const memberships = await this.listMemberships(
      principal.userId,
      principal.email,
    );
    return { ...profile, memberships };
  }

  async listMemberships(userId: string, email?: string) {
    const ids = [...new Set([userId, ...(email ? [email] : [])])];
    const records = (
      await Promise.all(ids.map((id) => this.memberships.listByUser(id)))
    ).flat();
    const unique = new Map<string, Membership>();
    for (const m of records) unique.set(`${m.userId}#${m.orgId}`, m);
    const values = [...unique.values()];
    const orgNames = new Map<string, string>();
    if (this.organisations) {
      await Promise.all(
        [...new Set(values.map((m) => m.orgId))].map(async (orgId) => {
          const org = await this.organisations!.get(orgId);
          if (org) orgNames.set(orgId, org.name);
        }),
      );
    }
    return values.map((m) => ({
      orgId: m.orgId,
      orgName: orgNames.get(m.orgId) ?? m.orgId,
      role: m.role,
      status: m.status,
      ...(m.centreId ? { centreId: m.centreId } : {}),
      ...(m.shelterId ? { shelterId: m.shelterId } : {}),
    }));
  }

  async updateMe(principal: Principal, input: { name?: string }) {
    const profile = await this.users.get(principal.userId);
    if (!profile) throw new NotFoundError("Profile not found.");
    const updated = {
      ...profile,
      name: input.name ?? profile.name,
      updatedAt: new Date().toISOString(),
      version: profile.version + 1,
    };
    await this.users.upsert(updated);
    return updated;
  }
}
