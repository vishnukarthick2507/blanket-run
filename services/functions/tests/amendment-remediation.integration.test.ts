import { describe, expect, it, vi } from "vitest";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, UpdateCommand } from "@aws-sdk/lib-dynamodb";

import { RequestRepository } from "../src/repositories/requests.js";
import { AllocationRepository } from "../src/repositories/allocations.js";
import { TaskRepository } from "../src/repositories/tasks.js";
import { InventoryRepository } from "../src/repositories/inventory.js";
import { AuditRepository } from "../src/repositories/audit.js";
import { MembershipRepository } from "../src/repositories/memberships.js";
import { IdempotencyRepository } from "../src/repositories/idempotency.js";
import { NotificationRepository } from "../src/repositories/notifications.js";
import { WorkflowRepository } from "../src/repositories/workflows.js";
import { PendingReturnRepository } from "../src/repositories/pending-returns.js";
import { OutboxRepository } from "../src/repositories/outbox.js";
import { ResourceAuthorizer } from "../src/lib/authorization.js";
import { NotificationService } from "../src/services/notifications.js";
import { RequestService } from "../src/services/requests.js";
import { AllocationService } from "../src/services/allocations.js";
import { TaskService } from "../src/services/tasks.js";
import type { Principal } from "../src/lib/auth.js";

const ENDPOINT = process.env.DYNAMODB_ENDPOINT ?? "http://localhost:8000";
const TABLE_NAME = process.env.TABLE_NAME ?? "BlanketRun";
const AWS_REGION = process.env.AWS_REGION ?? "ap-south-1";

let sequence = 0;
function uid(prefix: string): string {
  sequence += 1;
  return `${prefix}-${Date.now()}-${sequence}-${Math.random()
    .toString(36)
    .slice(2, 7)}`;
}

function createClient(): DynamoDBDocumentClient {
  return DynamoDBDocumentClient.from(
    new DynamoDBClient({
      region: AWS_REGION,
      endpoint: ENDPOINT,
      credentials: {
        accessKeyId: process.env.AWS_ACCESS_KEY_ID ?? "test",
        secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY ?? "test",
      },
    }),
    { marshallOptions: { removeUndefinedValues: true } },
  );
}

function makeEnv() {
  const client = createClient();
  const memberships = new MembershipRepository(client, TABLE_NAME);
  const authorizer = new ResourceAuthorizer(memberships);
  const requests = new RequestRepository(client, TABLE_NAME);
  const allocations = new AllocationRepository(client, TABLE_NAME);
  const tasks = new TaskRepository(client, TABLE_NAME);
  const inventory = new InventoryRepository(client, TABLE_NAME);
  const audit = new AuditRepository(client, TABLE_NAME);
  const idempotency = new IdempotencyRepository(client, TABLE_NAME);
  const notificationsRepo = new NotificationRepository(client, TABLE_NAME);
  const workflow = new WorkflowRepository(client, TABLE_NAME);
  const pendingReturns = new PendingReturnRepository(client, TABLE_NAME);
  const outbox = new OutboxRepository(client, TABLE_NAME);
  const notifications = new NotificationService(
    notificationsRepo,
    memberships,
    undefined,
    AWS_REGION,
  );
  const requestService = new RequestService(
    requests,
    authorizer,
    audit,
    allocations,
    tasks,
    inventory,
    notifications,
    workflow,
    outbox,
    pendingReturns,
  );
  const allocationService = new AllocationService(
    allocations,
    inventory,
    requests,
    tasks,
    audit,
    authorizer,
    idempotency,
    workflow,
  );
  const taskService = new TaskService(
    tasks,
    allocations,
    inventory,
    requests,
    audit,
    authorizer,
    workflow,
  );
  return {
    client,
    memberships,
    authorizer,
    requests,
    allocations,
    tasks,
    inventory,
    audit,
    idempotency,
    workflow,
    pendingReturns,
    outbox,
    notifications,
    requestService,
    allocationService,
    taskService,
  };
}

type Env = ReturnType<typeof makeEnv>;

function principal(
  userId: string,
  role: string,
  extra: Partial<Principal> = {},
): Principal {
  return { userId, role, groups: [], tokenUse: "id", ...extra };
}

async function addMembership(
  env: Env,
  userId: string,
  orgId: string,
  role: string,
  extra: Record<string, unknown> = {},
  status = "ACTIVE",
): Promise<void> {
  const now = new Date().toISOString();
  await env.memberships.put({
    userId,
    orgId,
    role: role as any,
    status: status as any,
    createdAt: now,
    updatedAt: now,
    version: 1,
    ...extra,
  } as any);
}

async function seedStock(
  env: Env,
  centreId: string,
  quantity: number,
  itemType = "BLANKET",
  condition = "GOOD",
): Promise<void> {
  await env.inventory.ensureBalance(centreId, itemType, condition);
  const bal = (await env.inventory.getBalance(centreId, itemType, condition))!;
  if (quantity !== 0) {
    await env.inventory.adjustAvailable(
      centreId,
      itemType,
      condition,
      quantity,
      bal.version,
    );
  }
}

async function balanceOf(env: Env, centreId: string, condition = "GOOD") {
  return (await env.inventory.getBalance(centreId, "BLANKET", condition))!;
}

interface Scenario {
  shelterOrgId: string;
  centreId: string;
  shelterUser: Principal;
  centreUser: Principal;
  ngoUser: Principal;
  requestId: string;
  allocationId: string;
  taskId: string;
}

async function setupPendingAmendment(
  env: Env,
  opts: { initialStock?: number; quantity?: number; requested?: number } = {},
): Promise<Scenario> {
  const initialStock = opts.initialStock ?? 100;
  const quantity = opts.quantity ?? 40;
  const requested = opts.requested ?? 25;
  const shelterOrgId = uid("shelter");
  const centreId = uid("centre");
  const shelterUserId = uid("shelter-user");
  const centreUserId = uid("centre-user");
  const ngoUserId = uid("ngo-user");
  await addMembership(env, shelterUserId, shelterOrgId, "SHELTER_STAFF", {
    shelterId: shelterOrgId,
  });
  await addMembership(env, centreUserId, `org-${centreId}`, "CENTRE_STAFF", {
    centreId,
  });
  await addMembership(env, ngoUserId, shelterOrgId, "NGO_ADMIN");
  await seedStock(env, centreId, initialStock);

  const shelterUser = principal(shelterUserId, "SHELTER_STAFF");
  const centreUser = principal(centreUserId, "CENTRE_STAFF");
  const ngoUser = principal(ngoUserId, "NGO_ADMIN");

  const req = await env.requestService.create(shelterUser, shelterOrgId, {
    itemType: "BLANKET",
    quantity,
    urgency: "HIGH",
    deliveryArea: "North Zone",
  });
  await env.requestService.approve(ngoUser, req.requestId);
  const alloc = await env.allocationService.create(centreUser, req.requestId, {
    centreId,
    itemType: "BLANKET",
    condition: "GOOD",
    quantity,
  });
  // Move task to IN_TRANSIT directly in the repository for this workflow test.
  const t1 = (await env.tasks.get(alloc.taskId))!;
  await env.tasks.updateStatus(alloc.taskId, "PICKED_UP", t1.version, {
    volunteerUserId: "volunteer-1",
  });
  const t2 = (await env.tasks.get(alloc.taskId))!;
  await env.tasks.updateStatus(alloc.taskId, "IN_TRANSIT", t2.version);

  await env.requestService.amend(shelterUser, req.requestId, {
    quantity: requested,
    reason: "Shelter capacity reduced while delivery is in transit",
  });

  return {
    shelterOrgId,
    centreId,
    shelterUser,
    centreUser,
    ngoUser,
    requestId: req.requestId,
    allocationId: alloc.allocationId,
    taskId: alloc.taskId,
  };
}

async function setupApprovedRequest(
  env: Env,
  opts: { shelterOrgId?: string; quantity?: number } = {},
) {
  const shelterOrgId = opts.shelterOrgId ?? uid("shelter");
  const shelterUserId = uid("shelter-user");
  const ngoUserId = uid("ngo-user");
  await addMembership(env, shelterUserId, shelterOrgId, "SHELTER_STAFF", {
    shelterId: shelterOrgId,
  });
  await addMembership(env, ngoUserId, shelterOrgId, "NGO_ADMIN");
  const shelterUser = principal(shelterUserId, "SHELTER_STAFF");
  const ngoUser = principal(ngoUserId, "NGO_ADMIN");
  const req = await env.requestService.create(shelterUser, shelterOrgId, {
    itemType: "BLANKET",
    quantity: opts.quantity ?? 20,
    urgency: "NORMAL",
    deliveryArea: "Central Zone",
  });
  await env.requestService.approve(ngoUser, req.requestId);
  return { shelterOrgId, shelterUser, ngoUser, requestId: req.requestId };
}

describe("Remediation — organisation and centre authorisation", () => {
  it("denies cross-NGO request access for get, approve, reject, amend, list and resolve", async () => {
    const env = makeEnv();
    const scenario = await setupPendingAmendment(env);

    // NGO B administrator belongs to a different organisation.
    const otherNgoOrg = uid("other-ngo");
    const otherNgoUserId = uid("other-ngo-user");
    await addMembership(env, otherNgoUserId, otherNgoOrg, "NGO_ADMIN");
    const otherNgo = principal(otherNgoUserId, "NGO_ADMIN");

    await expect(
      env.requestService.get(otherNgo, scenario.requestId),
    ).rejects.toMatchObject({ statusCode: 403 });
    await expect(
      env.requestService.approve(otherNgo, scenario.requestId),
    ).rejects.toMatchObject({ statusCode: 403 });
    await expect(
      env.requestService.reject(otherNgo, scenario.requestId, {
        reason: "cross tenant",
      }),
    ).rejects.toMatchObject({ statusCode: 403 });
    await expect(
      env.requestService.amend(otherNgo, scenario.requestId, { quantity: 10 }),
    ).rejects.toMatchObject({ statusCode: 403 });
    await expect(
      env.requestService.resolveAmendment(otherNgo, scenario.requestId, {
        decision: "CONTINUE_ORIGINAL",
      }),
    ).rejects.toMatchObject({ statusCode: 403 });
    await expect(
      env.requestService.listByShelter(otherNgo, scenario.shelterOrgId),
    ).rejects.toMatchObject({ statusCode: 403 });

    const list = await env.requestService.listByStatus(otherNgo, "ALL");
    expect(list.some((r) => r.requestId === scenario.requestId)).toBe(false);

    // The owning NGO administrator is still allowed.
    const allowed = await env.requestService.get(
      scenario.ngoUser,
      scenario.requestId,
    );
    expect(allowed.requestId).toBe(scenario.requestId);
  }, 30000);

  it("denies unrelated centre staff and revoked centre membership in resolveAmendment", async () => {
    const env = makeEnv();
    const scenario = await setupPendingAmendment(env);

    const otherCentreId = uid("other-centre");
    const otherCentreUserId = uid("other-centre-user");
    await addMembership(
      env,
      otherCentreUserId,
      `org-${otherCentreId}`,
      "CENTRE_STAFF",
      { centreId: otherCentreId },
    );
    const otherCentre = principal(otherCentreUserId, "CENTRE_STAFF");

    await expect(
      env.requestService.resolveAmendment(otherCentre, scenario.requestId, {
        decision: "RETURN_EXCESS",
      }),
    ).rejects.toMatchObject({ statusCode: 403 });

    // Revoked membership for the correct centre must also be denied.
    const revokedUserId = uid("revoked-centre-user");
    await addMembership(
      env,
      revokedUserId,
      `org-${scenario.centreId}`,
      "CENTRE_STAFF",
      { centreId: scenario.centreId },
      "REVOKED",
    );
    const revoked = principal(revokedUserId, "CENTRE_STAFF");
    await expect(
      env.requestService.resolveAmendment(revoked, scenario.requestId, {
        decision: "RETURN_EXCESS",
      }),
    ).rejects.toMatchObject({ statusCode: 403 });

    // Authorised active centre staff can resolve.
    const resolved = await env.requestService.resolveAmendment(
      scenario.centreUser,
      scenario.requestId,
      { decision: "RETURN_EXCESS", notes: "Centre will receive excess" },
    );
    expect(resolved.decision).toBe("RETURN_EXCESS");
  });

  it("denies cross-centre cancellation and revoked memberships", async () => {
    const env = makeEnv();
    const scenario = await setupPendingAmendment(env);
    // A fresh OPEN allocation to test cancellation authorisation.
    const centreId2 = uid("centre");
    const staffId2 = uid("staff");
    const otherStaffId = uid("other-staff");
    await addMembership(env, staffId2, `org-${centreId2}`, "CENTRE_STAFF", {
      centreId: centreId2,
    });
    await seedStock(env, centreId2, 50);
    const staff2 = principal(staffId2, "CENTRE_STAFF");
    const req = await env.requestService.create(
      scenario.shelterUser,
      scenario.shelterOrgId,
      { itemType: "BLANKET", quantity: 20, urgency: "NORMAL" },
    );
    await env.requestService.approve(scenario.ngoUser, req.requestId);
    const alloc = await env.allocationService.create(staff2, req.requestId, {
      centreId: centreId2,
      itemType: "BLANKET",
      condition: "GOOD",
      quantity: 20,
    });

    // Unrelated centre staff and revoked centre staff are denied.
    const unrelated = uid("unrelated-staff");
    await addMembership(env, unrelated, `org-${uid("c")}`, "CENTRE_STAFF", {
      centreId: uid("unrelated-centre"),
    });
    await expect(
      env.allocationService.cancelAllocation(
        principal(unrelated, "CENTRE_STAFF"),
        req.requestId,
        alloc.allocationId,
        "not mine",
      ),
    ).rejects.toMatchObject({ statusCode: 403 });

    const revoked = uid("revoked-staff");
    await addMembership(
      env,
      revoked,
      `org-${centreId2}`,
      "CENTRE_STAFF",
      { centreId: centreId2 },
      "REVOKED",
    );
    await expect(
      env.allocationService.cancelAllocation(
        principal(revoked, "CENTRE_STAFF"),
        req.requestId,
        alloc.allocationId,
        "revoked",
      ),
    ).rejects.toMatchObject({ statusCode: 403 });

    // Authorised centre staff can cancel.
    const cancelled = await env.allocationService.cancelAllocation(
      staff2,
      req.requestId,
      alloc.allocationId,
      "No longer needed",
    );
    expect(cancelled.status).toBe("RELEASED");
  });
});

describe("Remediation — mid-route amendment decisions", () => {
  it("CONTINUE_ORIGINAL keeps the request quantity, task quantity and stock unchanged", async () => {
    const env = makeEnv();
    const s = await setupPendingAmendment(env);
    const beforeTask = (await env.tasks.get(s.taskId))!;
    const beforeBal = await balanceOf(env, s.centreId);

    const res = await env.requestService.resolveAmendment(
      s.ngoUser,
      s.requestId,
      { decision: "CONTINUE_ORIGINAL", notes: "Deliver the full amount" },
    );

    expect(res.decision).toBe("CONTINUE_ORIGINAL");
    const req = (await env.requests.get(s.requestId))!;
    expect(req.quantity).toBe(40);
    expect(req.allocatedQuantity).toBe(40);
    expect(req.pendingAmendment?.status).toBe("REJECTED_CONTINUE");
    const task = (await env.tasks.get(s.taskId))!;
    expect(task.expectedQuantity).toBe(beforeTask.expectedQuantity);
    expect(task.status).toBe("IN_TRANSIT");
    const pending = await env.pendingReturns.listByRequest(s.requestId);
    expect(pending).toHaveLength(0);
    const bal = await balanceOf(env, s.centreId);
    expect(bal.availableQty).toBe(beforeBal.availableQty);
    expect(bal.reservedQty).toBe(beforeBal.reservedQty);
  });

  it("RETURN_EXCESS reduces request and task, holds excess as pending return, and moves stock only after verification", async () => {
    const env = makeEnv();
    const s = await setupPendingAmendment(env);
    const beforeBal = await balanceOf(env, s.centreId);
    expect(beforeBal.availableQty).toBe(60);
    expect(beforeBal.reservedQty).toBe(40);

    const res = await env.requestService.resolveAmendment(
      s.ngoUser,
      s.requestId,
      { decision: "RETURN_EXCESS", notes: "Return 15 to centre" },
    );
    expect(res.decision).toBe("RETURN_EXCESS");
    expect(res.pendingReturns).toHaveLength(1);
    const pending = res.pendingReturns[0]!;
    expect(pending.quantity).toBe(15);
    expect(pending.status).toBe("PENDING_RETURN");

    let req = (await env.requests.get(s.requestId))!;
    expect(req.quantity).toBe(25);
    expect(req.allocatedQuantity).toBe(25);
    expect(req.status).toBe("FULLY_ALLOCATED");
    expect(req.pendingAmendment?.status).toBe("APPROVED_RETURN");
    let task = (await env.tasks.get(s.taskId))!;
    expect(task.expectedQuantity).toBe(25);
    expect(task.status).toBe("IN_TRANSIT");

    // Stock has NOT moved yet: the excess is still reserved.
    let bal = await balanceOf(env, s.centreId);
    expect(bal.availableQty).toBe(60);
    expect(bal.reservedQty).toBe(40);

    // Unrelated centre staff cannot verify the pending return.
    const foreignStaffId = uid("foreign-staff");
    const foreignCentre = uid("foreign-centre");
    await addMembership(
      env,
      foreignStaffId,
      `org-${foreignCentre}`,
      "CENTRE_STAFF",
      {
        centreId: foreignCentre,
      },
    );
    await expect(
      env.requestService.verifyPendingReturn(
        principal(foreignStaffId, "CENTRE_STAFF"),
        s.requestId,
        pending.returnId,
        {
          receivedQuantity: 15,
          usableQuantity: 15,
          damagedQuantity: 0,
          missingQuantity: 0,
        },
      ),
    ).rejects.toMatchObject({ statusCode: 403 });

    // Centre staff verify physical receipt; only now does reserved move.
    const verified = await env.requestService.verifyPendingReturn(
      s.centreUser,
      s.requestId,
      pending.returnId,
      {
        receivedQuantity: 15,
        usableQuantity: 15,
        damagedQuantity: 0,
        missingQuantity: 0,
        notes: "All 15 items received in good condition",
      },
    );
    expect(verified.status).toBe("VERIFIED");
    bal = await balanceOf(env, s.centreId);
    expect(bal.availableQty).toBe(75);
    expect(bal.reservedQty).toBe(25);
    expect(bal.availableQty + bal.reservedQty + bal.deliveredQty).toBe(100);

    // Duplicate verification is a conflict and does not move stock twice.
    await expect(
      env.requestService.verifyPendingReturn(
        s.centreUser,
        s.requestId,
        pending.returnId,
        {
          receivedQuantity: 15,
          usableQuantity: 15,
          damagedQuantity: 0,
          missingQuantity: 0,
        },
      ),
    ).rejects.toMatchObject({ statusCode: 409 });
    bal = await balanceOf(env, s.centreId);
    expect(bal.availableQty).toBe(75);
    expect(bal.reservedQty).toBe(25);

    // Audit and pending return status persisted.
    const audits = await env.audit.listByEntity("REQUEST", s.requestId);
    expect(audits.some((a) => a.action === "REQUEST_AMENDMENT_RESOLVED")).toBe(
      true,
    );
    expect(audits.some((a) => a.action === "AMENDMENT_RETURN_VERIFIED")).toBe(
      true,
    );
    const stored = await env.pendingReturns.get(s.requestId, pending.returnId);
    expect(stored?.status).toBe("VERIFIED");
    expect(stored?.usableQuantity).toBe(15);
    task = (await env.tasks.get(s.taskId))!;
    expect(task.expectedQuantity).toBe(25);
  });

  it("APPROVE_AMENDMENT applies the reduced quantity and records pending return for the excess", async () => {
    const env = makeEnv();
    const s = await setupPendingAmendment(env);

    const res = await env.requestService.resolveAmendment(
      s.ngoUser,
      s.requestId,
      { decision: "APPROVE_AMENDMENT", notes: "Approve the reduced plan" },
    );
    expect(res.decision).toBe("APPROVE_AMENDMENT");
    const req = (await env.requests.get(s.requestId))!;
    expect(req.quantity).toBe(25);
    expect(req.allocatedQuantity).toBe(25);
    expect(req.pendingAmendment?.status).toBe("APPROVED_PLAN");
    const task = (await env.tasks.get(s.taskId))!;
    expect(task.expectedQuantity).toBe(25);
    const pending = await env.pendingReturns.listByRequest(s.requestId);
    expect(pending).toHaveLength(1);
    expect(pending[0]!.quantity).toBe(15);
    expect(pending[0]!.status).toBe("PENDING_RETURN");
    const bal = await balanceOf(env, s.centreId);
    expect(bal.availableQty).toBe(60);
    expect(bal.reservedQty).toBe(40);
  });

  it("REASSIGN_EXCESS reserves stock at the centre for the target request before changing assignment", async () => {
    const env = makeEnv();
    const s = await setupPendingAmendment(env);
    const target = await setupApprovedRequest(env, { quantity: 20 });

    const res = await env.requestService.resolveAmendment(
      s.centreUser,
      s.requestId,
      {
        decision: "REASSIGN_EXCESS",
        targetRequestId: target.requestId,
        notes: "Reassign excess to second shelter",
      },
    );
    expect(res.decision).toBe("REASSIGN_EXCESS");

    const req = (await env.requests.get(s.requestId))!;
    expect(req.quantity).toBe(25);
    expect(req.allocatedQuantity).toBe(25);
    expect(req.pendingAmendment?.status).toBe("APPROVED_REASSIGN");

    const targetReq = (await env.requests.get(target.requestId))!;
    expect(targetReq.allocatedQuantity).toBe(15);
    expect(targetReq.status).toBe("PARTIALLY_ALLOCATED");

    // Target allocation and OPEN task were created at the same centre.
    const targetAllocs = await env.requests.listAllocations(target.requestId);
    expect(targetAllocs).toHaveLength(1);
    const targetAlloc = targetAllocs[0]!;
    expect(targetAlloc.centreId).toBe(s.centreId);
    expect(targetAlloc.quantity).toBe(15);
    expect(targetAlloc.status).toBe("RESERVED");
    const targetTask = await env.tasks.get(targetAlloc.taskId);
    expect(targetTask?.status).toBe("OPEN");
    expect(targetTask?.expectedQuantity).toBe(15);
    expect(targetTask?.shelterOrgId).toBe(target.shelterOrgId);

    // Original task reduced; pending return still holds the excess reserved.
    const task = (await env.tasks.get(s.taskId))!;
    expect(task.expectedQuantity).toBe(25);
    let bal = await balanceOf(env, s.centreId);
    // 100 initial - 40 reserved - 15 newly reserved = 45 available, 55 reserved.
    expect(bal.availableQty).toBe(45);
    expect(bal.reservedQty).toBe(55);
    expect(bal.availableQty + bal.reservedQty + bal.deliveredQty).toBe(100);

    // Verify physical return of the excess; total inventory is conserved.
    const pending = await env.pendingReturns.listByRequest(s.requestId);
    expect(pending).toHaveLength(1);
    await env.requestService.verifyPendingReturn(
      s.centreUser,
      s.requestId,
      pending[0]!.returnId,
      {
        receivedQuantity: 15,
        usableQuantity: 15,
        damagedQuantity: 0,
        missingQuantity: 0,
        notes: "Excess returned to centre",
      },
    );
    bal = await balanceOf(env, s.centreId);
    expect(bal.availableQty).toBe(60);
    expect(bal.reservedQty).toBe(40);
    expect(bal.availableQty + bal.reservedQty + bal.deliveredQty).toBe(100);
  });

  it("REASSIGN_EXCESS refuses to oversubscribe inventory and rolls back completely", async () => {
    const env = makeEnv();
    const s = await setupPendingAmendment(env, { initialStock: 40 });
    const target = await setupApprovedRequest(env, { quantity: 20 });
    // Available stock is zero after the original 40 reservation.
    const before = await balanceOf(env, s.centreId);
    expect(before.availableQty).toBe(0);
    expect(before.reservedQty).toBe(40);

    await expect(
      env.requestService.resolveAmendment(s.centreUser, s.requestId, {
        decision: "REASSIGN_EXCESS",
        targetRequestId: target.requestId,
      }),
    ).rejects.toMatchObject({ statusCode: 409 });

    const req = (await env.requests.get(s.requestId))!;
    expect(req.quantity).toBe(40);
    expect(req.allocatedQuantity).toBe(40);
    expect(req.pendingAmendment?.status).toBe("PENDING_APPROVAL");
    const targetReq = (await env.requests.get(target.requestId))!;
    expect(targetReq.allocatedQuantity).toBe(0);
    expect(await env.requests.listAllocations(target.requestId)).toHaveLength(
      0,
    );
    expect(await env.pendingReturns.listByRequest(s.requestId)).toHaveLength(0);
    const task = (await env.tasks.get(s.taskId))!;
    expect(task.expectedQuantity).toBe(40);
    const after = await balanceOf(env, s.centreId);
    expect(after.availableQty).toBe(0);
    expect(after.reservedQty).toBe(40);
    const audits = await env.audit.listByEntity("REQUEST", s.requestId);
    expect(audits.some((a) => a.action === "REQUEST_AMENDMENT_RESOLVED")).toBe(
      false,
    );
  });
});

describe("Remediation — concurrency, idempotency and partial failures", () => {
  it("rejects a duplicate amendment submission while one is pending", async () => {
    const env = makeEnv();
    const s = await setupPendingAmendment(env);
    const before = (await env.requests.get(s.requestId))!;

    await expect(
      env.requestService.amend(s.shelterUser, s.requestId, { quantity: 10 }),
    ).rejects.toMatchObject({ statusCode: 409 });

    const after = (await env.requests.get(s.requestId))!;
    expect(after.version).toBe(before.version);
    expect(after.pendingAmendment?.requestedQuantity).toBe(25);
  });

  it("allows only one of two concurrent amendment resolutions", async () => {
    const env = makeEnv();
    const s = await setupPendingAmendment(env);

    const results = await Promise.allSettled([
      env.requestService.resolveAmendment(s.ngoUser, s.requestId, {
        decision: "RETURN_EXCESS",
      }),
      env.requestService.resolveAmendment(s.ngoUser, s.requestId, {
        decision: "RETURN_EXCESS",
      }),
    ]);
    const fulfilled = results.filter((r) => r.status === "fulfilled");
    const rejected = results.filter((r) => r.status === "rejected");
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect((rejected[0] as PromiseRejectedResult).reason).toMatchObject({
      statusCode: 409,
    });

    const req = (await env.requests.get(s.requestId))!;
    expect(req.quantity).toBe(25);
    expect(req.allocatedQuantity).toBe(25);
    const task = (await env.tasks.get(s.taskId))!;
    expect(task.expectedQuantity).toBe(25);
    expect(await env.pendingReturns.listByRequest(s.requestId)).toHaveLength(1);
    const bal = await balanceOf(env, s.centreId);
    expect(bal.availableQty).toBe(60);
    expect(bal.reservedQty).toBe(40);
    const audits = await env.audit.listByEntity("REQUEST", s.requestId);
    expect(
      audits.filter((a) => a.action === "REQUEST_AMENDMENT_RESOLVED"),
    ).toHaveLength(1);
  });

  it("allows only one of two concurrent allocation releases and releases stock once", async () => {
    const env = makeEnv();
    const s = await setupPendingAmendment(env, { quantity: 40 });
    // Base scenario has pending amendment; use a fresh approved request/alloc.
    const shelterOrgId = uid("shelter");
    const centreId = uid("centre");
    const shelterUserId = uid("shelter-user");
    const centreUserId = uid("centre-user");
    const ngoUserId = uid("ngo-user");
    await addMembership(env, shelterUserId, shelterOrgId, "SHELTER_STAFF", {
      shelterId: shelterOrgId,
    });
    await addMembership(env, centreUserId, `org-${centreId}`, "CENTRE_STAFF", {
      centreId,
    });
    await addMembership(env, ngoUserId, shelterOrgId, "NGO_ADMIN");
    await seedStock(env, centreId, 100);
    const shelterUser = principal(shelterUserId, "SHELTER_STAFF");
    const centreUser = principal(centreUserId, "CENTRE_STAFF");
    const ngoUser = principal(ngoUserId, "NGO_ADMIN");
    const req = await env.requestService.create(shelterUser, shelterOrgId, {
      itemType: "BLANKET",
      quantity: 20,
      urgency: "NORMAL",
    });
    await env.requestService.approve(ngoUser, req.requestId);
    const alloc = await env.allocationService.create(
      centreUser,
      req.requestId,
      {
        centreId,
        itemType: "BLANKET",
        condition: "GOOD",
        quantity: 20,
      },
    );
    expect((await balanceOf(env, centreId)).availableQty).toBe(80);
    expect((await balanceOf(env, centreId)).reservedQty).toBe(20);

    const results = await Promise.allSettled([
      env.allocationService.cancelAllocation(
        centreUser,
        req.requestId,
        alloc.allocationId,
        "First cancel",
      ),
      env.allocationService.cancelAllocation(
        centreUser,
        req.requestId,
        alloc.allocationId,
        "Second cancel",
      ),
    ]);
    const fulfilled = results.filter((r) => r.status === "fulfilled");
    const rejected = results.filter((r) => r.status === "rejected");
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect((rejected[0] as PromiseRejectedResult).reason).toMatchObject({
      statusCode: 409,
    });

    const bal = await balanceOf(env, centreId);
    expect(bal.availableQty).toBe(100);
    expect(bal.reservedQty).toBe(0);
    const storedAlloc = await env.allocations.get(
      req.requestId,
      alloc.allocationId,
    );
    expect(storedAlloc?.status).toBe("RELEASED");
    const storedTask = (await env.tasks.get(alloc.taskId))!;
    expect(storedTask.status).toBe("CANCELLED");
    const storedReq = (await env.requests.get(req.requestId))!;
    expect(storedReq.allocatedQuantity).toBe(0);
    expect(storedReq.status).toBe("APPROVED");
    const ledger = await env.inventory.listLedger(centreId);
    expect(ledger.filter((e) => e.type === "RELEASE")).toHaveLength(1);
    void s;
  });

  it("rolls back all related records when a release transaction fails mid-way", async () => {
    const env = makeEnv();
    const shelterOrgId = uid("shelter");
    const centreId = uid("centre");
    const shelterUserId = uid("shelter-user");
    const centreUserId = uid("centre-user");
    const ngoUserId = uid("ngo-user");
    await addMembership(env, shelterUserId, shelterOrgId, "SHELTER_STAFF", {
      shelterId: shelterOrgId,
    });
    await addMembership(env, centreUserId, `org-${centreId}`, "CENTRE_STAFF", {
      centreId,
    });
    await addMembership(env, ngoUserId, shelterOrgId, "NGO_ADMIN");
    await seedStock(env, centreId, 50);
    const shelterUser = principal(shelterUserId, "SHELTER_STAFF");
    const centreUser = principal(centreUserId, "CENTRE_STAFF");
    const ngoUser = principal(ngoUserId, "NGO_ADMIN");
    const req = await env.requestService.create(shelterUser, shelterOrgId, {
      itemType: "BLANKET",
      quantity: 10,
      urgency: "NORMAL",
    });
    await env.requestService.approve(ngoUser, req.requestId);
    const alloc = await env.allocationService.create(
      centreUser,
      req.requestId,
      {
        centreId,
        itemType: "BLANKET",
        condition: "GOOD",
        quantity: 10,
      },
    );
    // Force a conditional failure on the stock balance inside the release
    // transaction, after earlier transaction items would have changed state.
    await env.client.send(
      new UpdateCommand({
        TableName: TABLE_NAME,
        Key: { PK: `CENTRE#${centreId}`, SK: "STOCK#BLANKET#GOOD" },
        UpdateExpression: "SET reservedQty = :z",
        ExpressionAttributeValues: { ":z": 0 },
      }),
    );

    await expect(
      env.allocationService.cancelAllocation(
        centreUser,
        req.requestId,
        alloc.allocationId,
        "Should roll back",
      ),
    ).rejects.toMatchObject({ statusCode: 409 });

    const storedAlloc = await env.allocations.get(
      req.requestId,
      alloc.allocationId,
    );
    expect(storedAlloc?.status).toBe("RESERVED");
    const storedTask = (await env.tasks.get(alloc.taskId))!;
    expect(storedTask.status).toBe("OPEN");
    const storedReq = (await env.requests.get(req.requestId))!;
    expect(storedReq.allocatedQuantity).toBe(10);
    expect(storedReq.status).toBe("FULLY_ALLOCATED");
    const ledger = await env.inventory.listLedger(centreId);
    expect(ledger.filter((e) => e.type === "RELEASE")).toHaveLength(0);
    const audits = await env.audit.listByEntity(
      "ALLOCATION",
      alloc.allocationId,
    );
    expect(audits.some((a) => a.action === "ALLOCATION_CANCELLED")).toBe(false);
  });

  it("returns the same result on idempotent allocation retry and does not double reserve stock", async () => {
    const env = makeEnv();
    const target = await setupApprovedRequest(env, { quantity: 20 });
    const centreId = uid("centre");
    const centreUserId = uid("centre-user");
    await addMembership(env, centreUserId, `org-${centreId}`, "CENTRE_STAFF", {
      centreId,
    });
    await seedStock(env, centreId, 50);
    const centreUser = principal(centreUserId, "CENTRE_STAFF");
    // setupApprovedRequest created its own shelter/ngo; use its request.
    const payload = {
      centreId,
      itemType: "BLANKET",
      condition: "GOOD",
      quantity: 20,
    };
    const key = uid("idem");
    const first = await env.allocationService.create(
      centreUser,
      target.requestId,
      payload,
      key,
    );
    const second = await env.allocationService.create(
      centreUser,
      target.requestId,
      payload,
      key,
    );
    expect(second.idempotent).toBe(true);
    expect(second.allocationId).toBe(first.allocationId);
    expect(second.taskId).toBe(first.taskId);
    const bal = await balanceOf(env, centreId);
    expect(bal.availableQty).toBe(30);
    expect(bal.reservedQty).toBe(20);
    const ledger = await env.inventory.listLedger(centreId);
    expect(ledger.filter((e) => e.type === "RESERVATION")).toHaveLength(1);
  });

  it("can retry allocation creation with the same idempotency key after an initial failure", async () => {
    const env = makeEnv();
    const target = await setupApprovedRequest(env, { quantity: 20 });
    const centreId = uid("centre");
    const centreUserId = uid("centre-user");
    await addMembership(env, centreUserId, `org-${centreId}`, "CENTRE_STAFF", {
      centreId,
    });
    const centreUser = principal(centreUserId, "CENTRE_STAFF");
    const payload = {
      centreId,
      itemType: "BLANKET",
      condition: "GOOD",
      quantity: 20,
    };
    const key = uid("idem-retry");

    // No stock yet: the first attempt fails with a conflict and writes nothing.
    await expect(
      env.allocationService.create(centreUser, target.requestId, payload, key),
    ).rejects.toMatchObject({ statusCode: 409 });
    expect(await env.requests.listAllocations(target.requestId)).toHaveLength(
      0,
    );
    const storedReq = (await env.requests.get(target.requestId))!;
    expect(storedReq.allocatedQuantity).toBe(0);

    // Stock arrives. Retrying with the same key succeeds exactly once.
    await seedStock(env, centreId, 50);
    const created = await env.allocationService.create(
      centreUser,
      target.requestId,
      payload,
      key,
    );
    expect(created.status).toBe("RESERVED");
    const retried = await env.allocationService.create(
      centreUser,
      target.requestId,
      payload,
      key,
    );
    expect(retried.idempotent).toBe(true);
    expect(retried.allocationId).toBe(created.allocationId);
    const bal = await balanceOf(env, centreId);
    expect(bal.availableQty).toBe(30);
    expect(bal.reservedQty).toBe(20);
    const ledger = await env.inventory.listLedger(centreId);
    expect(ledger.filter((e) => e.type === "RESERVATION")).toHaveLength(1);
  });

  it("does not duplicate stock when notification delivery fails, and retries from the outbox", async () => {
    const env = makeEnv();
    const s = await setupPendingAmendment(env);

    const failingNotify = {
      notify: vi.fn().mockRejectedValue(new Error("SNS unavailable")),
    };
    const failingService = new RequestService(
      env.requests,
      env.authorizer,
      env.audit,
      env.allocations,
      env.tasks,
      env.inventory,
      failingNotify as any,
      env.workflow,
      env.outbox,
      env.pendingReturns,
    );
    const res = await failingService.resolveAmendment(s.ngoUser, s.requestId, {
      decision: "RETURN_EXCESS",
    });
    expect(res.decision).toBe("RETURN_EXCESS");
    const req = (await env.requests.get(s.requestId))!;
    expect(req.quantity).toBe(25);
    const bal = await balanceOf(env, s.centreId);
    expect(bal.availableQty).toBe(60);
    expect(bal.reservedQty).toBe(40);

    // The notification record stays pending for a safe retry.
    const pending = await env.outbox.listPending();
    const record = pending.find((p) => p.entityId === s.requestId);
    expect(record).toBeDefined();
    expect(record?.attempts).toBe(1);
    expect(record?.status).toBe("PENDING");

    // A later successful delivery marks it sent without repeating any stock movement.
    const deliver = vi.fn().mockResolvedValue(undefined);
    const result = await env.outbox.deliverPending(deliver);
    expect(result.sent).toBeGreaterThanOrEqual(1);
    expect(deliver).toHaveBeenCalled();
    const stillPending = await env.outbox.listPending();
    expect(stillPending.some((p) => p.entityId === s.requestId)).toBe(false);
    const balAfter = await balanceOf(env, s.centreId);
    expect(balAfter.availableQty).toBe(60);
    expect(balAfter.reservedQty).toBe(40);
    expect((await env.tasks.get(s.taskId))?.expectedQuantity).toBe(25);
  });
});

describe("Remediation — task receipt and return verification", () => {
  it("verifies a physical return atomically and rejects a second verification", async () => {
    const env = makeEnv();
    const shelterOrgId = uid("shelter");
    const centreId = uid("centre");
    const shelterUserId = uid("shelter-user");
    const centreUserId = uid("centre-user");
    const ngoUserId = uid("ngo-user");
    await addMembership(env, shelterUserId, shelterOrgId, "SHELTER_STAFF", {
      shelterId: shelterOrgId,
    });
    await addMembership(env, centreUserId, `org-${centreId}`, "CENTRE_STAFF", {
      centreId,
    });
    await addMembership(env, ngoUserId, shelterOrgId, "NGO_ADMIN");
    await seedStock(env, centreId, 100);
    const shelterUser = principal(shelterUserId, "SHELTER_STAFF");
    const centreUser = principal(centreUserId, "CENTRE_STAFF");
    const ngoUser = principal(ngoUserId, "NGO_ADMIN");
    const req = await env.requestService.create(shelterUser, shelterOrgId, {
      itemType: "BLANKET",
      quantity: 10,
      urgency: "NORMAL",
    });
    await env.requestService.approve(ngoUser, req.requestId);
    const alloc = await env.allocationService.create(
      centreUser,
      req.requestId,
      {
        centreId,
        itemType: "BLANKET",
        condition: "GOOD",
        quantity: 10,
      },
    );
    let task = (await env.tasks.get(alloc.taskId))!;
    await env.tasks.updateStatus(alloc.taskId, "RETURNED", task.version, {
      volunteerUserId: uid("vol"),
      notes: "Returning 10 to centre",
    });

    // Unrelated centre staff cannot verify.
    const otherCentre = uid("other-centre");
    const otherStaffId = uid("other-staff");
    await addMembership(
      env,
      otherStaffId,
      `org-${otherCentre}`,
      "CENTRE_STAFF",
      {
        centreId: otherCentre,
      },
    );
    await expect(
      env.taskService.returnVerify(
        principal(otherStaffId, "CENTRE_STAFF"),
        alloc.taskId,
        {
          receivedQuantity: 10,
          usableQuantity: 8,
          damagedQuantity: 2,
          missingQuantity: 0,
          notes: "2 damaged",
        },
      ),
    ).rejects.toMatchObject({ statusCode: 403 });

    const verified = await env.taskService.returnVerify(
      centreUser,
      alloc.taskId,
      {
        receivedQuantity: 10,
        usableQuantity: 8,
        damagedQuantity: 2,
        missingQuantity: 0,
        notes: "2 damaged blankets written off",
      },
    );
    expect(verified.status).toBe("RETURNED");
    const bal = await balanceOf(env, centreId);
    // 100 - 10 reserved; return puts 8 back available and writes off 2.
    expect(bal.availableQty).toBe(98);
    expect(bal.reservedQty).toBe(0);
    expect(bal.deliveredQty).toBe(0);
    expect(bal.availableQty + bal.reservedQty + bal.deliveredQty).toBe(98);
    const storedAlloc = await env.allocations.get(
      req.requestId,
      alloc.allocationId,
    );
    expect(storedAlloc?.status).toBe("RELEASED");
    const storedReq = (await env.requests.get(req.requestId))!;
    expect(storedReq.allocatedQuantity).toBe(0);
    expect(storedReq.status).toBe("APPROVED");
    const ledger = await env.inventory.listLedger(centreId);
    expect(ledger.filter((e) => e.type === "RETURN")).toHaveLength(1);
    expect(ledger.filter((e) => e.type === "WRITE_OFF")).toHaveLength(1);

    await expect(
      env.taskService.returnVerify(centreUser, alloc.taskId, {
        receivedQuantity: 10,
        usableQuantity: 8,
        damagedQuantity: 2,
        missingQuantity: 0,
        notes: "duplicate",
      }),
    ).rejects.toMatchObject({ statusCode: 409 });
    const balAfter = await balanceOf(env, centreId);
    expect(balAfter.availableQty).toBe(98);
    expect(balAfter.reservedQty).toBe(0);
    task = (await env.tasks.get(alloc.taskId))!;
    expect(task.returnVerifiedAt).toBeDefined();
  });
});
