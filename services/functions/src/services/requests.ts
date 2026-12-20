import { randomUUID } from "node:crypto";
import { z } from "zod";
import {
  ShelterRequestSchema,
  ReturnVerificationSchema,
} from "@blanket-run/shared";
import {
  RequestRepository,
  buildRequestUpdateItem,
  type PendingAmendment,
  type RequestStatus,
  type ShelterRequest,
} from "../repositories/requests.js";
import type { AllocationRepository } from "../repositories/allocations.js";
import type { InventoryRepository } from "../repositories/inventory.js";
import type { TaskRepository } from "../repositories/tasks.js";
import type { AuditRepository } from "../repositories/audit.js";
import type { NotificationService } from "./notifications.js";
import type {
  WorkflowRepository,
  TransactItem,
} from "../repositories/workflows.js";
import {
  auditPutItem,
  balanceUpdateItem,
  ledgerPutItem,
  putItem,
  taskEventPutItem,
  taskUpdateItem,
  allocationUpdateItem,
} from "../repositories/workflows.js";
import {
  pendingReturnItem,
  type PendingReturn,
  type PendingReturnRepository,
} from "../repositories/pending-returns.js";
import {
  outboxPutItem,
  type OutboxRecord,
  type OutboxRepository,
} from "../repositories/outbox.js";
import type { Principal } from "../lib/auth.js";
import { ResourceAuthorizer, isPlatformAdmin } from "../lib/authorization.js";
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from "../lib/errors.js";

const RequestAmendSchema = z
  .object({
    quantity: z.number().int().nonnegative().max(10000).optional(),
    urgency: z.enum(["LOW", "NORMAL", "HIGH", "URGENT"]).optional(),
    neededBy: z.string().datetime({ offset: true }).optional(),
    deliveryArea: z.string().trim().min(2).max(120).optional(),
    notes: z.string().trim().max(500).optional(),
    cancel: z.boolean().optional(),
    reason: z.string().trim().min(3).max(500).optional(),
  })
  .strict();

const AmendmentResolveSchema = z
  .object({
    decision: z.enum([
      "CONTINUE_ORIGINAL",
      "RETURN_EXCESS",
      "REASSIGN_EXCESS",
      "APPROVE_AMENDMENT",
    ]),
    notes: z.string().trim().max(500).optional(),
    targetRequestId: z.string().trim().min(1).max(100).optional(),
  })
  .strict();

const ALL_STATUSES: RequestStatus[] = [
  "SUBMITTED",
  "UNDER_REVIEW",
  "APPROVED",
  "PARTIALLY_ALLOCATED",
  "FULLY_ALLOCATED",
  "FULFILLED",
  "REJECTED",
  "CANCELLED",
];

const IN_TRANSIT_TASK_STATUSES = new Set([
  "PICKED_UP",
  "IN_TRANSIT",
  "AWAITING_RECEIPT_CONFIRMATION",
]);

interface InTransitInfo {
  allocation: any;
  task: any;
}

export class RequestService {
  constructor(
    private requests: RequestRepository,
    private authorizer: ResourceAuthorizer,
    private audit?: AuditRepository,
    private allocations?: AllocationRepository,
    private tasks?: TaskRepository,
    private inventory?: InventoryRepository,
    private notifications?: NotificationService,
    private workflow?: WorkflowRepository,
    private outbox?: OutboxRepository,
    private pendingReturns?: PendingReturnRepository,
  ) {}

  private txAvailable(): boolean {
    return Boolean(
      this.workflow &&
      this.audit &&
      this.inventory &&
      this.allocations &&
      this.tasks,
    );
  }

  private makeAuditEvent(
    principal: Principal,
    entityId: string,
    action: string,
    details?: Record<string, unknown>,
  ) {
    return {
      eventId: randomUUID(),
      entityType: "REQUEST",
      entityId,
      actorUserId: principal.userId,
      action,
      outcome: "SUCCESS",
      createdAt: new Date().toISOString(),
      ...(details ? { details } : {}),
    };
  }

  private async recordAudit(
    principal: Principal,
    entityId: string,
    action: string,
    details?: Record<string, unknown>,
  ) {
    if (!this.audit) return;
    await this.audit.append(
      this.makeAuditEvent(principal, entityId, action, details),
    );
  }

  private pushAudit(
    items: TransactItem[],
    principal: Principal,
    entityId: string,
    action: string,
    details?: Record<string, unknown>,
  ) {
    if (!this.workflow) return;
    if (!this.audit) {
      throw new Error("Audit repository is required for audited workflows.");
    }
    items.push(
      auditPutItem(
        this.workflow.table,
        this.makeAuditEvent(principal, entityId, action, details),
      ),
    );
  }

  private makeOutboxRecord(
    recipientKeys: string[],
    type: string,
    title: string,
    message: string,
    entityId: string,
    actorUserId: string,
  ): OutboxRecord {
    const now = new Date().toISOString();
    return {
      outboxId: randomUUID(),
      recipientKeys: [...new Set(recipientKeys.filter(Boolean))],
      type,
      title,
      message,
      entityType: "REQUEST",
      entityId,
      actorUserId,
      status: "PENDING",
      attempts: 0,
      createdAt: now,
      updatedAt: now,
    };
  }

  private pushOutbox(items: TransactItem[], record: OutboxRecord) {
    if (!this.workflow || !this.outbox) return;
    items.push(outboxPutItem(this.workflow.table, record));
  }

  private async flushOutbox() {
    if (!this.outbox || !this.notifications) return;
    try {
      await this.outbox.deliverPending(async (record) => {
        await this.notifications!.notify({
          recipientKeys: record.recipientKeys,
          type: record.type,
          title: record.title,
          message: record.message,
          ...(record.entityType ? { entityType: record.entityType } : {}),
          ...(record.entityId ? { entityId: record.entityId } : {}),
          ...(record.actorUserId ? { actorUserId: record.actorUserId } : {}),
        });
      });
    } catch {
      // Outbox records stay PENDING for later delivery. Never reverse or
      // repeat the committed stock movement because of a notification failure.
    }
  }

  private async sendNotification(
    recipientKeys: string[],
    type: string,
    title: string,
    message: string,
    entityId: string,
    actorUserId: string,
  ) {
    if (!this.notifications) return;
    await this.notifications.notify({
      recipientKeys,
      type,
      title,
      message,
      entityType: "REQUEST",
      entityId,
      actorUserId,
    });
  }

  // NGO admins are authorised only for the request's own shelterOrgId. This
  // is the organisation scope check, not a role-only check.
  private async authorizeReviewer(
    principal: Principal,
    shelterOrgId: string,
  ): Promise<void> {
    if (isPlatformAdmin(principal)) {
      await this.authorizer.requirePlatformAdmin(principal);
      return;
    }
    if (principal.role === "NGO_ADMIN") {
      await this.authorizer.requireNgoAdmin(principal, shelterOrgId);
      return;
    }
    throw new ForbiddenError(
      "Only NGO administrators for this shelter or platform administrators can review requests.",
    );
  }

  private async authorizeViewerForRequest(
    principal: Principal,
    req: ShelterRequest,
  ): Promise<boolean> {
    if (isPlatformAdmin(principal)) {
      await this.authorizer.requirePlatformAdmin(principal);
      return true;
    }
    if (principal.role === "NGO_ADMIN") {
      await this.authorizer.requireNgoAdmin(principal, req.shelterOrgId);
      return true;
    }
    if (principal.role === "CENTRE_STAFF") {
      await this.authorizer.requireCentreStaff(principal);
      return true;
    }
    if (principal.role === "SHELTER_STAFF") {
      return this.authorizer.hasShelterScope(principal, req.shelterOrgId);
    }
    return false;
  }

  private async authorizeShelterOrAdmin(
    principal: Principal,
    shelterOrgId: string,
    allowCentreStaff = false,
  ): Promise<void> {
    if (isPlatformAdmin(principal)) {
      await this.authorizer.requirePlatformAdmin(principal);
      return;
    }
    if (principal.role === "NGO_ADMIN") {
      await this.authorizer.requireNgoAdmin(principal, shelterOrgId);
      return;
    }
    if (allowCentreStaff && principal.role === "CENTRE_STAFF") {
      await this.authorizer.requireCentreStaff(principal);
      return;
    }
    if (principal.role === "SHELTER_STAFF") {
      await this.authorizer.requireShelterStaff(principal, shelterOrgId);
      return;
    }
    throw new ForbiddenError("You are not allowed to modify this request.");
  }

  async create(
    principal: Principal,
    requestedOrgId: string | undefined,
    input: unknown,
  ): Promise<ShelterRequest> {
    const orgIds = await this.authorizer.requireShelterStaff(
      principal,
      requestedOrgId,
    );
    const shelterOrgId = requestedOrgId ?? orgIds[0];
    if (!shelterOrgId) {
      throw new ValidationError("A shelter organisation is required.");
    }
    const parsed = ShelterRequestSchema.safeParse(input);
    if (!parsed.success) {
      throw new ValidationError(
        "Invalid shelter request payload.",
        parsed.error.issues,
      );
    }
    const now = new Date().toISOString();
    const req: ShelterRequest = {
      requestId: randomUUID(),
      shelterOrgId,
      itemType: parsed.data.itemType,
      quantity: parsed.data.quantity,
      urgency: parsed.data.urgency,
      ...(parsed.data.neededBy !== undefined
        ? { neededBy: parsed.data.neededBy }
        : {}),
      ...(parsed.data.deliveryArea !== undefined
        ? { deliveryArea: parsed.data.deliveryArea }
        : {}),
      ...(parsed.data.notes !== undefined ? { notes: parsed.data.notes } : {}),
      status: "SUBMITTED",
      allocatedQuantity: 0,
      fulfilledQuantity: 0,
      createdAt: now,
      updatedAt: now,
      version: 1,
    };
    if (this.workflow && this.audit) {
      const items: TransactItem[] = [
        putItem(
          this.workflow.table,
          {
            PK: `REQUEST#${req.requestId}`,
            SK: "META",
            entityType: "REQUEST",
            GSI1PK: `REQUEST#STATUS#${req.status}`,
            GSI1SK: `${req.urgency}#${req.createdAt}#${req.requestId}`,
            GSI2PK: `ORG#${req.shelterOrgId}`,
            GSI2SK: `REQUEST#${req.createdAt}#${req.requestId}`,
            ...req,
          },
          "attribute_not_exists(PK) AND attribute_not_exists(SK)",
        ),
      ];
      this.pushAudit(items, principal, req.requestId, "REQUEST_CREATED", {
        shelterOrgId,
        itemType: req.itemType,
        quantity: req.quantity,
        urgency: req.urgency,
      });
      const note = this.makeOutboxRecord(
        [`ROLE#NGO_ADMIN`, `ROLE#PLATFORM_ADMIN`, `ORG#${shelterOrgId}`],
        "REQUEST_SUBMITTED",
        "New shelter request submitted",
        `Shelter ${shelterOrgId} requested ${req.quantity} ${req.itemType.toLowerCase()}(s) (${req.urgency}).`,
        req.requestId,
        principal.userId,
      );
      this.pushOutbox(items, note);
      await this.workflow.transact(items);
      await this.flushOutbox();
    } else {
      await this.requests.create(req);
      await this.recordAudit(principal, req.requestId, "REQUEST_CREATED", {
        shelterOrgId,
        itemType: req.itemType,
        quantity: req.quantity,
        urgency: req.urgency,
      });
      await this.sendNotification(
        [`ROLE#NGO_ADMIN`, `ROLE#PLATFORM_ADMIN`, `ORG#${shelterOrgId}`],
        "REQUEST_SUBMITTED",
        "New shelter request submitted",
        `Shelter ${shelterOrgId} requested ${req.quantity} ${req.itemType.toLowerCase()}(s) (${req.urgency}).`,
        req.requestId,
        principal.userId,
      );
    }
    return req;
  }

  async get(
    principal: Principal,
    requestId: string,
  ): Promise<
    ShelterRequest & {
      allocations?: unknown[];
      pendingReturns?: PendingReturn[];
    }
  > {
    const req = await this.requests.get(requestId);
    if (!req) throw new NotFoundError("Request not found.");

    const allowed = await this.authorizeViewerForRequest(principal, req);
    if (!allowed) {
      throw new ForbiddenError("You are not allowed to view this request.");
    }
    const allocations = await this.requests.listAllocations(requestId);
    const pendingReturns = this.pendingReturns
      ? await this.pendingReturns.listByRequest(requestId)
      : [];
    return { ...req, allocations, pendingReturns };
  }

  async listByShelter(
    principal: Principal,
    orgId: string,
  ): Promise<ShelterRequest[]> {
    if (isPlatformAdmin(principal)) {
      await this.authorizer.requirePlatformAdmin(principal);
    } else if (principal.role === "NGO_ADMIN") {
      await this.authorizer.requireNgoAdmin(principal, orgId);
    } else {
      await this.authorizer.requireShelterStaff(principal, orgId);
    }
    const items = await this.requests.listByShelter(orgId);
    return items.sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
  }

  async listByStatus(
    principal: Principal,
    status: RequestStatus | "ALL" = "SUBMITTED",
  ): Promise<ShelterRequest[]> {
    if (principal.role === "SHELTER_STAFF") {
      const orgIds = await this.authorizer.requireShelterStaff(principal);
      const lists = await Promise.all(
        orgIds.map((id) => this.requests.listByShelter(id)),
      );
      const merged = lists.flat();
      const filtered =
        status === "ALL" ? merged : merged.filter((r) => r.status === status);
      return filtered.sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
    }

    let ngoOrgIds: string[] | null = null;
    if (isPlatformAdmin(principal)) {
      await this.authorizer.requirePlatformAdmin(principal);
    } else if (principal.role === "NGO_ADMIN") {
      ngoOrgIds = await this.authorizer.requireNgoAdmin(principal);
    } else if (principal.role === "CENTRE_STAFF") {
      await this.authorizer.requireCentreStaff(principal);
    } else {
      throw new ForbiddenError("You are not allowed to list requests.");
    }

    let all: ShelterRequest[];
    if (status === "ALL") {
      const lists = await Promise.all(
        ALL_STATUSES.map((s) => this.requests.listByStatus(s)),
      );
      all = lists.flat();
    } else {
      all = await this.requests.listByStatus(status);
    }
    if (ngoOrgIds) {
      const allowedOrgs = new Set(ngoOrgIds);
      all = all.filter((r) => allowedOrgs.has(r.shelterOrgId));
    }
    return all.sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
  }

  async approve(principal: Principal, requestId: string) {
    const req = await this.requests.get(requestId);
    if (!req) throw new NotFoundError("Request not found.");
    await this.authorizeReviewer(principal, req.shelterOrgId);
    if (req.status !== "SUBMITTED" && req.status !== "UNDER_REVIEW") {
      throw new ConflictError("Request is not pending approval.");
    }
    if (this.workflow && this.audit) {
      const items: TransactItem[] = [
        buildRequestUpdateItem(
          this.workflow.table,
          requestId,
          {
            status: "APPROVED",
            allocatedQuantity: req.allocatedQuantity,
            fulfilledQuantity: req.fulfilledQuantity,
          },
          req.version,
        ),
      ];
      this.pushAudit(items, principal, requestId, "REQUEST_APPROVED", {
        shelterOrgId: req.shelterOrgId,
        quantity: req.quantity,
      });
      this.pushOutbox(
        items,
        this.makeOutboxRecord(
          [`ORG#${req.shelterOrgId}`, `ROLE#CENTRE_STAFF`],
          "REQUEST_APPROVED",
          "Shelter request approved",
          `Request for ${req.quantity} ${req.itemType.toLowerCase()}(s) has been approved for allocation.`,
          requestId,
          principal.userId,
        ),
      );
      await this.workflow.transact(
        items,
        "Request changed concurrently and could not be approved.",
      );
      await this.flushOutbox();
    } else {
      await this.requests.updateStatus(
        requestId,
        "APPROVED",
        req.allocatedQuantity,
        req.fulfilledQuantity,
        req.version,
      );
      await this.recordAudit(principal, requestId, "REQUEST_APPROVED", {
        shelterOrgId: req.shelterOrgId,
        quantity: req.quantity,
      });
      await this.sendNotification(
        [`ORG#${req.shelterOrgId}`, `ROLE#CENTRE_STAFF`],
        "REQUEST_APPROVED",
        "Shelter request approved",
        `Request for ${req.quantity} ${req.itemType.toLowerCase()}(s) has been approved for allocation.`,
        requestId,
        principal.userId,
      );
    }
    return (await this.requests.get(requestId))!;
  }

  async reject(principal: Principal, requestId: string, input?: unknown) {
    const req = await this.requests.get(requestId);
    if (!req) throw new NotFoundError("Request not found.");
    await this.authorizeReviewer(principal, req.shelterOrgId);
    if (req.status !== "SUBMITTED" && req.status !== "UNDER_REVIEW") {
      throw new ConflictError("Request is not pending approval.");
    }
    const reason =
      typeof (input as { reason?: unknown } | undefined)?.reason === "string"
        ? (input as { reason: string }).reason
        : undefined;
    if (this.workflow && this.audit) {
      const items: TransactItem[] = [
        buildRequestUpdateItem(
          this.workflow.table,
          requestId,
          {
            status: "REJECTED",
            ...(reason ? { notes: reason } : {}),
          },
          req.version,
        ),
      ];
      this.pushAudit(items, principal, requestId, "REQUEST_REJECTED", {
        shelterOrgId: req.shelterOrgId,
        ...(reason ? { reason } : {}),
      });
      this.pushOutbox(
        items,
        this.makeOutboxRecord(
          [`ORG#${req.shelterOrgId}`],
          "REQUEST_REJECTED",
          "Shelter request rejected",
          reason
            ? `Request rejected: ${reason}`
            : "Your shelter request was rejected.",
          requestId,
          principal.userId,
        ),
      );
      await this.workflow.transact(
        items,
        "Request changed concurrently and could not be rejected.",
      );
      await this.flushOutbox();
    } else {
      await this.requests.updateDetails(
        requestId,
        {
          status: "REJECTED",
          ...(reason ? { notes: reason } : {}),
        },
        req.version,
      );
      await this.recordAudit(principal, requestId, "REQUEST_REJECTED", {
        shelterOrgId: req.shelterOrgId,
        ...(reason ? { reason } : {}),
      });
      await this.sendNotification(
        [`ORG#${req.shelterOrgId}`],
        "REQUEST_REJECTED",
        "Shelter request rejected",
        reason
          ? `Request rejected: ${reason}`
          : "Your shelter request was rejected.",
        requestId,
        principal.userId,
      );
    }
    return (await this.requests.get(requestId))!;
  }

  async amend(principal: Principal, requestId: string, input: unknown) {
    const req = await this.requests.get(requestId);
    if (!req) throw new NotFoundError("Request not found.");
    await this.authorizeShelterOrAdmin(principal, req.shelterOrgId);

    if (req.pendingAmendment?.status === "PENDING_APPROVAL") {
      throw new ConflictError(
        "A mid-route amendment is already pending for this request.",
      );
    }
    if (
      req.status === "FULFILLED" ||
      req.status === "CANCELLED" ||
      req.status === "REJECTED"
    ) {
      throw new ConflictError(`Cannot modify request in ${req.status} state.`);
    }

    const parsed = RequestAmendSchema.safeParse(input);
    if (!parsed.success) {
      throw new ValidationError(
        "Invalid amendment payload.",
        parsed.error.issues,
      );
    }

    const { cancel, quantity, urgency, neededBy, deliveryArea, notes, reason } =
      parsed.data;
    const targetQuantity = cancel ? 0 : quantity;

    // Already delivered quantities can never be silently reduced or changed.
    if (
      targetQuantity !== undefined &&
      targetQuantity < req.fulfilledQuantity
    ) {
      throw new ConflictError(
        `Requested quantity cannot be lower than the already delivered quantity (${req.fulfilledQuantity}).`,
      );
    }

    // Simple metadata or non-reducing update when no allocations exist or target >= allocated.
    if (
      targetQuantity === undefined ||
      (targetQuantity > 0 && targetQuantity >= req.allocatedQuantity)
    ) {
      const nextQty = targetQuantity ?? req.quantity;
      let nextStatus = req.status;
      if (req.allocatedQuantity > 0) {
        nextStatus =
          req.allocatedQuantity >= nextQty
            ? "FULLY_ALLOCATED"
            : "PARTIALLY_ALLOCATED";
      }
      const updates = {
        ...(targetQuantity !== undefined ? { quantity: nextQty } : {}),
        ...(urgency !== undefined ? { urgency } : {}),
        ...(neededBy !== undefined ? { neededBy } : {}),
        ...(deliveryArea !== undefined ? { deliveryArea } : {}),
        ...(notes !== undefined ? { notes } : {}),
        status: nextStatus,
      };
      if (this.workflow && this.audit) {
        const items: TransactItem[] = [
          buildRequestUpdateItem(
            this.workflow.table,
            requestId,
            updates,
            req.version,
          ),
        ];
        this.pushAudit(items, principal, requestId, "REQUEST_UPDATED", {
          previousQuantity: req.quantity,
          newQuantity: nextQty,
          ...(reason ? { reason } : {}),
        });
        await this.workflow.transact(
          items,
          "Request changed concurrently and could not be updated.",
        );
      } else {
        await this.requests.updateDetails(requestId, updates, req.version);
        await this.recordAudit(principal, requestId, "REQUEST_UPDATED", {
          previousQuantity: req.quantity,
          newQuantity: nextQty,
          ...(reason ? { reason } : {}),
        });
      }
      return {
        request: (await this.requests.get(requestId))!,
        amendmentStatus: "APPLIED",
      };
    }

    // Cancelling or reducing when allocatedQuantity === 0.
    if (req.allocatedQuantity === 0) {
      const nextStatus: RequestStatus =
        cancel || targetQuantity === 0 ? "CANCELLED" : req.status;
      const updates = {
        ...(cancel ? {} : { quantity: targetQuantity }),
        status: nextStatus,
        ...(notes !== undefined ? { notes } : {}),
      };
      if (this.workflow && this.audit) {
        const items: TransactItem[] = [
          buildRequestUpdateItem(
            this.workflow.table,
            requestId,
            updates,
            req.version,
          ),
        ];
        this.pushAudit(
          items,
          principal,
          requestId,
          cancel || targetQuantity === 0
            ? "REQUEST_CANCELLED"
            : "REQUEST_UPDATED",
          {
            previousQuantity: req.quantity,
            newQuantity: targetQuantity,
            ...(reason ? { reason } : {}),
          },
        );
        await this.workflow.transact(
          items,
          "Request changed concurrently and could not be amended.",
        );
      } else {
        await this.requests.updateDetails(requestId, updates, req.version);
        await this.recordAudit(
          principal,
          requestId,
          cancel || targetQuantity === 0
            ? "REQUEST_CANCELLED"
            : "REQUEST_UPDATED",
          {
            previousQuantity: req.quantity,
            newQuantity: targetQuantity,
            ...(reason ? { reason } : {}),
          },
        );
      }
      return {
        request: (await this.requests.get(requestId))!,
        amendmentStatus: "APPLIED",
      };
    }

    // Case: targetQuantity < req.allocatedQuantity.
    const allocs = (await this.requests.listAllocations(requestId)).sort(
      (a: any, b: any) =>
        String(a.allocationId).localeCompare(String(b.allocationId)),
    );
    let currentAllocated = req.allocatedQuantity;
    const inTransitTasks: Array<{
      taskId: string;
      centreId: string;
      volunteerUserId?: string;
      status: string;
      expectedQuantity: number;
    }> = [];

    // Pre-pickup allocations are released atomically with the request update
    // when the transaction path is available.
    const releasePlan: Array<{
      alloc: any;
      task: any;
      releaseQty: number;
    }> = [];
    const txUsable = Boolean(this.txAvailable() && this.workflow);

    for (const alloc of allocs) {
      if (alloc.status !== "RESERVED") continue;
      if (currentAllocated <= (targetQuantity as number)) break;
      const task = alloc.taskId ? await this.tasks!.get(alloc.taskId) : null;
      if (!task) continue;
      if (task.status === "OPEN" || task.status === "CLAIMED") {
        const releaseQty = Math.min(
          alloc.quantity,
          currentAllocated - (targetQuantity as number),
        );
        if (releaseQty <= 0) continue;
        if (txUsable) {
          releasePlan.push({ alloc, task, releaseQty });
          currentAllocated -= releaseQty;
        } else {
          // Legacy fallback path (unit tests with simple mocks).
          if (this.inventory && this.allocations && this.tasks) {
            const bal = await this.inventory.getBalance(
              alloc.centreId,
              alloc.itemType,
              alloc.condition,
            );
            if (bal) {
              await this.inventory.adjustAvailableAndReserved(
                alloc.centreId,
                alloc.itemType,
                alloc.condition,
                alloc.quantity,
                -alloc.quantity,
                bal.version,
              );
            }
            await this.allocations.updateStatus(
              requestId,
              alloc.allocationId,
              "RELEASED",
              alloc.version,
            );
            await this.tasks.updateStatus(
              task.taskId,
              "CANCELLED",
              task.version,
              {
                notes: reason ?? "Released due to shelter request amendment",
              },
            );
            if (bal) {
              await this.inventory.appendLedger({
                centreId: alloc.centreId,
                itemType: alloc.itemType,
                condition: alloc.condition,
                entryId: randomUUID(),
                type: "RELEASE",
                quantityDelta: alloc.quantity,
                reference: alloc.allocationId,
                note: reason ?? "Released due to shelter request amendment",
                actorUserId: principal.userId,
                createdAt: new Date().toISOString(),
              });
            }
          }
          currentAllocated = Math.max(0, currentAllocated - alloc.quantity);
        }
      } else if (IN_TRANSIT_TASK_STATUSES.has(task.status)) {
        inTransitTasks.push({
          taskId: task.taskId,
          centreId: task.centreId,
          ...(task.volunteerUserId
            ? { volunteerUserId: task.volunteerUserId }
            : {}),
          status: task.status,
          expectedQuantity: task.expectedQuantity,
        });
      }
    }

    const releaseItems = async (): Promise<TransactItem[]> => {
      if (!txUsable) return [];
      const items: TransactItem[] = [];
      const now = new Date().toISOString();
      for (const { alloc, task, releaseQty } of releasePlan) {
        const bal = await this.inventory!.getBalance(
          alloc.centreId,
          alloc.itemType,
          alloc.condition,
        );
        if (!bal || bal.availableQty < 0 || bal.reservedQty < releaseQty) {
          throw new ConflictError(
            "Stock balance is not sufficient to release the allocation.",
          );
        }
        items.push(
          balanceUpdateItem(
            this.workflow!.table,
            alloc.centreId,
            alloc.itemType,
            alloc.condition,
            { available: releaseQty, reserved: -releaseQty },
            bal.version,
          ),
        );
        const remainingAlloc = alloc.quantity - releaseQty;
        items.push(
          allocationUpdateItem(
            this.workflow!.table,
            requestId,
            alloc.allocationId,
            {
              quantity: remainingAlloc,
              ...(remainingAlloc === 0 ? { status: "RELEASED" } : {}),
            },
            alloc.version,
          ),
        );
        const remainingTask = task.expectedQuantity - releaseQty;
        items.push(
          taskUpdateItem(
            this.workflow!.table,
            task.taskId,
            {
              expectedQuantity: remainingTask,
              ...(remainingTask === 0 ? { status: "CANCELLED" } : {}),
              notes: reason ?? "Released due to shelter request amendment",
            },
            task.version,
          ),
        );
        items.push(
          ledgerPutItem(this.workflow!.table, {
            centreId: alloc.centreId,
            itemType: alloc.itemType,
            condition: alloc.condition,
            entryId: randomUUID(),
            type: "RELEASE",
            quantityDelta: releaseQty,
            reference: alloc.allocationId,
            note: reason ?? "Released due to shelter request amendment",
            actorUserId: principal.userId,
            createdAt: now,
            sortKeySuffix: `AMEND-RELEASE#${alloc.allocationId}#${randomUUID()}`,
          }),
        );
        items.push(
          taskEventPutItem(
            this.workflow!.table,
            task.taskId,
            "RELEASED_BY_REQUEST_AMENDMENT",
            principal.userId,
            now,
            randomUUID(),
            { allocationId: alloc.allocationId, releasedQuantity: releaseQty },
          ),
        );
      }
      return items;
    };

    if (currentAllocated <= (targetQuantity as number)) {
      const nextStatus: RequestStatus =
        cancel || targetQuantity === 0
          ? "CANCELLED"
          : currentAllocated >= (targetQuantity as number)
            ? "FULLY_ALLOCATED"
            : currentAllocated > 0
              ? "PARTIALLY_ALLOCATED"
              : "APPROVED";
      const updates = {
        ...((targetQuantity as number) > 0
          ? { quantity: targetQuantity as number }
          : {}),
        allocatedQuantity: currentAllocated,
        status: nextStatus,
        ...(urgency !== undefined ? { urgency } : {}),
        ...(neededBy !== undefined ? { neededBy } : {}),
        ...(deliveryArea !== undefined ? { deliveryArea } : {}),
        ...(notes !== undefined ? { notes } : {}),
      };
      if (txUsable) {
        const items = await releaseItems();
        items.push(
          buildRequestUpdateItem(
            this.workflow!.table,
            requestId,
            updates,
            req.version,
          ),
        );
        this.pushAudit(
          items,
          principal,
          requestId,
          "REQUEST_AMENDED_PRE_DISPATCH",
          {
            previousQuantity: req.quantity,
            newQuantity: targetQuantity,
            allocatedQuantity: currentAllocated,
            releasedAllocationIds: releasePlan.map((r) => r.alloc.allocationId),
            ...(reason ? { reason } : {}),
          },
        );
        await this.workflow!.transact(
          items,
          "Request or stock changed concurrently and could not be amended.",
        );
      } else {
        await this.requests.updateDetails(requestId, updates, req.version);
        await this.recordAudit(
          principal,
          requestId,
          "REQUEST_AMENDED_PRE_DISPATCH",
          {
            previousQuantity: req.quantity,
            newQuantity: targetQuantity,
            allocatedQuantity: currentAllocated,
            ...(reason ? { reason } : {}),
          },
        );
      }
      return {
        request: (await this.requests.get(requestId))!,
        amendmentStatus: "APPLIED",
      };
    }

    // Active delivery is already PICKED_UP / IN_TRANSIT.
    const now = new Date().toISOString();
    const pendingAmendment: PendingAmendment = {
      requestedQuantity: targetQuantity as number,
      reason:
        reason ??
        `Shelter requested change from ${req.quantity} to ${targetQuantity} while delivery is in transit.`,
      requestedBy: principal.userId,
      requestedAt: now,
      status: "PENDING_APPROVAL",
    };

    const updates = {
      allocatedQuantity: currentAllocated,
      pendingAmendment,
    };

    if (txUsable) {
      const items = await releaseItems();
      items.push(
        buildRequestUpdateItem(
          this.workflow!.table,
          requestId,
          updates,
          req.version,
        ),
      );
      this.pushAudit(
        items,
        principal,
        requestId,
        "REQUEST_AMENDMENT_PENDING_APPROVAL",
        {
          previousQuantity: req.quantity,
          requestedQuantity: targetQuantity,
          allocatedQuantity: currentAllocated,
          inTransitTaskIds: inTransitTasks.map((t) => t.taskId),
          reason: pendingAmendment.reason,
        },
      );
      const notifyTargets = [
        "ROLE#NGO_ADMIN",
        "ROLE#PLATFORM_ADMIN",
        ...inTransitTasks.map((t) => `CENTRE#${t.centreId}`),
        ...inTransitTasks
          .filter((t) => t.volunteerUserId)
          .map((t) => `USER#${t.volunteerUserId}`),
      ];
      this.pushOutbox(
        items,
        this.makeOutboxRecord(
          notifyTargets,
          "MID_ROUTE_AMENDMENT_REQUESTED",
          "Mid-route delivery change requires approval",
          `Shelter ${req.shelterOrgId} requested changing ${req.itemType} from ${req.quantity} to ${targetQuantity} while delivery is in transit.`,
          requestId,
          principal.userId,
        ),
      );
      await this.workflow!.transact(
        items,
        "Request or stock changed concurrently and could not record the amendment.",
      );
      await this.flushOutbox();
    } else {
      await this.requests.updateDetails(requestId, updates, req.version);
      await this.recordAudit(
        principal,
        requestId,
        "REQUEST_AMENDMENT_PENDING_APPROVAL",
        {
          previousQuantity: req.quantity,
          requestedQuantity: targetQuantity,
          allocatedQuantity: currentAllocated,
          inTransitTaskIds: inTransitTasks.map((t) => t.taskId),
          reason: pendingAmendment.reason,
        },
      );
      const notifyTargets = [
        "ROLE#NGO_ADMIN",
        "ROLE#PLATFORM_ADMIN",
        ...inTransitTasks.map((t) => `CENTRE#${t.centreId}`),
        ...inTransitTasks
          .filter((t) => t.volunteerUserId)
          .map((t) => `USER#${t.volunteerUserId}`),
      ];
      await this.sendNotification(
        notifyTargets,
        "MID_ROUTE_AMENDMENT_REQUESTED",
        "Mid-route delivery change requires approval",
        `Shelter ${req.shelterOrgId} requested changing ${req.itemType} from ${req.quantity} to ${targetQuantity} while delivery is in transit.`,
        requestId,
        principal.userId,
      );
    }

    return {
      request: (await this.requests.get(requestId))!,
      amendmentStatus: "PENDING_APPROVAL",
      inTransitTasks,
    };
  }

  private async collectInTransit(requestId: string): Promise<InTransitInfo[]> {
    const allocs = (await this.requests.listAllocations(requestId)).sort(
      (a: any, b: any) =>
        String(a.allocationId).localeCompare(String(b.allocationId)),
    );
    const result: InTransitInfo[] = [];
    for (const allocation of allocs) {
      if (allocation.status === "RELEASED" || allocation.status === "DELIVERED")
        continue;
      if (!allocation.taskId || !this.tasks) continue;
      const task = await this.tasks.get(allocation.taskId);
      if (!task) continue;
      if (IN_TRANSIT_TASK_STATUSES.has(task.status)) {
        result.push({ allocation, task });
      }
    }
    return result.sort((a, b) =>
      String(a.task.taskId).localeCompare(String(b.task.taskId)),
    );
  }

  async resolveAmendment(
    principal: Principal,
    requestId: string,
    input: unknown,
  ) {
    const parsed = AmendmentResolveSchema.safeParse(input);
    if (!parsed.success) {
      throw new ValidationError(
        "Invalid amendment resolution payload.",
        parsed.error.issues,
      );
    }

    const req = await this.requests.get(requestId);
    if (!req) throw new NotFoundError("Request not found.");
    if (
      !req.pendingAmendment ||
      req.pendingAmendment.status !== "PENDING_APPROVAL"
    ) {
      throw new ConflictError(
        "No pending mid-route amendment on this request.",
      );
    }

    const inTransit = await this.collectInTransit(requestId);

    // Authorisation is scoped to the affected organisation/centre, never role alone.
    if (isPlatformAdmin(principal)) {
      await this.authorizer.requirePlatformAdmin(principal);
    } else if (principal.role === "NGO_ADMIN") {
      await this.authorizer.requireNgoAdmin(principal, req.shelterOrgId);
    } else if (principal.role === "CENTRE_STAFF") {
      const centres = [...new Set(inTransit.map((i) => i.task.centreId))];
      if (centres.length === 0) {
        throw new ForbiddenError(
          "No in-transit allocation at your centre is affected by this amendment.",
        );
      }
      for (const centreId of centres) {
        await this.authorizer.requireCentreStaff(principal, centreId);
      }
    } else {
      throw new ForbiddenError(
        "Only authorised NGO administrators, centre staff, or platform administrators can resolve mid-route amendments.",
      );
    }

    const now = new Date().toISOString();
    const { decision, notes, targetRequestId } = parsed.data;
    const statusMap: Record<string, PendingAmendment["status"]> = {
      CONTINUE_ORIGINAL: "REJECTED_CONTINUE",
      RETURN_EXCESS: "APPROVED_RETURN",
      REASSIGN_EXCESS: "APPROVED_REASSIGN",
      APPROVE_AMENDMENT: "APPROVED_PLAN",
    };

    const resolvedAmendment: PendingAmendment = {
      ...req.pendingAmendment,
      status: statusMap[decision]!,
      decision,
      resolvedBy: principal.userId,
      resolvedAt: now,
      ...(notes ? { resolutionNotes: notes } : {}),
    };

    const requestedQuantity = req.pendingAmendment.requestedQuantity;

    // Legacy / unit-test fallback without full transaction dependencies.
    if (!this.txAvailable()) {
      const updatedQuantity =
        decision === "CONTINUE_ORIGINAL" ? req.quantity : requestedQuantity;
      await this.requests.updateDetails(
        requestId,
        {
          quantity: updatedQuantity,
          pendingAmendment: resolvedAmendment,
        },
        req.version,
      );
      if (this.tasks) {
        for (const { task } of inTransit) {
          await this.tasks.appendEvent(
            task.taskId,
            `AMENDMENT_${decision}`,
            principal.userId,
            now,
            {
              decision,
              requestedQuantity,
              ...(notes ? { notes } : {}),
            },
          );
        }
      }
      await this.recordAudit(
        principal,
        requestId,
        "REQUEST_AMENDMENT_RESOLVED",
        {
          decision,
          requestedQuantity,
          ...(notes ? { notes } : {}),
        },
      );
      await this.sendNotification(
        [`ORG#${req.shelterOrgId}`],
        "MID_ROUTE_AMENDMENT_RESOLVED",
        `Mid-route change decision: ${decision.replaceAll("_", " ")}`,
        `Amendment for request ${requestId} resolved with ${decision}. Target quantity: ${updatedQuantity}.`,
        requestId,
        principal.userId,
      );
      return {
        request: (await this.requests.get(requestId))!,
        decision,
        pendingReturns: [],
      };
    }

    const workflow = this.workflow!;
    const table = workflow.table;

    if (decision === "CONTINUE_ORIGINAL") {
      const items: TransactItem[] = [
        buildRequestUpdateItem(
          table,
          requestId,
          { quantity: req.quantity, pendingAmendment: resolvedAmendment },
          req.version,
        ),
      ];
      for (const { task } of inTransit) {
        items.push(
          taskEventPutItem(
            table,
            task.taskId,
            "AMENDMENT_CONTINUE_ORIGINAL",
            principal.userId,
            now,
            randomUUID(),
            {
              decision,
              requestedQuantity,
              ...(notes ? { notes } : {}),
            },
          ),
        );
      }
      this.pushAudit(
        items,
        principal,
        requestId,
        "REQUEST_AMENDMENT_RESOLVED",
        {
          decision,
          requestedQuantity,
          ...(notes ? { notes } : {}),
        },
      );
      const centres = [...new Set(inTransit.map((i) => i.task.centreId))];
      const volunteers = [
        ...new Set(
          inTransit
            .map((i) => i.task.volunteerUserId)
            .filter((v): v is string => Boolean(v)),
        ),
      ];
      this.pushOutbox(
        items,
        this.makeOutboxRecord(
          [
            `ORG#${req.shelterOrgId}`,
            ...centres.map((c) => `CENTRE#${c}`),
            ...volunteers.map((v) => `USER#${v}`),
          ],
          "MID_ROUTE_AMENDMENT_RESOLVED",
          `Mid-route change decision: ${decision.replaceAll("_", " ")}`,
          `Amendment for request ${requestId} resolved with ${decision}. The original quantity ${req.quantity} is unchanged.`,
          requestId,
          principal.userId,
        ),
      );
      await workflow.transact(
        items,
        "Request or tasks changed concurrently and the amendment could not be resolved.",
      );
      await this.flushOutbox();
      return {
        request: (await this.requests.get(requestId))!,
        decision,
        pendingReturns: [],
      };
    }

    // Reducing decisions (RETURN_EXCESS, REASSIGN_EXCESS, APPROVE_AMENDMENT).
    const excess = req.quantity - requestedQuantity;
    if (excess <= 0) {
      throw new ConflictError(
        "The amendment does not create any excess stock.",
      );
    }
    if (requestedQuantity < req.fulfilledQuantity) {
      throw new ConflictError(
        `Requested quantity cannot be lower than the already delivered quantity (${req.fulfilledQuantity}).`,
      );
    }
    const inTransitTotal = inTransit.reduce(
      (sum, i) => sum + i.task.expectedQuantity,
      0,
    );
    if (excess > inTransitTotal) {
      throw new ConflictError(
        "The excess quantity exceeds the in-transit quantity. Cannot safely change the assignment.",
      );
    }

    // Plan proportional-free deterministic reductions across in-transit tasks.
    const reductions: Array<{
      allocation: any;
      task: any;
      take: number;
      returnId: string;
    }> = [];
    let remaining = excess;
    for (const info of inTransit) {
      if (remaining <= 0) break;
      const take = Math.min(info.task.expectedQuantity, remaining);
      if (take <= 0) continue;
      reductions.push({ ...info, take, returnId: randomUUID() });
      remaining -= take;
    }
    if (remaining > 0) {
      throw new ConflictError("Unable to allocate the excess across tasks.");
    }

    const items: TransactItem[] = [];
    const pendingReturnRecords: PendingReturn[] = [];

    // Reassignment target validation and reservation planning.
    let target: ShelterRequest | null = null;
    if (decision === "REASSIGN_EXCESS") {
      if (!targetRequestId) {
        throw new ValidationError(
          "targetRequestId is required for REASSIGN_EXCESS.",
        );
      }
      if (targetRequestId === requestId) {
        throw new ValidationError("A request cannot be reassigned to itself.");
      }
      target = await this.requests.get(targetRequestId);
      if (!target) {
        throw new NotFoundError("Target request not found.");
      }
      if (
        target.status !== "APPROVED" &&
        target.status !== "PARTIALLY_ALLOCATED"
      ) {
        throw new ConflictError(
          "Target request is not approved for allocation.",
        );
      }
      if (target.itemType !== req.itemType) {
        throw new ValidationError(
          "Target request item type must match the amended request.",
        );
      }
      // An NGO administrator reassigning to another shelter must also hold an
      // active NGO membership for that target request's shelter organisation.
      if (principal.role === "NGO_ADMIN") {
        await this.authorizer.requireNgoAdmin(principal, target.shelterOrgId);
      }
      const remainingTarget = target.quantity - target.allocatedQuantity;
      if (remainingTarget < excess) {
        throw new ConflictError(
          "Target request does not have enough remaining quantity for the excess.",
        );
      }

      // Group planned reservations by centre + condition so each stock
      // balance is checked and updated once.
      const reserveByKey = new Map<
        string,
        { centreId: string; condition: string; qty: number }
      >();
      for (const r of reductions) {
        const key = `${r.task.centreId}#${r.allocation.condition}`;
        const existing = reserveByKey.get(key);
        if (existing) existing.qty += r.take;
        else
          reserveByKey.set(key, {
            centreId: r.task.centreId,
            condition: r.allocation.condition,
            qty: r.take,
          });
      }
      for (const group of reserveByKey.values()) {
        const bal = await this.inventory!.getBalance(
          group.centreId,
          req.itemType,
          group.condition,
        );
        if (!bal || bal.availableQty < group.qty) {
          throw new ConflictError(
            `Insufficient available stock at centre ${group.centreId} to reserve the reassigned excess.`,
          );
        }
        // Reserve the reassigned stock at the correct centre before changing
        // the assignment. The physical excess still returns to this centre
        // through the pending-return workflow.
        items.push(
          balanceUpdateItem(
            table,
            group.centreId,
            req.itemType,
            group.condition,
            { available: -group.qty, reserved: group.qty },
            bal.version,
          ),
        );
      }
    }

    // Pending returns + task/allocation reductions.
    for (const r of reductions) {
      const pending: PendingReturn = {
        returnId: r.returnId,
        requestId,
        taskId: r.task.taskId,
        allocationId: r.allocation.allocationId,
        centreId: r.task.centreId,
        itemType: req.itemType,
        condition: r.allocation.condition,
        quantity: r.take,
        status: "PENDING_RETURN",
        reason:
          notes ??
          `Excess from mid-route amendment (${decision}) awaiting physical receipt at centre.`,
        decision,
        createdAt: now,
        updatedAt: now,
        version: 1,
      };
      pendingReturnRecords.push(pending);
      items.push(
        putItem(
          table,
          pendingReturnItem(table, pending),
          "attribute_not_exists(PK) AND attribute_not_exists(SK)",
        ),
      );

      const newTaskQty = r.task.expectedQuantity - r.take;
      items.push(
        taskUpdateItem(
          table,
          r.task.taskId,
          {
            expectedQuantity: newTaskQty,
            ...(newTaskQty === 0 ? { status: "RETURNED" } : {}),
          },
          r.task.version,
        ),
      );
      items.push(
        taskEventPutItem(
          table,
          r.task.taskId,
          `AMENDMENT_${decision}`,
          principal.userId,
          now,
          randomUUID(),
          {
            decision,
            requestedQuantity,
            excessQuantity: r.take,
            pendingReturnId: r.returnId,
            ...(notes ? { notes } : {}),
          },
        ),
      );

      const newAllocQty = r.allocation.quantity - r.take;
      items.push(
        allocationUpdateItem(
          table,
          requestId,
          r.allocation.allocationId,
          {
            quantity: newAllocQty,
            ...(newAllocQty === 0 ? { status: "RELEASED" } : {}),
          },
          r.allocation.version,
        ),
      );

      if (decision === "REASSIGN_EXCESS" && target) {
        const targetAllocationId = randomUUID();
        const targetTaskId = randomUUID();
        items.push(
          putItem(
            table,
            {
              PK: `REQUEST#${target.requestId}`,
              SK: `ALLOCATION#${targetAllocationId}`,
              entityType: "ALLOCATION",
              allocationId: targetAllocationId,
              requestId: target.requestId,
              centreId: r.task.centreId,
              itemType: req.itemType,
              condition: r.allocation.condition,
              quantity: r.take,
              status: "RESERVED",
              taskId: targetTaskId,
              createdAt: now,
              updatedAt: now,
              version: 1,
            },
            "attribute_not_exists(PK) AND attribute_not_exists(SK)",
          ),
        );
        items.push(
          putItem(
            table,
            {
              PK: `TASK#${targetTaskId}`,
              SK: "META",
              entityType: "TASK",
              GSI1PK: "TASK#STATUS#OPEN",
              GSI1SK: `${now}#${targetTaskId}`,
              GSI2PK: `ORG#${target.shelterOrgId}`,
              GSI2SK: `TASK#OPEN#${now}#${targetTaskId}`,
              taskId: targetTaskId,
              allocationId: targetAllocationId,
              requestId: target.requestId,
              centreId: r.task.centreId,
              shelterOrgId: target.shelterOrgId,
              itemType: req.itemType,
              expectedQuantity: r.take,
              status: "OPEN",
              createdAt: now,
              updatedAt: now,
              version: 1,
            },
            "attribute_not_exists(PK) AND attribute_not_exists(SK)",
          ),
        );
        items.push(
          ledgerPutItem(table, {
            centreId: r.task.centreId,
            itemType: req.itemType,
            condition: r.allocation.condition,
            entryId: randomUUID(),
            type: "RESERVATION",
            quantityDelta: -r.take,
            reference: targetAllocationId,
            note: `Reassigned excess from request ${requestId}`,
            actorUserId: principal.userId,
            createdAt: now,
            sortKeySuffix: `REASSIGN#${targetAllocationId}`,
          }),
        );
      }
    }

    const newAllocated = Math.max(0, req.allocatedQuantity - excess);
    const newStatus: RequestStatus =
      requestedQuantity === 0
        ? "CANCELLED"
        : newAllocated >= requestedQuantity
          ? "FULLY_ALLOCATED"
          : newAllocated > 0
            ? "PARTIALLY_ALLOCATED"
            : "APPROVED";

    items.push(
      buildRequestUpdateItem(
        table,
        requestId,
        {
          quantity: requestedQuantity,
          allocatedQuantity: newAllocated,
          status: newStatus,
          pendingAmendment: resolvedAmendment,
        },
        req.version,
      ),
    );

    if (decision === "REASSIGN_EXCESS" && target) {
      const targetNewAllocated = target.allocatedQuantity + excess;
      const targetNewStatus: RequestStatus =
        targetNewAllocated >= target.quantity
          ? "FULLY_ALLOCATED"
          : "PARTIALLY_ALLOCATED";
      items.push(
        buildRequestUpdateItem(
          table,
          target.requestId,
          {
            allocatedQuantity: targetNewAllocated,
            status: targetNewStatus,
          },
          target.version,
        ),
      );
    }

    this.pushAudit(items, principal, requestId, "REQUEST_AMENDMENT_RESOLVED", {
      decision,
      requestedQuantity,
      excessQuantity: excess,
      pendingReturnIds: pendingReturnRecords.map((p) => p.returnId),
      ...(targetRequestId ? { targetRequestId } : {}),
      ...(notes ? { notes } : {}),
    });

    const centres = [...new Set(reductions.map((r) => r.task.centreId))];
    const volunteers = [
      ...new Set(
        reductions
          .map((r) => r.task.volunteerUserId)
          .filter((v): v is string => Boolean(v)),
      ),
    ];
    this.pushOutbox(
      items,
      this.makeOutboxRecord(
        [
          `ORG#${req.shelterOrgId}`,
          ...centres.map((c) => `CENTRE#${c}`),
          ...volunteers.map((v) => `USER#${v}`),
          ...(target ? [`ORG#${target.shelterOrgId}`] : []),
        ],
        "MID_ROUTE_AMENDMENT_RESOLVED",
        `Mid-route change decision: ${decision.replaceAll("_", " ")}`,
        `Amendment for request ${requestId} resolved with ${decision}. The request quantity is ${requestedQuantity}. Excess ${excess} awaits physical return verification at the centre.`,
        requestId,
        principal.userId,
      ),
    );

    await workflow.transact(
      items,
      "Request, task or stock changed concurrently and the amendment could not be resolved.",
    );
    await this.flushOutbox();

    return {
      request: (await this.requests.get(requestId))!,
      decision,
      pendingReturns: pendingReturnRecords,
      ...(target
        ? { targetRequest: (await this.requests.get(target.requestId))! }
        : {}),
    };
  }

  /** Centre staff verify the physical receipt of excess stock recorded by a
   * mid-route amendment. Stock only moves from reserved to available here. */
  async verifyPendingReturn(
    principal: Principal,
    requestId: string,
    returnId: string,
    input: unknown,
  ) {
    const parsed = ReturnVerificationSchema.safeParse(input);
    if (!parsed.success) {
      throw new ValidationError(
        "Invalid return verification payload.",
        parsed.error.issues,
      );
    }
    const req = await this.requests.get(requestId);
    if (!req) throw new NotFoundError("Request not found.");
    if (!this.pendingReturns) {
      throw new ConflictError("Pending return storage is not configured.");
    }
    const pending = await this.pendingReturns.get(requestId, returnId);
    if (!pending) throw new NotFoundError("Pending return not found.");

    if (isPlatformAdmin(principal)) {
      await this.authorizer.requirePlatformAdmin(principal);
    } else {
      await this.authorizer.requireCentreStaff(principal, pending.centreId);
    }

    if (pending.status !== "PENDING_RETURN") {
      throw new ConflictError("Pending return has already been verified.");
    }
    const v = parsed.data;
    if (v.receivedQuantity + v.missingQuantity !== pending.quantity) {
      throw new ValidationError(
        "Received and missing quantities must equal the pending return quantity.",
      );
    }
    if (!this.txAvailable() || !this.workflow) {
      throw new ConflictError("Atomic verification is not configured.");
    }
    const workflow = this.workflow;
    const table = workflow.table;
    const bal = await this.inventory!.getBalance(
      pending.centreId,
      pending.itemType,
      pending.condition,
    );
    if (!bal) {
      throw new ConflictError("Stock balance not found.");
    }
    if (bal.reservedQty < pending.quantity) {
      throw new ConflictError(
        "Reserved stock is lower than the pending return quantity.",
      );
    }
    const now = new Date().toISOString();
    const items: TransactItem[] = [
      {
        Update: {
          TableName: table,
          Key: {
            PK: `REQUEST#${requestId}`,
            SK: `RETURN#${returnId}`,
          },
          UpdateExpression:
            "SET #s = :s, usableQuantity = :uq, damagedQuantity = :dq, missingQuantity = :mq, verifiedAt = :va, verifiedBy = :vb, notes = :n, updatedAt = :u, version = :nv",
          ConditionExpression: "version = :v AND #s = :pending",
          ExpressionAttributeNames: { "#s": "status" },
          ExpressionAttributeValues: {
            ":s": "VERIFIED",
            ":uq": v.usableQuantity,
            ":dq": v.damagedQuantity,
            ":mq": v.missingQuantity,
            ":va": now,
            ":vb": principal.userId,
            ":n": v.notes ?? null,
            ":u": now,
            ":v": pending.version,
            ":nv": pending.version + 1,
            ":pending": "PENDING_RETURN",
          },
        },
      },
      balanceUpdateItem(
        table,
        pending.centreId,
        pending.itemType,
        pending.condition,
        { available: v.usableQuantity, reserved: -pending.quantity },
        bal.version,
      ),
      ledgerPutItem(table, {
        centreId: pending.centreId,
        itemType: pending.itemType,
        condition: pending.condition,
        entryId: randomUUID(),
        type: "RETURN",
        quantityDelta: v.usableQuantity,
        reference: returnId,
        note: v.notes ?? "Verified physical return of amendment excess",
        actorUserId: principal.userId,
        createdAt: now,
        sortKeySuffix: `AMEND-RETURN#${returnId}`,
      }),
      taskEventPutItem(
        table,
        pending.taskId,
        "AMENDMENT_RETURN_VERIFIED",
        principal.userId,
        now,
        randomUUID(),
        {
          returnId,
          usableQuantity: v.usableQuantity,
          damagedQuantity: v.damagedQuantity,
          missingQuantity: v.missingQuantity,
        },
      ),
    ];
    const writeOff = v.damagedQuantity + v.missingQuantity;
    if (writeOff > 0) {
      items.push(
        ledgerPutItem(table, {
          centreId: pending.centreId,
          itemType: pending.itemType,
          condition: pending.condition,
          entryId: randomUUID(),
          type: "WRITE_OFF",
          quantityDelta: -writeOff,
          reference: returnId,
          note:
            v.notes ?? "Damaged or missing items on verified amendment return",
          actorUserId: principal.userId,
          createdAt: now,
          sortKeySuffix: `AMEND-WRITEOFF#${returnId}`,
        }),
      );
    }
    this.pushAudit(items, principal, requestId, "AMENDMENT_RETURN_VERIFIED", {
      returnId,
      taskId: pending.taskId,
      centreId: pending.centreId,
      usableQuantity: v.usableQuantity,
      damagedQuantity: v.damagedQuantity,
      missingQuantity: v.missingQuantity,
      ...(v.notes ? { notes: v.notes } : {}),
    });
    await workflow.transact(
      items,
      "Pending return, stock or task changed concurrently; verification was not applied.",
    );
    return {
      requestId,
      returnId,
      status: "VERIFIED",
      usableQuantity: v.usableQuantity,
      damagedQuantity: v.damagedQuantity,
      missingQuantity: v.missingQuantity,
    };
  }
}
