import { describe, expect, it, vi } from "vitest";
import { RequestService } from "../src/services/requests.js";
import { AllocationService } from "../src/services/allocations.js";
import { ResourceAuthorizer } from "../src/lib/authorization.js";
import type { Principal } from "../src/lib/auth.js";

const shelterStaff: Principal = {
  userId: "shelter-user-1",
  email: "shelter@example.com",
  role: "SHELTER_STAFF",
  groups: [],
  tokenUse: "id",
};

const ngoAdmin: Principal = {
  userId: "ngo-user-1",
  email: "ngo@example.com",
  role: "NGO_ADMIN",
  groups: [],
  tokenUse: "id",
};

const centreStaff: Principal = {
  userId: "centre-user-1",
  email: "centre@example.com",
  role: "CENTRE_STAFF",
  groups: [],
  tokenUse: "id",
};

function makeAuthorizer() {
  return new ResourceAuthorizer({
    async listByUser(userId) {
      if (userId === "shelter-user-1") {
        return [
          {
            userId,
            orgId: "shelter-1",
            shelterId: "shelter-1",
            role: "SHELTER_STAFF",
            status: "ACTIVE",
          },
        ];
      }
      if (userId === "ngo-user-1") {
        return [
          {
            userId,
            orgId: "shelter-1",
            role: "NGO_ADMIN",
            status: "ACTIVE",
          },
          {
            userId,
            orgId: "ngo-1",
            role: "NGO_ADMIN",
            status: "ACTIVE",
          },
        ];
      }
      if (userId === "centre-user-1") {
        return [
          {
            userId,
            orgId: "centre-1",
            centreId: "centre-1",
            role: "CENTRE_STAFF",
            status: "ACTIVE",
          },
        ];
      }
      return [];
    },
  });
}

describe("RequestService & mid-route amendment workflow", () => {
  it("persists a shelter request and approves it", async () => {
    const store = new Map<string, any>();
    const reqRepo = {
      async create(r: any) {
        store.set(r.requestId, r);
      },
      async get(id: string) {
        return store.get(id) ?? null;
      },
      async updateStatus(
        id: string,
        status: any,
        aq: number,
        fq: number,
        v: number,
      ) {
        const cur = store.get(id);
        store.set(id, {
          ...cur,
          status,
          allocatedQuantity: aq,
          fulfilledQuantity: fq,
          version: v + 1,
        });
      },
      async listAllocations() {
        return [];
      },
    } as any;

    const svc = new RequestService(reqRepo, makeAuthorizer());
    const created = await svc.create(shelterStaff, undefined, {
      itemType: "BLANKET",
      quantity: 40,
      urgency: "HIGH",
      deliveryArea: "North Zone",
    });
    expect(created.status).toBe("SUBMITTED");
    expect(store.has(created.requestId)).toBe(true);

    const approved = await svc.approve(ngoAdmin, created.requestId);
    expect(approved.status).toBe("APPROVED");
  });

  it("requires explicit approval when reducing quantity while delivery is IN_TRANSIT", async () => {
    const req = {
      requestId: "req-1",
      shelterOrgId: "shelter-1",
      itemType: "BLANKET",
      quantity: 40,
      urgency: "HIGH",
      status: "FULLY_ALLOCATED",
      allocatedQuantity: 40,
      fulfilledQuantity: 0,
      version: 2,
    };
    const reqRepo = {
      async get() {
        return req;
      },
      async updateDetails(_id: string, updates: any) {
        Object.assign(req, updates, { version: req.version + 1 });
      },
      async listAllocations() {
        return [
          {
            allocationId: "alloc-1",
            taskId: "task-1",
            centreId: "centre-1",
            quantity: 40,
            status: "RESERVED",
          },
        ];
      },
    } as any;
    const taskRepo = {
      async get() {
        return {
          taskId: "task-1",
          centreId: "centre-1",
          volunteerUserId: "vol-1",
          status: "IN_TRANSIT",
          expectedQuantity: 40,
        };
      },
      appendEvent: vi.fn(),
    } as any;
    const audit = { append: vi.fn() } as any;
    const notifications = { notify: vi.fn() } as any;

    const svc = new RequestService(
      reqRepo,
      makeAuthorizer(),
      audit,
      undefined,
      taskRepo,
      undefined,
      notifications,
    );
    const res = await svc.amend(shelterStaff, "req-1", {
      quantity: 25,
      reason: "Shelter capacity reduced",
    });

    expect(res.amendmentStatus).toBe("PENDING_APPROVAL");
    expect((req as any).pendingAmendment.requestedQuantity).toBe(25);
    expect(notifications.notify).toHaveBeenCalledTimes(1);

    const resolved = await svc.resolveAmendment(ngoAdmin, "req-1", {
      decision: "RETURN_EXCESS",
      notes: "Volunteer to return 15 blankets to centre",
    });
    expect(resolved.decision).toBe("RETURN_EXCESS");
    expect((req as any).quantity).toBe(25);
    expect((req as any).pendingAmendment.status).toBe("APPROVED_RETURN");
    expect(taskRepo.appendEvent).toHaveBeenCalledWith(
      "task-1",
      "AMENDMENT_RETURN_EXCESS",
      "ngo-user-1",
      expect.any(String),
      expect.objectContaining({
        decision: "RETURN_EXCESS",
        requestedQuantity: 25,
      }),
    );
  });
});

describe("AllocationService idempotency & concurrency", () => {
  it("returns idempotent result when retried with the same Idempotency-Key", async () => {
    const idemStore = new Map<string, any>();
    const idempotency = {
      async get(scope: string, key: string) {
        return idemStore.get(`${scope}#${key}`) ?? null;
      },
      async put(rec: any) {
        idemStore.set(`${rec.scope}#${rec.key}`, rec);
      },
    } as any;
    const inventory = {
      async getBalance() {
        return { availableQty: 100, reservedQty: 0, version: 1 };
      },
      adjustAvailableAndReserved: vi.fn(),
      appendLedger: vi.fn(),
    } as any;
    const requests = {
      async get() {
        return {
          requestId: "req-1",
          shelterOrgId: "shelter-1",
          itemType: "BLANKET",
          quantity: 60,
          allocatedQuantity: 0,
          fulfilledQuantity: 0,
          status: "APPROVED",
          version: 1,
        };
      },
      updateStatus: vi.fn(),
    } as any;
    const allocations = { create: vi.fn() } as any;
    const tasks = { create: vi.fn() } as any;
    const audit = { append: vi.fn() } as any;

    const svc = new AllocationService(
      allocations,
      inventory,
      requests,
      tasks,
      audit,
      makeAuthorizer(),
      idempotency,
    );
    const first = await svc.create(
      centreStaff,
      "req-1",
      {
        centreId: "centre-1",
        itemType: "BLANKET",
        condition: "GOOD",
        quantity: 60,
      },
      "idem-key-1",
    );
    expect(first.status).toBe("RESERVED");
    expect(inventory.adjustAvailableAndReserved).toHaveBeenCalledTimes(1);

    const second = await svc.create(
      centreStaff,
      "req-1",
      {
        centreId: "centre-1",
        itemType: "BLANKET",
        condition: "GOOD",
        quantity: 60,
      },
      "idem-key-1",
    );
    expect(second.idempotent).toBe(true);
    expect(second.allocationId).toBe(first.allocationId);
    expect(inventory.adjustAvailableAndReserved).toHaveBeenCalledTimes(1);
  });
});
