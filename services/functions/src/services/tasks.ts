import {
  TaskStatusUpdateSchema,
  TaskReceiptSchema,
  ReturnVerificationSchema,
  TaskReturnSchema,
} from "@blanket-run/shared";
import { TaskRepository } from "../repositories/tasks.js";
import { AllocationRepository } from "../repositories/allocations.js";
import { InventoryRepository } from "../repositories/inventory.js";
import { RequestRepository } from "../repositories/requests.js";
import { AuditRepository } from "../repositories/audit.js";
import {
  NotFoundError,
  ValidationError,
  ConflictError,
  ForbiddenError,
} from "../lib/errors.js";
import type { Principal } from "../lib/auth.js";
import {
  ResourceAuthorizer,
  isPlatformAdmin,
  hasActivePlatformAdminMembership,
} from "../lib/authorization.js";
import { randomUUID } from "node:crypto";

export class TaskService {
  constructor(
    private tasks: TaskRepository,
    private allocations: AllocationRepository,
    private inventory: InventoryRepository,
    private requests: RequestRepository,
    private audit: AuditRepository,
    private authorizer: ResourceAuthorizer,
  ) {}

  async listOpen(principal: Principal) {
    await this.authorizer.requireVolunteerOrAdmin(principal);
    return this.tasks.listOpen();
  }
  async listAssigned(principal: Principal, userId: string) {
    await this.authorizer.requireVolunteerOrAdmin(principal);
    if (
      !(await this.authorizer.isActivePlatformAdmin(principal)) &&
      principal.userId !== userId
    ) {
      throw new ForbiddenError("You can only view your own assigned tasks.");
    }
    return this.tasks.listAssigned(userId);
  }
  async listAwaitingReceipt(principal: Principal, orgId: string) {
    if (!(await this.authorizer.isActivePlatformAdmin(principal))) {
      await this.authorizer.requireShelterStaff(principal, orgId);
    }
    return this.tasks.listAwaitingReceipt(orgId);
  }
  async listAwaitingReceiptForCaller(principal: Principal, orgId?: string) {
    if (await this.authorizer.isActivePlatformAdmin(principal)) {
      if (!orgId) return [];
      return this.tasks.listAwaitingReceipt(orgId);
    }
    const orgIds = await this.authorizer.requireShelterStaff(principal, orgId);
    const lists = await Promise.all(
      orgIds.map((id) => this.tasks.listAwaitingReceipt(id)),
    );
    return lists.flat();
  }
  async get(principal: Principal, taskId: string) {
    const t = await this.tasks.get(taskId);
    if (!t) throw new NotFoundError("Task not found.");
    let allowed = await this.authorizer.isActivePlatformAdmin(principal);
    if (!allowed) {
      if (
        principal.role === "VOLUNTEER" &&
        ((t.volunteerUserId && t.volunteerUserId === principal.userId) ||
          t.status === "OPEN")
      ) {
        allowed = true;
      } else if (await this.authorizer.hasCentreScope(principal, t.centreId)) {
        allowed = true;
      } else if (
        await this.authorizer.hasShelterScope(principal, t.shelterOrgId)
      ) {
        allowed = true;
      }
    }
    if (!allowed) {
      throw new ForbiddenError("You are not allowed to view this task.");
    }
    const rawEvents = await this.tasks.listEvents(taskId);
    const events = rawEvents
      .map((event) => ({
        eventId:
          typeof event.SK === "string"
            ? event.SK.split("#").slice(-1)[0]
            : randomUUID(),
        type: String(event.type ?? "UPDATED"),
        description:
          typeof event.details?.notes === "string" && event.details.notes
            ? event.details.notes
            : String(event.type ?? "TASK_UPDATED")
                .replaceAll("_", " ")
                .toLowerCase(),
        createdAt: String(event.createdAt ?? ""),
      }))
      .sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1));
    return { ...t, condition: "GOOD", quantity: t.expectedQuantity, events };
  }

  async claim(principal: Principal, taskId: string) {
    const t = await this.tasks.get(taskId);
    if (!t) throw new NotFoundError("Task not found.");
    await this.authorizer.requireVolunteer(principal);
    if (t.status !== "OPEN") throw new ConflictError("Task is not open.");
    if (!principal.userId) throw new ForbiddenError();
    await this.tasks.claim(
      taskId,
      principal.userId,
      principal.email ?? principal.userId,
      t.version,
    );
    await this.tasks.appendEvent(
      taskId,
      "CLAIMED",
      principal.userId,
      new Date().toISOString(),
    );
    await this.audit.append({
      eventId: randomUUID(),
      entityType: "TASK",
      entityId: taskId,
      actorUserId: principal.userId,
      action: "TASK_CLAIMED",
      outcome: "SUCCESS",
      createdAt: new Date().toISOString(),
    });
    return { taskId, status: "CLAIMED" };
  }

  async updateStatus(principal: Principal, taskId: string, input: unknown) {
    const parsed = TaskStatusUpdateSchema.safeParse(input);
    if (!parsed.success)
      throw new ValidationError("Invalid status payload.", parsed.error.issues);
    const t = await this.tasks.get(taskId);
    if (!t) throw new NotFoundError("Task not found.");
    if (
      principal.role !== "VOLUNTEER" ||
      t.volunteerUserId !== principal.userId
    )
      throw new ForbiddenError("Only assigned volunteer can update.");
    const { status, notes } = parsed.data;
    if (status === "RETURNED") {
      const rp = TaskReturnSchema.safeParse({ notes });
      if (!rp.success)
        throw new ValidationError("Invalid return payload.", rp.error.issues);
    }
    const allowed = [
      "PICKED_UP",
      "IN_TRANSIT",
      "AWAITING_RECEIPT_CONFIRMATION",
      "FAILED",
      "RETURNED",
    ];
    if (!allowed.includes(status))
      throw new ValidationError("Status not allowed here.");
    await this.tasks.updateStatus(taskId, status as any, t.version, {
      notes: notes ?? null,
    });
    await this.tasks.appendEvent(
      taskId,
      status,
      principal.userId,
      new Date().toISOString(),
      { notes },
    );
    return { taskId, status };
  }

  async receipt(principal: Principal, taskId: string, input: unknown) {
    const parsed = TaskReceiptSchema.safeParse(input);
    if (!parsed.success)
      throw new ValidationError(
        "Invalid receipt payload.",
        parsed.error.issues,
      );
    const t = await this.tasks.get(taskId);
    if (!t) throw new NotFoundError("Task not found.");
    await this.authorizer.requireShelterStaff(principal, t.shelterOrgId);
    if (t.status !== "AWAITING_RECEIPT_CONFIRMATION")
      throw new ConflictError("Task not awaiting receipt.");
    const r = parsed.data;
    if (r.receivedQuantity + r.missingQuantity !== t.expectedQuantity) {
      throw new ValidationError(
        "Received + missing must equal expected quantity.",
      );
    }
    if (r.damagedQuantity > r.receivedQuantity)
      throw new ValidationError("Damaged cannot exceed received.");
    // Move reserved -> delivered for received quantity
    const alloc = await this.allocations.get(t.requestId, t.allocationId);
    if (alloc) {
      const bal = await this.inventory.getBalance(
        t.centreId,
        t.itemType,
        alloc.condition,
      );
      if (bal) {
        await this.inventory.moveReservedToDelivered(
          t.centreId,
          t.itemType,
          alloc.condition,
          r.receivedQuantity,
          bal.version,
        );
      }
    }
    await this.tasks.updateStatus(taskId, "COMPLETED", t.version, {
      receivedQuantity: r.receivedQuantity,
      missingQuantity: r.missingQuantity,
      damagedQuantity: r.damagedQuantity,
      notes: r.notes ?? null,
    });
    if (alloc) {
      await this.allocations.updateStatus(
        t.requestId,
        t.allocationId,
        "DELIVERED",
        alloc.version,
      );
    }
    const req = await this.requests.get(t.requestId);
    if (req && alloc) {
      const fulfilled =
        req.fulfilledQuantity + (r.receivedQuantity - r.damagedQuantity);
      const newStatus =
        fulfilled >= req.allocatedQuantity ? "FULFILLED" : req.status;
      await this.requests.updateStatus(
        t.requestId,
        newStatus as any,
        req.allocatedQuantity,
        fulfilled,
        req.version,
      );
    }
    await this.tasks.appendEvent(
      taskId,
      "COMPLETED",
      principal.userId,
      new Date().toISOString(),
      { ...r },
    );
    await this.audit.append({
      eventId: randomUUID(),
      entityType: "TASK",
      entityId: taskId,
      actorUserId: principal.userId,
      action: "TASK_RECEIPT_CONFIRMED",
      outcome: "SUCCESS",
      createdAt: new Date().toISOString(),
    });
    return { taskId, status: "COMPLETED" };
  }

  async returnVerify(principal: Principal, taskId: string, input: unknown) {
    const parsed = ReturnVerificationSchema.safeParse(input);
    if (!parsed.success)
      throw new ValidationError(
        "Invalid return verification payload.",
        parsed.error.issues,
      );
    const t = await this.tasks.get(taskId);
    if (!t) throw new NotFoundError("Task not found.");
    await this.authorizer.requireCentreStaff(principal, t.centreId);
    if (t.status !== "RETURNED")
      throw new ConflictError("Task is not RETURNED.");
    if (t.returnVerifiedAt) throw new ConflictError("Return already verified.");
    const v = parsed.data;
    if (v.usableQuantity + v.damagedQuantity !== v.receivedQuantity) {
      throw new ValidationError("Usable + damaged must equal received.");
    }
    if (v.receivedQuantity + v.missingQuantity !== t.expectedQuantity) {
      throw new ValidationError("Received + missing must equal expected.");
    }
    if (
      (v.missingQuantity > 0 || v.damagedQuantity > 0) &&
      (!v.notes || v.notes.trim().length < 3)
    ) {
      throw new ValidationError("Notes required for missing/damaged.");
    }
    const alloc = await this.allocations.get(t.requestId, t.allocationId);
    // Stock accounting: reserved -= expected; available += usable.
    if (alloc) {
      const bal = await this.inventory.getBalance(
        t.centreId,
        t.itemType,
        alloc.condition,
      );
      if (bal) {
        await this.inventory.adjustAvailableAndReserved(
          t.centreId,
          t.itemType,
          alloc.condition,
          v.usableQuantity,
          -t.expectedQuantity,
          bal.version,
        );
      }
    }
    await this.inventory.appendLedger({
      centreId: t.centreId,
      itemType: t.itemType,
      condition: alloc?.condition ?? "GOOD",
      entryId: randomUUID(),
      type: "RETURN",
      quantityDelta: v.usableQuantity,
      reference: taskId,
      ...(v.notes !== undefined ? { note: v.notes } : {}),
      actorUserId: principal.userId,
      createdAt: new Date().toISOString(),
    });
    if (v.damagedQuantity > 0 || v.missingQuantity > 0) {
      await this.inventory.appendLedger({
        centreId: t.centreId,
        itemType: t.itemType,
        condition: alloc?.condition ?? "GOOD",
        entryId: randomUUID(),
        type: "WRITE_OFF",
        quantityDelta: -(v.damagedQuantity + v.missingQuantity),
        reference: taskId,
        ...(v.notes !== undefined ? { note: v.notes } : {}),
        actorUserId: principal.userId,
        createdAt: new Date().toISOString(),
      });
    }
    await this.tasks.updateStatus(taskId, "RETURNED", t.version, {
      returnVerifiedAt: new Date().toISOString(),
      returnUsableQuantity: v.usableQuantity,
      returnDamagedQuantity: v.damagedQuantity,
      returnMissingQuantity: v.missingQuantity,
    });
    if (alloc) {
      await this.allocations.updateStatus(
        t.requestId,
        t.allocationId,
        "RELEASED",
        alloc.version,
      );
    }
    const req = await this.requests.get(t.requestId);
    if (req && alloc) {
      const newAllocated = Math.max(
        0,
        req.allocatedQuantity - t.expectedQuantity,
      );
      const newStatus =
        newAllocated >= req.quantity
          ? "FULLY_ALLOCATED"
          : newAllocated > 0
            ? "PARTIALLY_ALLOCATED"
            : "APPROVED";
      await this.requests.updateStatus(
        t.requestId,
        newStatus as any,
        newAllocated,
        req.fulfilledQuantity,
        req.version,
      );
    }
    await this.tasks.appendEvent(
      taskId,
      "RETURN_VERIFIED",
      principal.userId,
      new Date().toISOString(),
      { ...v },
    );
    await this.audit.append({
      eventId: randomUUID(),
      entityType: "TASK",
      entityId: taskId,
      actorUserId: principal.userId,
      action: "TASK_RETURN_VERIFIED",
      outcome: "SUCCESS",
      createdAt: new Date().toISOString(),
    });
    return {
      taskId,
      status: "RETURNED",
      returnVerifiedAt: new Date().toISOString(),
    };
  }
}
