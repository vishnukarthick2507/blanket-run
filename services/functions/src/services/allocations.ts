import { AllocationCreateSchema } from "@blanket-run/shared";
import { AllocationRepository } from "../repositories/allocations.js";
import { InventoryRepository } from "../repositories/inventory.js";
import { RequestRepository } from "../repositories/requests.js";
import { TaskRepository } from "../repositories/tasks.js";
import { AuditRepository } from "../repositories/audit.js";
import type { IdempotencyRepository } from "../repositories/idempotency.js";
import {
  NotFoundError,
  ValidationError,
  ConflictError,
} from "../lib/errors.js";
import type { Principal } from "../lib/auth.js";
import type { ResourceAuthorizer } from "../lib/authorization.js";
import {
  WorkflowRepository,
  auditPutItem,
  balanceUpdateItem,
  ledgerPutItem,
  putItem,
  type TransactItem,
} from "../repositories/workflows.js";
import { buildRequestUpdateItem } from "../repositories/requests.js";
import {
  taskUpdateItem,
  allocationUpdateItem,
} from "../repositories/workflows.js";
import { randomUUID } from "node:crypto";

export class AllocationService {
  constructor(
    private allocations: AllocationRepository,
    private inventory: InventoryRepository,
    private requests: RequestRepository,
    private tasks: TaskRepository,
    private audit: AuditRepository,
    private authorizer: ResourceAuthorizer,
    private idempotency?: IdempotencyRepository,
    private workflow?: WorkflowRepository,
  ) {}

  private txAvailable(): boolean {
    return Boolean(this.workflow && this.audit);
  }

  private async authorizeAllocationActor(
    principal: Principal,
    centreId: string,
    shelterOrgId?: string,
  ): Promise<void> {
    if (principal.role === "NGO_ADMIN") {
      await this.authorizer.requireNgoAdmin(principal, shelterOrgId);
      return;
    }
    await this.authorizer.requireCentreStaff(principal, centreId);
  }

  async create(
    principal: Principal,
    requestId: string,
    input: unknown,
    idempotencyKey?: string,
  ) {
    const parsed = AllocationCreateSchema.safeParse(input);
    if (!parsed.success)
      throw new ValidationError(
        "Invalid allocation payload.",
        parsed.error.issues,
      );

    const requestHash = `${requestId}:${parsed.data.centreId}:${parsed.data.itemType}:${parsed.data.condition}:${parsed.data.quantity}`;
    if (idempotencyKey && this.idempotency) {
      const existing = await this.idempotency.get(
        "allocation:create",
        idempotencyKey,
      );
      if (existing) {
        if (existing.requestHash !== requestHash) {
          throw new ConflictError(
            "Idempotency key was already used for a different allocation request.",
          );
        }
        if (existing.status === "COMPLETED" && existing.resultRef) {
          const [allocationId = "", taskId = ""] =
            existing.resultRef.split(":");
          if (allocationId && taskId) {
            return {
              allocationId,
              taskId,
              status: "RESERVED",
              idempotent: true,
            };
          }
        }
        if (existing.status !== "COMPLETED") {
          throw new ConflictError(
            "An allocation with this idempotency key is already in progress.",
          );
        }
      }
    }

    const req = await this.requests.get(requestId);
    if (!req) throw new NotFoundError("Request not found.");
    await this.authorizeAllocationActor(
      principal,
      parsed.data.centreId,
      req.shelterOrgId,
    );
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

    const bal = await this.inventory.getBalance(centreId, itemType, condition);
    if (!bal || bal.availableQty < quantity) {
      throw new ConflictError("Insufficient available stock.");
    }

    const allocationId = randomUUID();
    const taskId = randomUUID();
    const now = new Date().toISOString();
    const newAllocated = req.allocatedQuantity + quantity;
    const newStatus = (
      newAllocated >= req.quantity ? "FULLY_ALLOCATED" : "PARTIALLY_ALLOCATED"
    ) as any;

    if (this.txAvailable() && this.workflow) {
      const workflow = this.workflow;
      const table = workflow.table;
      if (!this.audit) throw new Error("Audit repository is required.");
      const items: TransactItem[] = [
        balanceUpdateItem(
          table,
          centreId,
          itemType,
          condition,
          { available: -quantity, reserved: quantity },
          bal.version,
        ),
        putItem(
          table,
          {
            PK: `REQUEST#${requestId}`,
            SK: `ALLOCATION#${allocationId}`,
            entityType: "ALLOCATION",
            allocationId,
            requestId,
            centreId,
            itemType,
            condition,
            quantity,
            status: "RESERVED",
            taskId,
            createdAt: now,
            updatedAt: now,
            version: 1,
          },
          "attribute_not_exists(PK) AND attribute_not_exists(SK)",
        ),
        putItem(
          table,
          {
            PK: `TASK#${taskId}`,
            SK: "META",
            entityType: "TASK",
            GSI1PK: "TASK#STATUS#OPEN",
            GSI1SK: `${now}#${taskId}`,
            GSI2PK: `ORG#${req.shelterOrgId}`,
            GSI2SK: `TASK#OPEN#${now}#${taskId}`,
            taskId,
            allocationId,
            requestId,
            centreId,
            shelterOrgId: req.shelterOrgId,
            itemType,
            expectedQuantity: quantity,
            status: "OPEN",
            createdAt: now,
            updatedAt: now,
            version: 1,
          },
          "attribute_not_exists(PK) AND attribute_not_exists(SK)",
        ),
        buildRequestUpdateItem(
          table,
          requestId,
          {
            status: newStatus,
            allocatedQuantity: newAllocated,
            fulfilledQuantity: req.fulfilledQuantity,
          },
          req.version,
        ),
        ledgerPutItem(table, {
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
          sortKeySuffix: `ALLOC-RESERVE#${allocationId}`,
        }),
        auditPutItem(table, {
          eventId: randomUUID(),
          entityType: "ALLOCATION",
          entityId: allocationId,
          actorUserId: principal.userId,
          action: "ALLOCATION_CREATED",
          outcome: "SUCCESS",
          createdAt: now,
          details: { requestId, centreId, quantity },
        }),
      ];
      if (idempotencyKey && this.idempotency) {
        items.push(
          putItem(
            table,
            {
              PK: `IDEMPOTENCY#allocation:create#${idempotencyKey}`,
              SK: "RECORD",
              entityType: "IDEMPOTENCY",
              scope: "allocation:create",
              key: idempotencyKey,
              requestHash,
              resultRef: `${allocationId}:${taskId}`,
              createdAt: now,
              expiresAt: Math.floor(Date.now() / 1000) + 86400,
              status: "COMPLETED",
            },
            "attribute_not_exists(PK) AND attribute_not_exists(SK)",
          ),
        );
      }
      try {
        await workflow.transactWithRetry(
          async () => items,
          3,
          "Stock or request changed concurrently; allocation was not created.",
        );
      } catch (err) {
        if (
          err instanceof ConflictError &&
          idempotencyKey &&
          this.idempotency
        ) {
          const existing = await this.idempotency.get(
            "allocation:create",
            idempotencyKey,
          );
          if (existing?.status === "COMPLETED" && existing.resultRef) {
            if (existing.requestHash !== requestHash) {
              throw new ConflictError(
                "Idempotency key was already used for a different allocation request.",
              );
            }
            const [existingAllocationId = "", existingTaskId = ""] =
              existing.resultRef.split(":");
            if (existingAllocationId && existingTaskId) {
              return {
                allocationId: existingAllocationId,
                taskId: existingTaskId,
                status: "RESERVED",
                idempotent: true,
              };
            }
          }
        }
        throw err;
      }
      return { allocationId, taskId, status: "RESERVED" };
    }

    // Legacy non-transaction fallback (used by unit tests with simple mocks).
    try {
      await this.inventory.adjustAvailableAndReserved(
        centreId,
        itemType,
        condition,
        -quantity,
        quantity,
        bal.version,
      );
    } catch (err: any) {
      if (
        err?.name === "ConditionalCheckFailedException" ||
        err?.Code === "ConditionalCheckFailedException"
      ) {
        throw new ConflictError(
          "Stock balance changed concurrently or insufficient available stock.",
        );
      }
      throw err;
    }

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

    await this.requests.updateStatus(
      requestId,
      newStatus,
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

    if (idempotencyKey && this.idempotency) {
      await this.idempotency
        .put({
          scope: "allocation:create",
          key: idempotencyKey,
          requestHash,
          resultRef: `${allocationId}:${taskId}`,
          createdAt: now,
          expiresAt: Math.floor(Date.now() / 1000) + 86400,
          status: "COMPLETED",
        })
        .catch(() => {});
    }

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
    const req = await this.requests.get(requestId);
    await this.authorizeAllocationActor(
      principal,
      alloc.centreId,
      req?.shelterOrgId,
    );
    if (alloc.status === "RELEASED")
      throw new ConflictError("Allocation already released.");
    if (alloc.status === "DELIVERED")
      throw new ConflictError(
        "Cannot cancel a delivered allocation; use return workflow.",
      );
    const task = await this.tasks.get(alloc.taskId!);
    if (!task) throw new NotFoundError("Task not found.");
    if (task.status !== "OPEN" && task.status !== "CLAIMED") {
      throw new ConflictError(
        "Cannot cancel after pickup; use return workflow.",
      );
    }
    if (!req) throw new NotFoundError("Request not found.");

    const bal = await this.inventory.getBalance(
      alloc.centreId,
      alloc.itemType,
      alloc.condition,
    );
    if (!bal) throw new ConflictError("Stock balance not found.");
    if (bal.reservedQty < alloc.quantity) {
      throw new ConflictError(
        "Reserved stock is lower than the allocation quantity.",
      );
    }

    const newAllocated = Math.max(0, req.allocatedQuantity - alloc.quantity);
    const newStatus = (
      newAllocated >= req.quantity
        ? "FULLY_ALLOCATED"
        : newAllocated > 0
          ? "PARTIALLY_ALLOCATED"
          : "APPROVED"
    ) as any;
    const now = new Date().toISOString();

    if (this.txAvailable() && this.workflow) {
      const workflow = this.workflow;
      const table = workflow.table;
      if (!this.audit) throw new Error("Audit repository is required.");
      const items: TransactItem[] = [
        allocationUpdateItem(
          table,
          requestId,
          allocationId,
          { status: "RELEASED" },
          alloc.version,
        ),
        taskUpdateItem(
          table,
          task.taskId,
          { status: "CANCELLED", notes: reason },
          task.version,
        ),
        buildRequestUpdateItem(
          table,
          requestId,
          {
            allocatedQuantity: newAllocated,
            fulfilledQuantity: req.fulfilledQuantity,
            status: newStatus,
          },
          req.version,
        ),
        balanceUpdateItem(
          table,
          alloc.centreId,
          alloc.itemType,
          alloc.condition,
          { available: alloc.quantity, reserved: -alloc.quantity },
          bal.version,
        ),
        ledgerPutItem(table, {
          centreId: alloc.centreId,
          itemType: alloc.itemType,
          condition: alloc.condition,
          entryId: randomUUID(),
          type: "RELEASE",
          quantityDelta: alloc.quantity,
          reference: allocationId,
          note: reason,
          actorUserId: principal.userId,
          createdAt: now,
          sortKeySuffix: `ALLOC-RELEASE#${allocationId}`,
        }),
        auditPutItem(table, {
          eventId: randomUUID(),
          entityType: "ALLOCATION",
          entityId: allocationId,
          actorUserId: principal.userId,
          action: "ALLOCATION_CANCELLED",
          outcome: "SUCCESS",
          createdAt: now,
          details: { reason, requestId, quantity: alloc.quantity },
        }),
      ];
      await workflow.transactWithRetry(
        async () => items,
        3,
        "Allocation, task, request or stock changed concurrently; cancellation was not applied.",
      );
      return { allocationId, status: "RELEASED" };
    }

    // Legacy non-transaction fallback.
    await this.inventory.adjustAvailableAndReserved(
      alloc.centreId,
      alloc.itemType,
      alloc.condition,
      alloc.quantity,
      -alloc.quantity,
      bal.version,
    );
    await this.allocations.updateStatus(
      requestId,
      allocationId,
      "RELEASED",
      alloc.version,
    );
    await this.tasks.updateStatus(alloc.taskId!, "CANCELLED", task.version, {});
    await this.requests.updateStatus(
      requestId,
      newStatus,
      newAllocated,
      req.fulfilledQuantity,
      req.version,
    );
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
      createdAt: now,
    });
    await this.audit.append({
      eventId: randomUUID(),
      entityType: "ALLOCATION",
      entityId: allocationId,
      actorUserId: principal.userId,
      action: "ALLOCATION_CANCELLED",
      outcome: "SUCCESS",
      createdAt: now,
      details: { reason },
    });
    return { allocationId, status: "RELEASED" };
  }

  async cancelTask(principal: Principal, taskId: string, reason: string) {
    const task = await this.tasks.get(taskId);
    if (!task) throw new NotFoundError("Task not found.");
    return this.cancelAllocation(
      principal,
      task.requestId,
      task.allocationId,
      reason,
    );
  }
}
