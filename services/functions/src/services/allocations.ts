import { AllocationCreateSchema } from "@blanket-run/shared";
import { AllocationRepository } from "../repositories/allocations.js";
import { InventoryRepository } from "../repositories/inventory.js";
import { RequestRepository } from "../repositories/requests.js";
import { TaskRepository } from "../repositories/tasks.js";
import { AuditRepository } from "../repositories/audit.js";
import {
  NotFoundError,
  ValidationError,
  ConflictError,
} from "../lib/errors.js";
import type { Principal } from "../lib/auth.js";
import type { ResourceAuthorizer } from "../lib/authorization.js";
import { randomUUID } from "node:crypto";

export class AllocationService {
  constructor(
    private allocations: AllocationRepository,
    private inventory: InventoryRepository,
    private requests: RequestRepository,
    private tasks: TaskRepository,
    private audit: AuditRepository,
    private authorizer: ResourceAuthorizer,
  ) {}

  async create(principal: Principal, requestId: string, input: unknown) {
    const parsed = AllocationCreateSchema.safeParse(input);
    if (!parsed.success)
      throw new ValidationError(
        "Invalid allocation payload.",
        parsed.error.issues,
      );
    await this.authorizer.requireCentreStaff(principal, parsed.data.centreId);
    const req = await this.requests.get(requestId);
    if (!req) throw new NotFoundError("Request not found.");
    if (req.status !== "APPROVED" && req.status !== "PARTIALLY_ALLOCATED") {
      throw new ConflictError("Request is not approved for allocation.");
    }
    const { centreId, itemType, condition, quantity } = parsed.data;
    if (itemType !== req.itemType)
      throw new ValidationError("Item type must match request.");
    if (quantity > req.quantity - req.allocatedQuantity) {
      throw new ValidationError(
        "Allocation exceeds remaining request quantity.",
      );
    }

    // Ensure balance and check availability
    const bal = await this.inventory.getBalance(centreId, itemType, condition);
    if (!bal || bal.availableQty < quantity) {
      throw new ConflictError("Insufficient available stock.");
    }

    // Atomically decrement available and increment reserved.
    await this.inventory.adjustAvailableAndReserved(
      centreId,
      itemType,
      condition,
      -quantity,
      quantity,
      bal.version,
    );

    const allocationId = randomUUID();
    const taskId = randomUUID();
    const now = new Date().toISOString();

    const alloc = {
      allocationId,
      requestId,
      centreId,
      itemType,
      condition,
      quantity,
      status: "RESERVED" as const,
      taskId,
      createdAt: now,
      updatedAt: now,
      version: 1,
    };
    await this.allocations.create(alloc as any);

    const task = {
      taskId,
      allocationId,
      requestId,
      centreId,
      shelterOrgId: req.shelterOrgId,
      itemType,
      expectedQuantity: quantity,
      status: "OPEN" as const,
      createdAt: now,
      updatedAt: now,
      version: 1,
    };
    await this.tasks.create(task as any);

    // Update request allocated quantity
    const newAllocated = req.allocatedQuantity + quantity;
    const newStatus =
      newAllocated >= req.quantity ? "FULLY_ALLOCATED" : "PARTIALLY_ALLOCATED";
    await this.requests.updateStatus(
      requestId,
      newStatus as any,
      newAllocated,
      req.fulfilledQuantity,
      req.version,
    );

    await this.inventory.appendLedger({
      centreId,
      itemType,
      condition,
      entryId: randomUUID(),
      type: "RESERVATION",
      quantityDelta: -quantity,
      reference: allocationId,
      note: "Stock reserved for allocation",
      actorUserId: principal.userId,
      createdAt: now,
    });

    await this.audit.append({
      eventId: randomUUID(),
      entityType: "ALLOCATION",
      entityId: allocationId,
      actorUserId: principal.userId,
      action: "ALLOCATION_CREATED",
      outcome: "SUCCESS",
      createdAt: now,
    });

    return { allocationId, taskId, status: "RESERVED" };
  }

  async cancelAllocation(
    principal: Principal,
    requestId: string,
    allocationId: string,
    reason: string,
  ) {
    const alloc = await this.allocations.get(requestId, allocationId);
    if (!alloc) throw new NotFoundError("Allocation not found.");
    await this.authorizer.requireCentreStaff(principal, alloc.centreId);
    if (alloc.status === "RELEASED")
      throw new ConflictError("Allocation already released.");
    const task = await this.tasks.get(alloc.taskId!);
    if (!task) throw new NotFoundError("Task not found.");
    if (task.status !== "OPEN" && task.status !== "CLAIMED") {
      throw new ConflictError(
        "Cannot cancel after pickup; use return workflow.",
      );
    }
    // Release stock atomically (available += quantity, reserved -= quantity).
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
      allocationId,
      "RELEASED",
      alloc.version,
    );
    await this.tasks.updateStatus(alloc.taskId!, "CANCELLED", task.version, {});
    const req = await this.requests.get(requestId);
    if (req) {
      const newAllocated = Math.max(0, req.allocatedQuantity - alloc.quantity);
      const newStatus =
        newAllocated >= req.quantity
          ? "FULLY_ALLOCATED"
          : newAllocated > 0
            ? "PARTIALLY_ALLOCATED"
            : "APPROVED";
      await this.requests.updateStatus(
        requestId,
        newStatus as any,
        newAllocated,
        req.fulfilledQuantity,
        req.version,
      );
    }
    await this.inventory.appendLedger({
      centreId: alloc.centreId,
      itemType: alloc.itemType,
      condition: alloc.condition,
      entryId: randomUUID(),
      type: "RELEASE",
      quantityDelta: alloc.quantity,
      reference: allocationId,
      note: reason,
      actorUserId: principal.userId,
      createdAt: new Date().toISOString(),
    });
    await this.audit.append({
      eventId: randomUUID(),
      entityType: "ALLOCATION",
      entityId: allocationId,
      actorUserId: principal.userId,
      action: "ALLOCATION_CANCELLED",
      outcome: "SUCCESS",
      createdAt: new Date().toISOString(),
      details: { reason },
    });
    return { allocationId, status: "RELEASED" };
  }

  async cancelTask(principal: Principal, taskId: string, reason: string) {
    const task = await this.tasks.get(taskId);
    if (!task) throw new NotFoundError("Task not found.");
    // find allocation by requestId + search? We need allocationId. Task has allocationId.
    return this.cancelAllocation(
      principal,
      task.requestId,
      task.allocationId,
      reason,
    );
  }
}
