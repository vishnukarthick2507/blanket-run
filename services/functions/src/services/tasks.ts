import {
  TaskStatusUpdateSchema,
  TaskReceiptSchema,
  ReturnVerificationSchema,
  TaskReturnSchema,
} from "@blanket-run/shared";
import { TaskRepository } from "../repositories/tasks.js";
import { AllocationRepository } from "../repositories/allocations.js";
import { InventoryRepository } from "../repositories/inventory.js";
import {
  RequestRepository,
  buildRequestUpdateItem,
} from "../repositories/requests.js";
import { AuditRepository } from "../repositories/audit.js";
import {
  NotFoundError,
  ValidationError,
  ConflictError,
  ForbiddenError,
} from "../lib/errors.js";
import type { Principal } from "../lib/auth.js";
import { ResourceAuthorizer } from "../lib/authorization.js";
import {
  WorkflowRepository,
  allocationUpdateItem,
  auditPutItem,
  balanceUpdateItem,
  ledgerPutItem,
  taskEventPutItem,
  taskUpdateItem,
  type TransactItem,
} from "../repositories/workflows.js";
import { randomUUID } from "node:crypto";

const ALLOWED_TRANSITIONS: Record<string, string[]> = {
  CLAIMED: ["PICKED_UP", "FAILED", "RETURNED"],
  PICKED_UP: ["IN_TRANSIT", "FAILED", "RETURNED"],
  IN_TRANSIT: ["AWAITING_RECEIPT_CONFIRMATION", "FAILED", "RETURNED"],
};

export class TaskService {
  constructor(
    private tasks: TaskRepository,
    private allocations: AllocationRepository,
    private inventory: InventoryRepository,
    private requests: RequestRepository,
    private audit: AuditRepository,
    private authorizer: ResourceAuthorizer,
    private workflow?: WorkflowRepository,
  ) {}

  private txAvailable(): boolean {
    return Boolean(this.workflow && this.audit);
  }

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
    try {
      await this.tasks.claim(
        taskId,
        principal.userId,
        principal.email ?? principal.userId,
        t.version,
      );
    } catch (err: any) {
      if (
        err?.name === "ConditionalCheckFailedException" ||
        err?.Code === "ConditionalCheckFailedException"
      ) {
        throw new ConflictError(
          "Task has already been claimed by another volunteer.",
        );
      }
      throw err;
    }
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
    const allowedNext = ALLOWED_TRANSITIONS[t.status] ?? [];
    if (!allowedNext.includes(status)) {
      throw new ConflictError(
        `Cannot move task from ${t.status} to ${status}.`,
      );
    }
    const now = new Date().toISOString();
    if (this.txAvailable() && this.workflow) {
      const items: TransactItem[] = [
        taskUpdateItem(
          this.workflow.table,
          taskId,
          { status, notes: notes ?? null },
          t.version,
        ),
        taskEventPutItem(
          this.workflow.table,
          taskId,
          status,
          principal.userId,
          now,
          randomUUID(),
          notes ? { notes } : undefined,
        ),
        auditPutItem(this.workflow.table, {
          eventId: randomUUID(),
          entityType: "TASK",
          entityId: taskId,
          actorUserId: principal.userId,
          action: `TASK_${status}`,
          outcome: "SUCCESS",
          createdAt: now,
          details: { previousStatus: t.status, status, notes },
        }),
      ];
      await this.workflow.transact(
        items,
        "Task changed concurrently; status update was not applied.",
      );
    } else {
      try {
        await this.tasks.updateStatus(taskId, status as any, t.version, {
          notes: notes ?? null,
        });
      } catch (err: any) {
        if (
          err?.name === "ConditionalCheckFailedException" ||
          err?.Code === "ConditionalCheckFailedException"
        ) {
          throw new ConflictError(
            "Task changed concurrently; status update was not applied.",
          );
        }
        throw err;
      }
      await this.tasks.appendEvent(taskId, status, principal.userId, now, {
        notes,
      });
      await this.audit.append({
        eventId: randomUUID(),
        entityType: "TASK",
        entityId: taskId,
        actorUserId: principal.userId,
        action: `TASK_${status}`,
        outcome: "SUCCESS",
        createdAt: now,
        details: { previousStatus: t.status, status, notes },
      });
    }
    return { taskId, status };
  }

  async receipt(principal: Principal, taskId: string, input: unknown) {
    const parsed = TaskReceiptSchema.safeParse(input);
    if (!parsed.success) {
      throw new ValidationError(
        "Invalid receipt payload.",
        parsed.error.issues,
      );
    }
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
    const alloc = await this.allocations.get(t.requestId, t.allocationId);
    if (!alloc) throw new ConflictError("Allocation for task not found.");
    const req = await this.requests.get(t.requestId);
    if (!req) throw new NotFoundError("Request not found.");
    const bal = await this.inventory.getBalance(
      t.centreId,
      t.itemType,
      alloc.condition,
    );
    if (!bal) throw new ConflictError("Stock balance not found.");
    if (bal.reservedQty < r.receivedQuantity) {
      throw new ConflictError(
        "Reserved stock is lower than the received quantity.",
      );
    }
    const now = new Date().toISOString();
    const fulfilled =
      req.fulfilledQuantity + (r.receivedQuantity - r.damagedQuantity);
    const newStatus = (
      fulfilled >= req.allocatedQuantity ? "FULFILLED" : req.status
    ) as any;

    if (this.txAvailable() && this.workflow) {
      const table = this.workflow.table;
      const items: TransactItem[] = [
        taskUpdateItem(
          table,
          taskId,
          {
            status: "COMPLETED",
            receivedQuantity: r.receivedQuantity,
            missingQuantity: r.missingQuantity,
            damagedQuantity: r.damagedQuantity,
            notes: r.notes ?? null,
          },
          t.version,
        ),
        allocationUpdateItem(
          table,
          t.requestId,
          t.allocationId,
          { status: "DELIVERED" },
          alloc.version,
        ),
        balanceUpdateItem(
          table,
          t.centreId,
          t.itemType,
          alloc.condition,
          { reserved: -r.receivedQuantity, delivered: r.receivedQuantity },
          bal.version,
        ),
        buildRequestUpdateItem(
          table,
          t.requestId,
          {
            fulfilledQuantity: fulfilled,
            allocatedQuantity: req.allocatedQuantity,
            status: newStatus,
          },
          req.version,
        ),
        ledgerPutItem(table, {
          centreId: t.centreId,
          itemType: t.itemType,
          condition: alloc.condition,
          entryId: randomUUID(),
          type: "DELIVERY",
          quantityDelta: -r.receivedQuantity,
          reference: taskId,
          note: r.notes ?? "Shelter receipt confirmed",
          actorUserId: principal.userId,
          createdAt: now,
          sortKeySuffix: `TASK-DELIVERY#${taskId}`,
        }),
        taskEventPutItem(
          table,
          taskId,
          "COMPLETED",
          principal.userId,
          now,
          randomUUID(),
          { ...r },
        ),
        auditPutItem(table, {
          eventId: randomUUID(),
          entityType: "TASK",
          entityId: taskId,
          actorUserId: principal.userId,
          action: "TASK_RECEIPT_CONFIRMED",
          outcome: "SUCCESS",
          createdAt: now,
          details: {
            receivedQuantity: r.receivedQuantity,
            missingQuantity: r.missingQuantity,
            damagedQuantity: r.damagedQuantity,
          },
        }),
      ];
      await this.workflow.transact(
        items,
        "Task, allocation, request or stock changed concurrently; receipt was not recorded.",
      );
      return { taskId, status: "COMPLETED" };
    }

    // Legacy non-transaction fallback.
    try {
      await this.inventory.moveReservedToDelivered(
        t.centreId,
        t.itemType,
        alloc.condition,
        r.receivedQuantity,
        bal.version,
      );
      await this.tasks.updateStatus(taskId, "COMPLETED", t.version, {
        receivedQuantity: r.receivedQuantity,
        missingQuantity: r.missingQuantity,
        damagedQuantity: r.damagedQuantity,
        notes: r.notes ?? null,
      });
    } catch (err: any) {
      if (
        err?.name === "ConditionalCheckFailedException" ||
        err?.Code === "ConditionalCheckFailedException"
      ) {
        throw new ConflictError(
          "Task or stock changed concurrently; receipt was not recorded.",
        );
      }
      throw err;
    }
    await this.allocations.updateStatus(
      t.requestId,
      t.allocationId,
      "DELIVERED",
      alloc.version,
    );
    await this.requests.updateStatus(
      t.requestId,
      newStatus,
      req.allocatedQuantity,
      fulfilled,
      req.version,
    );
    await this.tasks.appendEvent(taskId, "COMPLETED", principal.userId, now, {
      ...r,
    });
    await this.audit.append({
      eventId: randomUUID(),
      entityType: "TASK",
      entityId: taskId,
      actorUserId: principal.userId,
      action: "TASK_RECEIPT_CONFIRMED",
      outcome: "SUCCESS",
      createdAt: now,
    });
    return { taskId, status: "COMPLETED" };
  }

  async returnVerify(principal: Principal, taskId: string, input: unknown) {
    const parsed = ReturnVerificationSchema.safeParse(input);
    if (!parsed.success) {
      throw new ValidationError(
        "Invalid return verification payload.",
        parsed.error.issues,
      );
    }
    const t = await this.tasks.get(taskId);
    if (!t) throw new NotFoundError("Task not found.");
    await this.authorizer.requireCentreStaff(principal, t.centreId);
    if (t.status !== "RETURNED")
      throw new ConflictError("Task is not RETURNED.");
    if (t.returnVerifiedAt) throw new ConflictError("Return already verified.");
    if (t.expectedQuantity === 0) {
      throw new ConflictError(
        "This task's goods are tracked by a pending amendment return. Verify that pending return instead.",
      );
    }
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
    if (!alloc) throw new ConflictError("Allocation for task not found.");
    const req = await this.requests.get(t.requestId);
    if (!req) throw new NotFoundError("Request not found.");
    const bal = await this.inventory.getBalance(
      t.centreId,
      t.itemType,
      alloc.condition,
    );
    if (!bal) throw new ConflictError("Stock balance not found.");
    if (bal.reservedQty < t.expectedQuantity) {
      throw new ConflictError(
        "Reserved stock is lower than the expected return quantity.",
      );
    }
    const now = new Date().toISOString();
    const newAllocated = Math.max(
      0,
      req.allocatedQuantity - t.expectedQuantity,
    );
    const newStatus = (
      newAllocated >= req.quantity
        ? "FULLY_ALLOCATED"
        : newAllocated > 0
          ? "PARTIALLY_ALLOCATED"
          : "APPROVED"
    ) as any;

    if (this.txAvailable() && this.workflow) {
      const table = this.workflow.table;
      const items: TransactItem[] = [
        taskUpdateItem(
          table,
          taskId,
          {
            returnVerifiedAt: now,
            returnUsableQuantity: v.usableQuantity,
            returnDamagedQuantity: v.damagedQuantity,
            returnMissingQuantity: v.missingQuantity,
          },
          t.version,
        ),
        allocationUpdateItem(
          table,
          t.requestId,
          t.allocationId,
          { status: "RELEASED" },
          alloc.version,
        ),
        balanceUpdateItem(
          table,
          t.centreId,
          t.itemType,
          alloc.condition,
          { available: v.usableQuantity, reserved: -t.expectedQuantity },
          bal.version,
        ),
        ledgerPutItem(table, {
          centreId: t.centreId,
          itemType: t.itemType,
          condition: alloc.condition,
          entryId: randomUUID(),
          type: "RETURN",
          quantityDelta: v.usableQuantity,
          reference: taskId,
          ...(v.notes !== undefined ? { note: v.notes } : {}),
          actorUserId: principal.userId,
          createdAt: now,
          sortKeySuffix: `TASK-RETURN#${taskId}`,
        }),
        buildRequestUpdateItem(
          table,
          t.requestId,
          {
            allocatedQuantity: newAllocated,
            fulfilledQuantity: req.fulfilledQuantity,
            status: newStatus,
          },
          req.version,
        ),
        taskEventPutItem(
          table,
          taskId,
          "RETURN_VERIFIED",
          principal.userId,
          now,
          randomUUID(),
          { ...v },
        ),
        auditPutItem(table, {
          eventId: randomUUID(),
          entityType: "TASK",
          entityId: taskId,
          actorUserId: principal.userId,
          action: "TASK_RETURN_VERIFIED",
          outcome: "SUCCESS",
          createdAt: now,
          details: {
            usableQuantity: v.usableQuantity,
            damagedQuantity: v.damagedQuantity,
            missingQuantity: v.missingQuantity,
          },
        }),
      ];
      const writeOff = v.damagedQuantity + v.missingQuantity;
      if (writeOff > 0) {
        items.push(
          ledgerPutItem(table, {
            centreId: t.centreId,
            itemType: t.itemType,
            condition: alloc.condition,
            entryId: randomUUID(),
            type: "WRITE_OFF",
            quantityDelta: -writeOff,
            reference: taskId,
            ...(v.notes !== undefined ? { note: v.notes } : {}),
            actorUserId: principal.userId,
            createdAt: now,
            sortKeySuffix: `TASK-WRITEOFF#${taskId}`,
          }),
        );
      }
      await this.workflow.transact(
        items,
        "Task, allocation, request or stock changed concurrently; return verification was not applied.",
      );
      return {
        taskId,
        status: "RETURNED",
        returnVerifiedAt: now,
      };
    }

    // Legacy non-transaction fallback.
    try {
      await this.inventory.adjustAvailableAndReserved(
        t.centreId,
        t.itemType,
        alloc.condition,
        v.usableQuantity,
        -t.expectedQuantity,
        bal.version,
      );
      await this.tasks.updateStatus(taskId, "RETURNED", t.version, {
        returnVerifiedAt: now,
        returnUsableQuantity: v.usableQuantity,
        returnDamagedQuantity: v.damagedQuantity,
        returnMissingQuantity: v.missingQuantity,
      });
    } catch (err: any) {
      if (
        err?.name === "ConditionalCheckFailedException" ||
        err?.Code === "ConditionalCheckFailedException"
      ) {
        throw new ConflictError(
          "Task or stock changed concurrently; return verification was not applied.",
        );
      }
      throw err;
    }
    await this.inventory.appendLedger({
      centreId: t.centreId,
      itemType: t.itemType,
      condition: alloc.condition,
      entryId: randomUUID(),
      type: "RETURN",
      quantityDelta: v.usableQuantity,
      reference: taskId,
      ...(v.notes !== undefined ? { note: v.notes } : {}),
      actorUserId: principal.userId,
      createdAt: now,
    });
    if (v.damagedQuantity > 0 || v.missingQuantity > 0) {
      await this.inventory.appendLedger({
        centreId: t.centreId,
        itemType: t.itemType,
        condition: alloc.condition,
        entryId: randomUUID(),
        type: "WRITE_OFF",
        quantityDelta: -(v.damagedQuantity + v.missingQuantity),
        reference: taskId,
        ...(v.notes !== undefined ? { note: v.notes } : {}),
        actorUserId: principal.userId,
        createdAt: now,
      });
    }
    await this.allocations.updateStatus(
      t.requestId,
      t.allocationId,
      "RELEASED",
      alloc.version,
    );
    await this.requests.updateStatus(
      t.requestId,
      newStatus,
      newAllocated,
      req.fulfilledQuantity,
      req.version,
    );
    await this.tasks.appendEvent(
      taskId,
      "RETURN_VERIFIED",
      principal.userId,
      now,
      {
        ...v,
      },
    );
    await this.audit.append({
      eventId: randomUUID(),
      entityType: "TASK",
      entityId: taskId,
      actorUserId: principal.userId,
      action: "TASK_RETURN_VERIFIED",
      outcome: "SUCCESS",
      createdAt: now,
    });
    return {
      taskId,
      status: "RETURNED",
      returnVerifiedAt: now,
    };
  }
}
