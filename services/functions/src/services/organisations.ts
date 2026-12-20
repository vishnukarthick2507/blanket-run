import { randomUUID } from "node:crypto";
import {
  OrganisationCreateSchema,
  OrganisationReviewSchema,
} from "@blanket-run/shared";
import {
  OrganisationRepository,
  type Organisation,
} from "../repositories/organisations.js";
import { AuditRepository } from "../repositories/audit.js";
import {
  NotFoundError,
  ValidationError,
  ForbiddenError,
  ConflictError,
} from "../lib/errors.js";
import type { Principal } from "../lib/auth.js";
import type { MembershipReader } from "../lib/authorization.js";
import { hasActivePlatformAdminMembership } from "../lib/authorization.js";

export class OrganisationService {
  constructor(
    private orgs: OrganisationRepository,
    private memberships: MembershipReader,
    private audit: AuditRepository,
  ) {}

  async create(principal: Principal, input: unknown) {
    const parsed = OrganisationCreateSchema.safeParse(input);
    if (!parsed.success)
      throw new ValidationError(
        "Invalid organisation payload.",
        parsed.error.issues,
      );
    const now = new Date().toISOString();
    const orgRecord: Organisation = {
      orgId: randomUUID(),
      name: parsed.data.name,
      type: parsed.data.type,
      city: parsed.data.city,
      contactEmail: parsed.data.contactEmail,
      ...(parsed.data.description !== undefined
        ? { description: parsed.data.description }
        : {}),
      approvalStatus: "PENDING",
      createdAt: now,
      updatedAt: now,
      version: 1,
    };
    const org = await this.orgs.create(orgRecord);
    await this.audit.append({
      eventId: randomUUID(),
      entityType: "ORGANISATION",
      entityId: org.orgId,
      actorUserId: principal.userId,
      action: "ORGANISATION_CREATED",
      outcome: "SUCCESS",
      createdAt: org.createdAt,
    });
    return org;
  }

  async get(orgId: string) {
    const org = await this.orgs.get(orgId);
    if (!org) throw new NotFoundError("Organisation not found.");
    return org;
  }

  async listPending(principal: Principal) {
    if (!(await hasActivePlatformAdminMembership(principal, this.memberships)))
      throw new ForbiddenError("Platform administrator access required.");
    return this.orgs.listByStatus("PENDING");
  }

  async listAll() {
    return this.orgs.listAll();
  }

  async review(principal: Principal, orgId: string, input: unknown) {
    if (!(await hasActivePlatformAdminMembership(principal, this.memberships)))
      throw new ForbiddenError("Platform administrator access required.");
    const parsed = OrganisationReviewSchema.safeParse(input);
    if (!parsed.success)
      throw new ValidationError("Invalid review payload.", parsed.error.issues);
    const org = await this.orgs.get(orgId);
    if (!org) throw new NotFoundError("Organisation not found.");
    if (org.approvalStatus !== "PENDING")
      throw new ConflictError("Organisation is not pending review.");
    const newStatus =
      parsed.data.decision === "APPROVE" ? "APPROVED" : "REJECTED";
    await this.orgs.updateStatus(orgId, newStatus as any, org.version);
    await this.audit.append({
      eventId: crypto.randomUUID(),
      entityType: "ORGANISATION",
      entityId: orgId,
      actorUserId: principal.userId,
      action: "ORGANISATION_REVIEWED",
      outcome: "SUCCESS",
      createdAt: org.updatedAt,
    });
    return { status: newStatus, organisationId: org.orgId };
  }
}
