import { beforeEach, describe, expect, it } from "vitest";
import { ApiError } from "@/lib/api/client";
import { createMockProvider } from "@/lib/data/mock";
import { DEMO_CENTRE, mockStore, type MockActor } from "@/lib/data/mock/store";
import type { Allocation, InventoryBalance, ShelterRequest } from "@/lib/types";

const donor: MockActor = {
  userId: "user-demo-donor",
  name: "Demo Donor — Asha Rao",
  role: "DONOR",
};
const centre: MockActor = {
  userId: "user-demo-centre",
  name: "Demo Centre Staff — Karthik Subramanian",
  role: "CENTRE_STAFF",
  orgId: "org-demo-chennai",
  centreId: DEMO_CENTRE.centreId,
  centreName: DEMO_CENTRE.name,
};
const shelter: MockActor = {
  userId: "user-demo-shelter",
  name: "Demo Shelter Staff — Meera Nair",
  role: "SHELTER_STAFF",
  orgId: "org-demo-hope",
  shelterId: "org-demo-hope",
  shelterName: "Demo Shelter — Hope Nights",
};
const volunteer: MockActor = {
  userId: "user-demo-volunteer",
  name: "Demo Volunteer — Ravi Kumar",
  role: "VOLUNTEER",
};
const volunteerTwo: MockActor = {
  userId: "user-demo-volunteer-2",
  name: "Demo Volunteer — Second Volunteer",
  role: "VOLUNTEER",
};
const admin: MockActor = {
  userId: "user-demo-admin",
  name: "Demo Platform Admin — Priya Menon",
  role: "PLATFORM_ADMIN",
};

function totalAvailable(balances: { availableQty: number }[]): number {
  return balances.reduce((sum, row) => sum + row.availableQty, 0);
}

function goodBlanket(balances: InventoryBalance[]): InventoryBalance {
  const row = balances.find(
    (item) => item.itemType === "BLANKET" && item.condition === "GOOD",
  );
  if (!row) throw new Error("Demo blanket stock row is missing.");
  return row;
}

describe("mock data provider business rules", () => {
  const provider = createMockProvider();

  beforeEach(() => {
    mockStore.resetForTests();
  });

  async function centreBalances() {
    mockStore.setActor(centre);
    return provider.getInventory(DEMO_CENTRE.centreId);
  }

  describe("donations, receipt and verification", () => {
    it("never increases inventory when a donor submits a pledge", async () => {
      const before = totalAvailable(await centreBalances());

      mockStore.setActor(donor);
      const pledge = await provider.createDonation(
        { itemType: "BLANKET", quantity: 12, condition: "NEW" },
        "idem-donation-1",
      );
      expect(pledge.status).toBe("PENDING_VERIFICATION");
      expect(pledge.verifiedQuantity).toBeUndefined();

      const after = totalAvailable(await centreBalances());
      expect(after).toBe(before);
    });

    it("replays an idempotency key without creating a duplicate donation", async () => {
      mockStore.setActor(donor);
      const first = await provider.createDonation(
        { itemType: "JACKET", quantity: 5, condition: "GENTLY_USED" },
        "idem-same-key",
      );
      const second = await provider.createDonation(
        { itemType: "JACKET", quantity: 5, condition: "GENTLY_USED" },
        "idem-same-key",
      );
      expect(second.donationId).toBe(first.donationId);
      const all = await provider.listDonations({
        scope: "mine",
        pageSize: 100,
      });
      expect(
        all.items.filter(
          (item) =>
            item.itemType === "JACKET" &&
            item.quantity === 5 &&
            item.status === "PENDING_VERIFICATION",
        ),
      ).toHaveLength(1);
    });

    it("records physical receipt without adding stock", async () => {
      const before = totalAvailable(await centreBalances());
      mockStore.setActor(centre);
      const received = await provider.receiveDonation(
        "don-1001",
        { receivedQuantity: 18, notes: "Two items short on arrival" },
        "idem-receive-1",
      );
      expect(received.status).toBe("RECEIVED");
      expect(received.receivedQuantity).toBe(18);
      expect(totalAvailable(await centreBalances())).toBe(before);

      mockStore.setActor(centre);
      const detail = await provider.getDonation("don-1001");
      expect(detail.events.map((event) => event.type)).toContain("RECEIVED");
    });

    it("persists VERIFIED without stock, then posts accepted quantity on availability", async () => {
      const beforeGood = goodBlanket(await centreBalances()).availableQty;

      mockStore.setActor(centre);
      const verified = await provider.verifyDonation(
        "don-1003",
        {
          receivedQuantity: 25,
          verifiedQuantity: 21,
          rejectedQuantity: 4,
          condition: "GOOD",
          decision: "ACCEPT",
          notes: "Four items worn out",
        },
        "idem-verify-1",
      );

      expect(verified.verifiedQuantity).toBe(21);
      expect(verified.rejectedQuantity).toBe(4);
      expect(verified.status).toBe("VERIFIED");
      expect(goodBlanket(await centreBalances()).availableQty).toBe(beforeGood);

      mockStore.setActor(centre);
      const detail = await provider.getDonation("don-1003");
      expect(detail.events.map((event) => event.type)).toContain("VERIFIED");
      expect(detail.events.map((event) => event.type)).not.toContain(
        "AVAILABLE",
      );

      const available = await provider.makeDonationAvailable(
        "don-1003",
        "idem-available-1",
      );
      expect(available.status).toBe("AVAILABLE");
      expect(goodBlanket(await centreBalances()).availableQty).toBe(
        beforeGood + 21,
      );

      mockStore.setActor(centre);
      const availableDetail = await provider.getDonation("don-1003");
      expect(availableDetail.events.map((event) => event.type)).toContain(
        "AVAILABLE",
      );
      const ledger = await provider.listLedger(DEMO_CENTRE.centreId, {
        pageSize: 50,
      });
      expect(ledger.items[0]?.entryType).toBe("RECEIPT");
      expect(ledger.items[0]?.quantity).toBe(21);
    });

    it("supports full acceptance through verification and availability", async () => {
      const beforeGood = goodBlanket(await centreBalances()).availableQty;
      mockStore.setActor(centre);
      const verified = await provider.verifyDonation(
        "don-1006",
        {
          receivedQuantity: 18,
          verifiedQuantity: 18,
          rejectedQuantity: 0,
          condition: "GOOD",
          decision: "ACCEPT",
        },
        "idem-verify-full",
      );
      expect(verified.verifiedQuantity).toBe(18);
      expect(verified.rejectedQuantity).toBe(0);
      expect(verified.status).toBe("VERIFIED");
      expect(goodBlanket(await centreBalances()).availableQty).toBe(beforeGood);

      const available = await provider.makeDonationAvailable(
        "don-1006",
        "idem-available-full",
      );
      expect(available.status).toBe("AVAILABLE");
      expect(goodBlanket(await centreBalances()).availableQty).toBe(
        beforeGood + 18,
      );
    });

    it("confirms exactly one receiving centre and rejects an unapproved preferred centre", async () => {
      mockStore.setActor(donor);
      const confirmed = await provider.createDonation(
        {
          itemType: "BLANKET",
          quantity: 5,
          condition: "NEW",
          preferredCentreId: DEMO_CENTRE.centreId,
        },
        "idem-donation-centre-ok",
      );
      expect(confirmed.centreId).toBe(DEMO_CENTRE.centreId);
      expect(confirmed.preferredCentreId).toBe(DEMO_CENTRE.centreId);

      await expect(
        provider.createDonation(
          {
            itemType: "BLANKET",
            quantity: 5,
            condition: "NEW",
            preferredCentreId: "org-demo-coimbatore",
          },
          "idem-donation-centre-bad",
        ),
      ).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    });

    it("rejects a second availability posting for the same donation", async () => {
      mockStore.setActor(centre);
      await provider.verifyDonation(
        "don-1006",
        {
          receivedQuantity: 18,
          verifiedQuantity: 18,
          rejectedQuantity: 0,
          condition: "GOOD",
          decision: "ACCEPT",
        },
        "idem-verify-once",
      );
      await provider.makeDonationAvailable("don-1006", "idem-available-once");
      await expect(
        provider.makeDonationAvailable("don-1006", "idem-available-twice"),
      ).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    });

    it("does not add stock for a fully rejected or damaged donation", async () => {
      const before = totalAvailable(await centreBalances());
      mockStore.setActor(centre);
      const rejected = await provider.verifyDonation(
        "don-1006",
        {
          receivedQuantity: 18,
          verifiedQuantity: 0,
          rejectedQuantity: 18,
          condition: "DAMAGED",
          decision: "REJECT",
        },
        "idem-reject-1",
      );
      expect(rejected.status).toBe("REJECTED");
      expect(rejected.verifiedQuantity).toBe(0);
      expect(rejected.rejectedQuantity).toBe(18);
      expect(totalAvailable(await centreBalances())).toBe(before);
    });

    it("never increases inventory for a zero verified quantity", async () => {
      const before = totalAvailable(await centreBalances());
      mockStore.setActor(centre);
      await expect(
        provider.verifyDonation(
          "don-1006",
          {
            receivedQuantity: 18,
            verifiedQuantity: 0,
            rejectedQuantity: 18,
            condition: "GOOD",
            decision: "ACCEPT",
          },
          "idem-zero-accept",
        ),
      ).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
      expect(totalAvailable(await centreBalances())).toBe(before);
    });

    it("rejects invalid quantity totals and keeps the donation for correction", async () => {
      const before = totalAvailable(await centreBalances());
      mockStore.setActor(centre);
      await expect(
        provider.verifyDonation(
          "don-1003",
          {
            receivedQuantity: 25,
            verifiedQuantity: 21,
            rejectedQuantity: 3,
            condition: "GOOD",
            decision: "ACCEPT",
          },
          "idem-bad-total",
        ),
      ).rejects.toMatchObject({ code: "VALIDATION_ERROR" });

      const detail = await provider.getDonation("don-1003");
      expect(detail.donation.status).toBe("RECEIVED");
      expect(totalAvailable(await centreBalances())).toBe(before);
    });

    it("rejects damaged goods accepted as usable stock", async () => {
      const before = totalAvailable(await centreBalances());
      mockStore.setActor(centre);
      await expect(
        provider.verifyDonation(
          "don-1003",
          {
            receivedQuantity: 25,
            verifiedQuantity: 21,
            rejectedQuantity: 4,
            condition: "DAMAGED",
            decision: "ACCEPT",
          },
          "idem-damaged-accept",
        ),
      ).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
      expect(totalAvailable(await centreBalances())).toBe(before);
    });

    it("does not leak another donor's donation", async () => {
      mockStore.setActor({ ...donor, userId: "user-other-donor" });
      await expect(provider.getDonation("don-1001")).rejects.toMatchObject({
        code: "NOT_FOUND",
      });
      const list = await provider.listDonations({ pageSize: 100 });
      expect(list.items).toHaveLength(0);
    });
  });

  describe("allocations", () => {
    it("blocks an allocation larger than the remaining need or available stock", async () => {
      mockStore.setActor(centre);
      const request = await provider.getRequest("req-1004"); // 15 blankets, approved
      await expect(
        provider.createAllocation(
          request.requestId,
          {
            centreId: DEMO_CENTRE.centreId,
            itemType: "BLANKET",
            condition: "GOOD",
            quantity: 16,
          },
          "idem-alloc-too-many",
        ),
      ).rejects.toMatchObject({ code: "INSUFFICIENT_STOCK" });
    });

    it("rejects damaged stock at schema validation", async () => {
      mockStore.setActor(centre);
      await expect(
        provider.createAllocation(
          "req-1004",
          {
            centreId: DEMO_CENTRE.centreId,
            itemType: "BLANKET",
            condition: "DAMAGED",
            quantity: 1,
          },
          "idem-alloc-damaged",
        ),
      ).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    });

    it("cancels before pickup, releases reserved stock exactly once and replays safely", async () => {
      const before = goodBlanket(await centreBalances());
      const beforeAvailable = before.availableQty;
      const beforeReserved = before.reservedQty;

      mockStore.setActor(centre);
      const allocation = await provider.createAllocation(
        "req-1004",
        {
          centreId: DEMO_CENTRE.centreId,
          itemType: "BLANKET",
          condition: "GOOD",
          quantity: 15,
        },
        "idem-cancel-create",
      );
      const taskId = allocation.taskId;
      if (!taskId) throw new Error("Task id missing");

      mockStore.setActor(centre);
      const cancelled = await provider.cancelAllocation(
        "req-1004",
        allocation.allocationId,
        { reason: "Shelter asked to pause delivery" },
        "idem-cancel-before-pickup",
      );
      expect(cancelled.status).toBe("RELEASED");

      const after = goodBlanket(await centreBalances());
      expect(after.availableQty).toBe(beforeAvailable);
      expect(after.reservedQty).toBe(beforeReserved);

      mockStore.setActor(centre);
      const request = await provider.getRequest("req-1004");
      expect(request.allocatedQuantity).toBe(0);
      expect(request.status).toBe("APPROVED");

      mockStore.setActor(admin);
      const task = await provider.getTask(taskId);
      expect(task.status).toBe("CANCELLED");

      // Same key replays without releasing stock again.
      mockStore.setActor(centre);
      const replay = await provider.cancelAllocation(
        "req-1004",
        allocation.allocationId,
        { reason: "Shelter asked to pause delivery" },
        "idem-cancel-before-pickup",
      );
      expect(replay.status).toBe("RELEASED");
      const afterReplay = goodBlanket(await centreBalances());
      expect(afterReplay.availableQty).toBe(beforeAvailable);
      expect(afterReplay.reservedQty).toBe(beforeReserved);

      // A new key cannot release the same allocation twice.
      await expect(
        provider.cancelAllocation(
          "req-1004",
          allocation.allocationId,
          { reason: "Second cancellation attempt" },
          "idem-cancel-second-key",
        ),
      ).rejects.toMatchObject({ code: "CONFLICT" });
    });

    it("blocks cancellation after pickup and requires the return workflow", async () => {
      const before = goodBlanket(await centreBalances());
      const beforeAvailable = before.availableQty;
      const beforeReserved = before.reservedQty;

      mockStore.setActor(volunteer);
      await provider.claimTask("task-1001");
      await provider.updateTaskStatus("task-1001", { status: "PICKED_UP" });

      mockStore.setActor(centre);
      await expect(
        provider.cancelAllocation(
          "req-1001",
          "alloc-1002",
          { reason: "Attempt after pickup" },
          "idem-cancel-after-pickup",
        ),
      ).rejects.toMatchObject({ code: "CONFLICT" });

      const after = goodBlanket(await centreBalances());
      expect(after.availableQty).toBe(beforeAvailable);
      expect(after.reservedQty).toBe(beforeReserved);
    });

    it("reserves stock and creates an open task when allocating", async () => {
      const before = goodBlanket(await centreBalances());
      const beforeAvailable = before.availableQty;
      const beforeReserved = before.reservedQty;

      mockStore.setActor(centre);
      const allocation = await provider.createAllocation(
        "req-1004",
        {
          centreId: DEMO_CENTRE.centreId,
          itemType: "BLANKET",
          condition: "GOOD",
          quantity: 15,
        },
        "idem-alloc-ok",
      );
      expect(allocation.status).toBe("RESERVED");

      const after = goodBlanket(await centreBalances());
      expect(after.availableQty).toBe(beforeAvailable - 15);
      expect(after.reservedQty).toBe(beforeReserved + 15);

      mockStore.setActor(centre);
      const request = await provider.getRequest("req-1004");
      expect(request.status).toBe("FULLY_ALLOCATED");
    });

    it("does not duplicate an allocation when an idempotency key is replayed", async () => {
      const before = goodBlanket(await centreBalances());
      const beforeAvailable = before.availableQty;
      const beforeReserved = before.reservedQty;

      mockStore.setActor(centre);
      const input = {
        centreId: DEMO_CENTRE.centreId,
        itemType: "BLANKET" as const,
        condition: "GOOD" as const,
        quantity: 15,
      };
      const first = await provider.createAllocation(
        "req-1004",
        input,
        "idem-alloc-replay",
      );
      const second = await provider.createAllocation(
        "req-1004",
        input,
        "idem-alloc-replay",
      );
      expect(second.allocationId).toBe(first.allocationId);

      const after = goodBlanket(await centreBalances());
      expect(after.availableQty).toBe(beforeAvailable - 15);
      expect(after.reservedQty).toBe(beforeReserved + 15);
    });

    it("cancels a task before pickup and blocks task cancellation after pickup", async () => {
      const before = goodBlanket(await centreBalances());
      const beforeAvailable = before.availableQty;
      const beforeReserved = before.reservedQty;

      mockStore.setActor(centre);
      const allocation = await provider.createAllocation(
        "req-1004",
        {
          centreId: DEMO_CENTRE.centreId,
          itemType: "BLANKET",
          condition: "GOOD",
          quantity: 15,
        },
        "idem-task-cancel-create",
      );
      const taskId = allocation.taskId;
      if (!taskId) throw new Error("Task id missing");

      mockStore.setActor(centre);
      const cancelled = await provider.cancelTask(
        taskId,
        { reason: "Centre cancelled before pickup" },
        "idem-task-cancel-before-pickup",
      );
      expect(cancelled.status).toBe("CANCELLED");
      const after = goodBlanket(await centreBalances());
      expect(after.availableQty).toBe(beforeAvailable);
      expect(after.reservedQty).toBe(beforeReserved);

      await expect(
        provider.cancelTask(
          taskId,
          { reason: "Second task cancellation" },
          "idem-task-cancel-twice",
        ),
      ).rejects.toMatchObject({ code: "CONFLICT" });

      mockStore.setActor(volunteer);
      await provider.claimTask("task-1001");
      await provider.updateTaskStatus("task-1001", { status: "PICKED_UP" });
      mockStore.setActor(centre);
      await expect(
        provider.cancelTask(
          "task-1001",
          { reason: "Attempt after pickup" },
          "idem-task-cancel-after-pickup",
        ),
      ).rejects.toMatchObject({ code: "CONFLICT" });
    });

    it("prevents a second allocation when the request is already fully allocated", async () => {
      mockStore.setActor(centre);
      await provider.createAllocation(
        "req-1004",
        {
          centreId: DEMO_CENTRE.centreId,
          itemType: "BLANKET",
          condition: "GOOD",
          quantity: 15,
        },
        "idem-alloc-first",
      );
      await expect(
        provider.createAllocation(
          "req-1004",
          {
            centreId: DEMO_CENTRE.centreId,
            itemType: "BLANKET",
            condition: "GOOD",
            quantity: 1,
          },
          "idem-alloc-second",
        ),
      ).rejects.toMatchObject({ code: "INSUFFICIENT_STOCK" });
    });
  });

  describe("delivery tasks and shelter receipt", () => {
    it("hides private shelter details on open tasks", async () => {
      mockStore.setActor(volunteer);
      const open = await provider.listTasks({ scope: "open", pageSize: 50 });
      expect(open.items.length).toBeGreaterThan(0);
      for (const task of open.items) {
        expect(task.shelterName).toBeUndefined();
      }
    });

    it("prevents a second volunteer from claiming the same task", async () => {
      mockStore.setActor(volunteer);
      const claimed = await provider.claimTask("task-1001");
      expect(claimed.status).toBe("CLAIMED");
      expect(claimed.volunteerId).toBe(volunteer.userId);

      mockStore.setActor(volunteerTwo);
      await expect(provider.claimTask("task-1001")).rejects.toMatchObject({
        code: "CONFLICT",
      });
    });

    it("allows only the assigned volunteer to advance a task and enforces valid transitions", async () => {
      mockStore.setActor(volunteerTwo);
      await expect(
        provider.updateTaskStatus("task-1003", {
          status: "AWAITING_RECEIPT_CONFIRMATION",
        }),
      ).rejects.toMatchObject({ code: "FORBIDDEN" });

      mockStore.setActor(volunteer);
      await provider.claimTask("task-1001");

      // Cannot skip PICKED_UP.
      await expect(
        provider.updateTaskStatus("task-1001", { status: "IN_TRANSIT" }),
      ).rejects.toMatchObject({ code: "CONFLICT" });

      // Failed and returned need a note.
      await expect(
        provider.updateTaskStatus("task-1001", { status: "FAILED" }),
      ).rejects.toMatchObject({ code: "VALIDATION_ERROR" });

      // Volunteers can never mark a task completed.
      await expect(
        provider.updateTaskStatus("task-1001", {
          status: "COMPLETED" as never,
        }),
      ).rejects.toMatchObject({ code: "VALIDATION_ERROR" });

      await provider.updateTaskStatus("task-1001", { status: "PICKED_UP" });
      await provider.updateTaskStatus("task-1001", { status: "IN_TRANSIT" });
      const awaiting = await provider.updateTaskStatus("task-1001", {
        status: "AWAITING_RECEIPT_CONFIRMATION",
      });
      expect(awaiting.status).toBe("AWAITING_RECEIPT_CONFIRMATION");

      // The assigned volunteer still cannot confirm receipt.
      await expect(
        provider.confirmReceipt(
          "task-1001",
          { receivedQuantity: 12, missingQuantity: 0, damagedQuantity: 0 },
          "idem-volunteer-receipt",
        ),
      ).rejects.toMatchObject({ code: "FORBIDDEN" });
    });

    it("keeps moved stock reserved when a task is returned until physical verification", async () => {
      const before = goodBlanket(await centreBalances());
      const beforeAvailable = before.availableQty;
      const beforeReserved = before.reservedQty;

      mockStore.setActor(volunteer);
      await provider.claimTask("task-1001");
      await provider.updateTaskStatus("task-1001", { status: "PICKED_UP" });
      const returned = await provider.updateTaskStatus("task-1001", {
        status: "RETURNED",
        notes: "Dropped back at the centre desk",
      });
      expect(returned.status).toBe("RETURNED");

      const after = goodBlanket(await centreBalances());
      expect(after.availableQty).toBe(beforeAvailable);
      expect(after.reservedQty).toBe(beforeReserved);

      // Centre verification is required before any stock becomes available.
      mockStore.setActor(centre);
      const verified = await provider.verifyTaskReturn(
        "task-1001",
        {
          receivedQuantity: 10,
          usableQuantity: 8,
          damagedQuantity: 2,
          missingQuantity: 2,
          notes: "Two damaged and two missing on return",
        },
        "idem-return-verify-1",
      );
      expect(verified.status).toBe("RETURNED");
      expect(verified.returnVerifiedAt).toBeTruthy();
      expect(verified.returnUsableQuantity).toBe(8);
      expect(verified.returnDamagedQuantity).toBe(2);
      expect(verified.returnMissingQuantity).toBe(2);

      const afterVerify = goodBlanket(await centreBalances());
      expect(afterVerify.availableQty).toBe(beforeAvailable + 8);
      expect(afterVerify.reservedQty).toBe(beforeReserved - 12);

      mockStore.setActor(centre);
      const ledger = await provider.listLedger(DEMO_CENTRE.centreId, {
        pageSize: 20,
      });
      expect(
        ledger.items.some(
          (entry) => entry.entryType === "RETURN" && entry.quantity === 8,
        ),
      ).toBe(true);
      expect(
        ledger.items.filter(
          (entry) => entry.entryType === "WRITE_OFF" && entry.quantity === 2,
        ).length,
      ).toBe(2);

      mockStore.setActor(centre);
      const request = await provider.getRequest("req-1001");
      expect(request.allocatedQuantity).toBe(12);
      expect(request.status).toBe("PARTIALLY_ALLOCATED");

      mockStore.setActor(admin);
      const task = await provider.getTask("task-1001");
      expect(task.events.map((event) => event.type)).toContain(
        "RETURN_VERIFIED",
      );

      // A second verification with a new key is rejected.
      mockStore.setActor(centre);
      await expect(
        provider.verifyTaskReturn(
          "task-1001",
          {
            receivedQuantity: 12,
            usableQuantity: 12,
            damagedQuantity: 0,
            missingQuantity: 0,
          },
          "idem-return-verify-twice",
        ),
      ).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    });

    it("rejects return verification before physical return or without notes for missing goods", async () => {
      mockStore.setActor(centre);
      await expect(
        provider.verifyTaskReturn(
          "task-1001",
          {
            receivedQuantity: 12,
            usableQuantity: 12,
            damagedQuantity: 0,
            missingQuantity: 0,
          },
          "idem-return-not-returned",
        ),
      ).rejects.toMatchObject({ code: "VALIDATION_ERROR" });

      mockStore.setActor(volunteer);
      await provider.claimTask("task-1001");
      await provider.updateTaskStatus("task-1001", { status: "PICKED_UP" });
      await provider.updateTaskStatus("task-1001", {
        status: "RETURNED",
        notes: "Returned to centre",
      });

      mockStore.setActor(centre);
      await expect(
        provider.verifyTaskReturn(
          "task-1001",
          {
            receivedQuantity: 10,
            usableQuantity: 10,
            damagedQuantity: 0,
            missingQuantity: 2,
          },
          "idem-return-missing-no-notes",
        ),
      ).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    });

    it("rejects an inactive volunteer claim", async () => {
      mockStore.setActor({ ...volunteer, active: false });
      await expect(provider.claimTask("task-1001")).rejects.toMatchObject({
        code: "FORBIDDEN",
      });
    });

    it("completes a delivery only after shelter receipt confirmation", async () => {
      mockStore.setActor(shelter);
      const awaiting = await provider.listTasks({
        scope: "awaiting_receipt",
        pageSize: 20,
      });
      expect(awaiting.items.map((task) => task.taskId)).toContain("task-1003");

      const before = goodBlanket(await centreBalances());
      const beforeAvailable = before.availableQty;
      const beforeReserved = before.reservedQty;
      const beforeDelivered = before.deliveredQty;

      mockStore.setActor(shelter);
      const completed = await provider.confirmReceipt(
        "task-1003",
        {
          receivedQuantity: 12,
          missingQuantity: 0,
          damagedQuantity: 0,
          notes: "All items received in good order",
        },
        "idem-receipt-full",
      );
      expect(completed.status).toBe("COMPLETED");
      expect(completed.receivedQuantity).toBe(12);
      expect(completed.missingQuantity).toBe(0);
      expect(completed.damagedQuantity).toBe(0);

      const after = goodBlanket(await centreBalances());
      expect(after.reservedQty).toBe(beforeReserved - 12);
      expect(after.deliveredQty).toBe(beforeDelivered + 12);
      expect(after.availableQty).toBe(beforeAvailable);

      mockStore.setActor(shelter);
      const request = await provider.getRequest("req-1001");
      // One of the two allocations for this request is complete (12 items).
      expect(request.fulfilledQuantity).toBe(12);
      expect(request.status).not.toBe("FULFILLED");
    });

    it("records a short and damaged delivery without releasing stock to available", async () => {
      const before = goodBlanket(await centreBalances());
      const beforeAvailable = before.availableQty;
      const beforeReserved = before.reservedQty;
      const beforeDelivered = before.deliveredQty;

      mockStore.setActor(shelter);
      const completed = await provider.confirmReceipt(
        "task-1003",
        {
          receivedQuantity: 10,
          missingQuantity: 2,
          damagedQuantity: 1,
          notes: "Two missing and one torn blanket",
        },
        "idem-receipt-short",
      );
      expect(completed.status).toBe("COMPLETED");
      expect(completed.receivedQuantity).toBe(10);
      expect(completed.missingQuantity).toBe(2);
      expect(completed.damagedQuantity).toBe(1);

      const after = goodBlanket(await centreBalances());
      // 10 items physically handed over; the 2 missing stay reserved and do
      // not return to available stock automatically.
      expect(after.reservedQty).toBe(beforeReserved - 10);
      expect(after.deliveredQty).toBe(beforeDelivered + 10);
      expect(after.availableQty).toBe(beforeAvailable);

      mockStore.setActor(centre);
      const ledger = await provider.listLedger(DEMO_CENTRE.centreId, {
        pageSize: 20,
      });
      expect(ledger.items[0]?.entryType).toBe("DELIVERY");
      expect(ledger.items[0]?.quantity).toBe(10);
      expect(ledger.items[0]?.note).toContain("Missing: 2; damaged: 1");
      expect(ledger.items.some((entry) => entry.entryType === "RELEASE")).toBe(
        false,
      );
    });

    it("rejects a receipt whose quantities do not add up", async () => {
      mockStore.setActor(shelter);
      await expect(
        provider.confirmReceipt(
          "task-1003",
          {
            receivedQuantity: 10,
            missingQuantity: 1,
            damagedQuantity: 0,
            notes: "Count mismatch",
          },
          "idem-receipt-bad",
        ),
      ).rejects.toMatchObject({ code: "VALIDATION_ERROR" });

      mockStore.setActor(shelter);
      const stillAwaiting = await provider.listTasks({
        scope: "awaiting_receipt",
        pageSize: 20,
      });
      expect(stillAwaiting.items.map((task) => task.taskId)).toContain(
        "task-1003",
      );
    });

    it("rejects a receipt for a task that is not awaiting confirmation", async () => {
      mockStore.setActor(shelter);
      await expect(
        provider.confirmReceipt(
          "task-1001",
          { receivedQuantity: 12, missingQuantity: 0, damagedQuantity: 0 },
          "idem-receipt-wrong-state",
        ),
      ).rejects.toMatchObject({ code: "CONFLICT" });
    });
  });

  describe("access control and organisations", () => {
    it("keeps private shelter requests inside the shelter organisation", async () => {
      mockStore.setActor({
        ...shelter,
        userId: "user-other-shelter",
        shelterId: "org-other",
        orgId: "org-other",
      });
      const requests = await provider.listRequests({ pageSize: 50 });
      expect(requests.items).toHaveLength(0);
      await expect(provider.getRequest("req-1001")).rejects.toMatchObject({
        code: "NOT_FOUND",
      });
    });

    it("removes private shelter notes for centre staff", async () => {
      mockStore.setActor(centre);
      const request = await provider.getRequest("req-1001");
      expect(request.notes).toBeUndefined();
    });

    it("denies verification, receipt and inventory actions to unauthorised roles", async () => {
      mockStore.setActor(donor);
      await expect(
        provider.verifyDonation(
          "don-1003",
          {
            receivedQuantity: 25,
            verifiedQuantity: 25,
            rejectedQuantity: 0,
            condition: "GOOD",
            decision: "ACCEPT",
          },
          "idem-donor-verify",
        ),
      ).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(provider.listTasks({ scope: "open" })).rejects.toMatchObject(
        {
          code: "FORBIDDEN",
        },
      );

      mockStore.setActor({
        userId: "user-demo-ngo",
        name: "Demo NGO Admin",
        role: "NGO_ADMIN",
        orgId: "org-demo-warmth",
      });
      await expect(
        provider.verifyDonation(
          "don-1003",
          {
            receivedQuantity: 25,
            verifiedQuantity: 25,
            rejectedQuantity: 0,
            condition: "GOOD",
            decision: "ACCEPT",
          },
          "idem-ngo-verify",
        ),
      ).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(
        provider.getInventory(DEMO_CENTRE.centreId),
      ).rejects.toMatchObject({ code: "FORBIDDEN" });

      mockStore.setActor(volunteer);
      await expect(provider.listDonations()).rejects.toMatchObject({
        code: "FORBIDDEN",
      });
      await expect(provider.getDonation("don-1001")).rejects.toMatchObject({
        code: "FORBIDDEN",
      });

      mockStore.setActor(shelter);
      await expect(provider.getDonation("don-1001")).rejects.toMatchObject({
        code: "FORBIDDEN",
      });

      mockStore.setActor({
        ...centre,
        userId: "user-other-centre",
        centreId: "centre-other",
        orgId: "org-demo-coimbatore",
      });
      await expect(
        provider.verifyDonation(
          "don-1003",
          {
            receivedQuantity: 25,
            verifiedQuantity: 25,
            rejectedQuantity: 0,
            condition: "GOOD",
            decision: "ACCEPT",
          },
          "idem-other-centre",
        ),
      ).rejects.toMatchObject({ code: "FORBIDDEN" });
    });

    it("requires a platform admin for organisation review and audit", async () => {
      mockStore.setActor(shelter);
      await expect(provider.listOrganisations()).rejects.toMatchObject({
        code: "FORBIDDEN",
      });
      await expect(provider.listAuditEvents()).rejects.toMatchObject({
        code: "FORBIDDEN",
      });

      mockStore.setActor(admin);
      const reviewed = await provider.reviewOrganisation("org-demo-riverbank", {
        decision: "APPROVE",
        reason: "Documents verified by the demo reviewer",
      });
      expect(reviewed.approvalStatus).toBe("APPROVED");
      const audit = await provider.listAuditEvents({
        action: "ORG_APPROVED",
        pageSize: 10,
      });
      expect(
        audit.items.some((event) => event.entityId === "org-demo-riverbank"),
      ).toBe(true);
    });

    it("keeps public organisation submissions pending until a platform admin approves", async () => {
      mockStore.setActor(null);
      const submitted = await provider.createOrganisation({
        name: "Demo Shelter — New Partner",
        type: "SHELTER",
        city: "Chennai",
        contactEmail: "new.partner@demo.blanketrun.local",
      });
      expect(submitted.approvalStatus).toBe("PENDING");

      const pendingShelter: MockActor = {
        userId: "user-demo-new-shelter",
        name: "Demo Pending Shelter Staff",
        role: "SHELTER_STAFF",
        orgId: submitted.orgId,
        shelterId: submitted.orgId,
        shelterName: submitted.name,
      };
      mockStore.setActor(pendingShelter);
      await expect(
        provider.createRequest(
          { itemType: "BLANKET", quantity: 5, urgency: "NORMAL" },
          "idem-pending-request",
        ),
      ).rejects.toMatchObject({ code: "FORBIDDEN" });

      mockStore.setActor(admin);
      await provider.reviewOrganisation(submitted.orgId, {
        decision: "APPROVE",
        reason: "Demo approval after document check",
      });

      mockStore.setActor(pendingShelter);
      const request = await provider.createRequest(
        { itemType: "BLANKET", quantity: 5, urgency: "NORMAL" },
        "idem-approved-request",
      );
      expect(request.status).toBe("SUBMITTED");
    });

    it("requires platform admin membership assignment after approval and audits changes", async () => {
      mockStore.setActor(shelter);
      await expect(
        provider.listMemberships("org-demo-riverbank"),
      ).rejects.toMatchObject({ code: "FORBIDDEN" });

      mockStore.setActor(admin);
      const before = await provider.listMemberships("org-demo-riverbank");
      expect(before[0]?.status).toBe("INVITED");

      await provider.reviewOrganisation("org-demo-riverbank", {
        decision: "APPROVE",
        reason: "Documents verified by the demo reviewer",
      });
      const afterApproval =
        await provider.listMemberships("org-demo-riverbank");
      // Approval alone never activates an invited membership.
      expect(afterApproval[0]?.status).toBe("INVITED");

      await expect(
        provider.assignMembership(
          "org-demo-riverbank",
          {
            email: "suresh@demo.blanketrun.local",
            role: "CENTRE_STAFF",
            centreId: DEMO_CENTRE.centreId,
            reason: "Wrong role for this organisation",
          },
          "idem-membership-bad-role",
        ),
      ).rejects.toMatchObject({ code: "VALIDATION_ERROR" });

      const activated = await provider.activateMembership(
        "org-demo-riverbank",
        "user-demo-riverbank",
        { reason: "Approved staff activation" },
        "idem-membership-activate",
      );
      expect(activated.status).toBe("ACTIVE");

      const revoked = await provider.revokeMembership(
        "org-demo-riverbank",
        "user-demo-riverbank",
        { reason: "Staff member left the shelter" },
        "idem-membership-revoke",
      );
      expect(revoked.status).toBe("REVOKED");

      const reassigned = await provider.assignMembership(
        "org-demo-riverbank",
        {
          email: "suresh@demo.blanketrun.local",
          role: "SHELTER_STAFF",
          shelterId: "org-demo-riverbank",
          reason: "Reassign approved shelter staff",
        },
        "idem-membership-assign",
      );
      expect(reassigned.status).toBe("ACTIVE");

      const audit = await provider.listAuditEvents({
        action: "MEMBERSHIP_",
        pageSize: 50,
      });
      const actions = audit.items.map((event) => event.action);
      expect(actions).toEqual(
        expect.arrayContaining([
          "MEMBERSHIP_ACTIVATED",
          "MEMBERSHIP_REVOKED",
          "MEMBERSHIP_ASSIGNED",
        ]),
      );
    });

    it("blocks membership assignment for an unapproved organisation", async () => {
      mockStore.setActor(admin);
      await expect(
        provider.assignMembership(
          "org-demo-coimbatore",
          {
            email: "suresh@demo.blanketrun.local",
            role: "CENTRE_STAFF",
            centreId: "centre-demo-coimbatore",
            reason: "Pending organisation assignment",
          },
          "idem-membership-pending-org",
        ),
      ).rejects.toMatchObject({ code: "FORBIDDEN" });
    });

    it("gives NGO_ADMIN no centre verification, inventory or allocation rights", async () => {
      const ngoAdmin: MockActor = {
        userId: "user-demo-ngo",
        name: "Demo NGO Admin",
        role: "NGO_ADMIN",
        orgId: "org-demo-warmth",
      };
      mockStore.setActor(ngoAdmin);
      await expect(
        provider.createAllocation(
          "req-1004",
          {
            centreId: DEMO_CENTRE.centreId,
            itemType: "BLANKET",
            condition: "GOOD",
            quantity: 1,
          },
          "idem-ngo-allocation",
        ),
      ).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(
        provider.cancelAllocation(
          "req-1001",
          "alloc-1002",
          { reason: "NGO cancellation attempt" },
          "idem-ngo-cancel",
        ),
      ).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(
        provider.verifyTaskReturn(
          "task-1001",
          {
            receivedQuantity: 12,
            usableQuantity: 12,
            damagedQuantity: 0,
            missingQuantity: 0,
          },
          "idem-ngo-return",
        ),
      ).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(
        provider.listMemberships("org-demo-riverbank"),
      ).rejects.toMatchObject({ code: "FORBIDDEN" });
    });

    it("reports a clear error when the caller is not signed in", async () => {
      mockStore.setActor(null);
      await expect(provider.listDonations()).rejects.toBeInstanceOf(ApiError);
    });
  });

  describe("complete demo workflow", () => {
    it("runs pledge -> receipt -> partial verification -> allocation -> claims -> audit", async () => {
      const beforeGood = goodBlanket(await centreBalances());
      const availableStart = beforeGood.availableQty;
      const reservedStart = beforeGood.reservedQty;

      // 1. Donor pledges 100 blankets.
      mockStore.setActor(donor);
      const pledge = await provider.createDonation(
        { itemType: "BLANKET", quantity: 100, condition: "NEW" },
        "idem-demo-pledge",
      );
      expect(pledge.status).toBe("PENDING_VERIFICATION");

      // 2. Inventory remains unchanged before physical receipt and verification.
      expect(goodBlanket(await centreBalances()).availableQty).toBe(
        availableStart,
      );

      // 3. Centre records receipt of 100.
      mockStore.setActor(centre);
      const received = await provider.receiveDonation(
        pledge.donationId,
        { receivedQuantity: 100, notes: "100 blankets counted at the desk" },
        "idem-demo-receive",
      );
      expect(received.status).toBe("RECEIVED");
      expect(goodBlanket(await centreBalances()).availableQty).toBe(
        availableStart,
      );

      // 4. Centre verifies 85 and rejects 15. Verification persists VERIFIED
      // without posting stock yet.
      mockStore.setActor(centre);
      const verified = await provider.verifyDonation(
        pledge.donationId,
        {
          receivedQuantity: 100,
          verifiedQuantity: 85,
          rejectedQuantity: 15,
          condition: "GOOD",
          decision: "ACCEPT",
          notes: "15 items rejected due to damage",
        },
        "idem-demo-verify",
      );
      expect(verified.verifiedQuantity).toBe(85);
      expect(verified.rejectedQuantity).toBe(15);
      expect(verified.status).toBe("VERIFIED");
      expect(goodBlanket(await centreBalances()).availableQty).toBe(
        availableStart,
      );

      // 5. Explicit availability posting adds exactly 85 to available stock.
      mockStore.setActor(centre);
      const available = await provider.makeDonationAvailable(
        pledge.donationId,
        "idem-demo-available",
      );
      expect(available.status).toBe("AVAILABLE");
      const afterVerify = goodBlanket(await centreBalances());
      expect(afterVerify.availableQty).toBe(availableStart + 85);

      // 6-8. Three shelters (demo requests) ask for 40, 30 and 50.
      const requests: ShelterRequest[] = [];
      for (const quantity of [40, 30, 50]) {
        mockStore.setActor(shelter);
        const created = await provider.createRequest(
          {
            itemType: "BLANKET",
            quantity,
            urgency: "NORMAL",
            deliveryArea: "Chennai — Central",
          },
          `idem-demo-request-${quantity}`,
        );
        requests.push(created);

        mockStore.setActor(centre);
        await provider.approveRequest(created.requestId);
      }

      // 9. Allocate 40 + 30 + 15 = 85.
      const allocations: Allocation[] = [];
      for (const [index, quantity] of [40, 30, 15].entries()) {
        mockStore.setActor(centre);
        const request = requests[index];
        if (!request) throw new Error("Request missing");
        const allocation = await provider.createAllocation(
          request.requestId,
          {
            centreId: DEMO_CENTRE.centreId,
            itemType: "BLANKET",
            condition: "GOOD",
            quantity,
          },
          `idem-demo-allocation-${quantity}`,
        );
        allocations.push(allocation);
      }
      expect(allocations.reduce((sum, item) => sum + item.quantity, 0)).toBe(
        85,
      );

      const afterAllocation = goodBlanket(await centreBalances());
      expect(afterAllocation.availableQty).toBe(availableStart);
      expect(afterAllocation.reservedQty).toBe(reservedStart + 85);

      // 10. No negative inventory or duplicate allocation.
      const third = requests[2];
      if (!third) throw new Error("Third request missing");
      mockStore.setActor(centre);
      const thirdAfter = await provider.getRequest(third.requestId);
      expect(thirdAfter.allocatedQuantity).toBe(15);
      expect(thirdAfter.status).toBe("PARTIALLY_ALLOCATED");
      await expect(
        provider.createAllocation(
          third.requestId,
          {
            centreId: DEMO_CENTRE.centreId,
            itemType: "BLANKET",
            condition: "GOOD",
            quantity: 36,
          },
          "idem-demo-over-allocate",
        ),
      ).rejects.toMatchObject({ code: "INSUFFICIENT_STOCK" });

      mockStore.setActor(centre);
      const replay = await provider.createAllocation(
        third.requestId,
        {
          centreId: DEMO_CENTRE.centreId,
          itemType: "BLANKET",
          condition: "GOOD",
          quantity: 15,
        },
        "idem-demo-allocation-15",
      );
      expect(replay.allocationId).toBe(allocations[2]?.allocationId);
      const afterReplay = goodBlanket(await centreBalances());
      expect(afterReplay.availableQty).toBe(afterAllocation.availableQty);
      expect(afterReplay.reservedQty).toBe(afterAllocation.reservedQty);
      expect(afterReplay.availableQty).toBeGreaterThanOrEqual(0);

      // 11. Volunteers claim distinct tasks.
      mockStore.setActor(volunteer);
      const openTasks = await provider.listTasks({
        scope: "open",
        pageSize: 100,
      });
      const firstTask = openTasks.items.find(
        (task) => task.requestId === requests[0]?.requestId,
      );
      const secondTask = openTasks.items.find(
        (task) => task.requestId === requests[1]?.requestId,
      );
      if (!firstTask || !secondTask) {
        throw new Error("Open delivery tasks were not created.");
      }
      expect(firstTask.taskId).not.toBe(secondTask.taskId);

      const claimedOne = await provider.claimTask(firstTask.taskId);
      expect(claimedOne.volunteerId).toBe(volunteer.userId);

      mockStore.setActor(volunteerTwo);
      const claimedTwo = await provider.claimTask(secondTask.taskId);
      expect(claimedTwo.volunteerId).toBe(volunteerTwo.userId);
      expect(claimedOne.taskId).not.toBe(claimedTwo.taskId);

      mockStore.setActor(volunteer);
      await expect(provider.claimTask(secondTask.taskId)).rejects.toMatchObject(
        {
          code: "CONFLICT",
        },
      );

      // 13. Audit history reflects all important actions.
      mockStore.setActor(admin);
      const audit = await provider.listAuditEvents({ pageSize: 200 });
      const actions = new Set(audit.items.map((event) => event.action));
      for (const action of [
        "DONATION_SUBMITTED",
        "DONATION_RECEIVED",
        "DONATION_VERIFIED",
        "DONATION_AVAILABLE",
        "REQUEST_CREATED",
        "REQUEST_APPROVED",
        "ALLOCATION_CREATED",
        "TASK_CLAIMED",
      ]) {
        expect(actions.has(action)).toBe(true);
      }
    });
  });
});
