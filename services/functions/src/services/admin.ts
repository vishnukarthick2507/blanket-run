import { AuditRepository } from "../repositories/audit.js";
import { UserRepository } from "../repositories/users.js";
import { OrganisationRepository } from "../repositories/organisations.js";
import type { Principal } from "../lib/auth.js";

export class AdminService {
  constructor(
    private audit: AuditRepository,
    private users: UserRepository,
    private orgs: OrganisationRepository,
  ) {}

  async stats(p: Principal) {
    const orgs = await this.orgs.listAll();
    const audit = await this.audit.listAll();
    return { organisations: orgs.length, auditEvents: audit.length };
  }

  async listUsers(p: Principal) {
    const users = await this.users.listAll();
    return users
      .map((user) => ({
        userId: user.userId,
        name: user.name,
        email: user.email,
        role: user.role,
        status: user.status,
        createdAt: user.createdAt,
      }))
      .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
  }

  async listAuditEvents(p: Principal, entityType?: string, entityId?: string) {
    if (entityType && entityId)
      return this.audit.listByEntity(entityType, entityId);
    return this.audit.listAll();
  }
}
