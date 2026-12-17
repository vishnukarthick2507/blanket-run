import { describe, expect, it } from "vitest";
import {
  availableForAllocation,
  donationStageIndex,
  isShortReceipt,
  isVolunteerEligibleForTask,
  isVolunteerStatusUpdateAllowed,
  nextVolunteerAction,
  remainingToAllocate,
  taskCanBeClaimed,
  taskNeedsReceiptConfirmation,
  validateAllocation,
  validateAllocationCancellation,
  validateMakeDonationAvailable,
  validateReceive,
  validateReturnVerification,
  validateTaskReceipt,
  validateTaskStatusUpdate,
  validateVerify,
} from "@/lib/domain/workflow";
import type {
  Allocation,
  DeliveryTask,
  Donation,
  InventoryBalance,
  ShelterRequest,
} from "@/lib/types";

const donation = (overrides: Partial<Donation> = {}): Donation => ({
  donationId: "don-1",
  itemType: "BLANKET",
  quantity: 20,
  condition: "NEW",
  status: "PENDING_VERIFICATION",
  version: 1,
  createdAt: "2026-12-01T00:00:00.000Z",
  updatedAt: "2026-12-01T00:00:00.000Z",
  ...overrides,
});

const balances: InventoryBalance[] = [
  {
    centreId: "centre-1",
    centreName: "Demo Centre",
    itemType: "BLANKET",
    condition: "GOOD",
    availableQty: 10,
    reservedQty: 0,
    deliveredQty: 0,
    updatedAt: "2026-12-01T00:00:00.000Z",
  },
  {
    centreId: "centre-1",
    centreName: "Demo Centre",
    itemType: "BLANKET",
    condition: "DAMAGED",
    availableQty: 5,
    reservedQty: 0,
    deliveredQty: 0,
    updatedAt: "2026-12-01T00:00:00.000Z",
  },
];

const request = (overrides: Partial<ShelterRequest> = {}): ShelterRequest => ({
  requestId: "req-1",
  shelterOrgId: "org-1",
  itemType: "BLANKET",
  quantity: 15,
  urgency: "NORMAL",
  status: "APPROVED",
  allocatedQuantity: 5,
  fulfilledQuantity: 0,
  allocations: [],
  createdAt: "2026-12-01T00:00:00.000Z",
  updatedAt: "2026-12-01T00:00:00.000Z",
  ...overrides,
});

const task = (overrides: Partial<DeliveryTask> = {}): DeliveryTask => ({
  taskId: "task-1",
  allocationId: "alloc-1",
  requestId: "req-1",
  centreId: "centre-1",
  centreName: "Demo Centre",
  itemType: "BLANKET",
  quantity: 10,
  condition: "GOOD",
  status: "OPEN",
  expectedQuantity: 10,
  createdAt: "2026-12-01T00:00:00.000Z",
  updatedAt: "2026-12-01T00:00:00.000Z",
  events: [],
  ...overrides,
});

describe("donation receipt and verification rules", () => {
  it("requires pending status and a positive received quantity", () => {
    expect(validateReceive(donation(), { receivedQuantity: 20 })).toEqual([]);
    expect(
      validateReceive(donation({ status: "RECEIVED" }), {
        receivedQuantity: 20,
      }),
    ).not.toEqual([]);
    expect(
      validateReceive(donation(), { receivedQuantity: 0 }).length,
    ).toBeGreaterThan(0);
  });

  it("supports full acceptance", () => {
    const received = donation({ status: "RECEIVED", receivedQuantity: 100 });
    expect(
      validateVerify(received, {
        receivedQuantity: 100,
        verifiedQuantity: 100,
        rejectedQuantity: 0,
        condition: "GOOD",
        decision: "ACCEPT",
      }),
    ).toEqual([]);
  });

  it("supports partial acceptance: received 100, verified 85, rejected 15", () => {
    const received = donation({ status: "RECEIVED", receivedQuantity: 100 });
    expect(
      validateVerify(received, {
        receivedQuantity: 100,
        verifiedQuantity: 85,
        rejectedQuantity: 15,
        condition: "GOOD",
        decision: "ACCEPT",
        notes: "15 items damaged",
      }),
    ).toEqual([]);
  });

  it("supports full rejection with zero verified quantity", () => {
    const received = donation({ status: "RECEIVED", receivedQuantity: 25 });
    expect(
      validateVerify(received, {
        receivedQuantity: 25,
        verifiedQuantity: 0,
        rejectedQuantity: 25,
        condition: "DAMAGED",
        decision: "REJECT",
      }),
    ).toEqual([]);
  });

  it("rejects verification above the received quantity", () => {
    const received = donation({ status: "RECEIVED", receivedQuantity: 25 });
    const issues = validateVerify(received, {
      receivedQuantity: 25,
      verifiedQuantity: 26,
      rejectedQuantity: 0,
      condition: "GOOD",
      decision: "ACCEPT",
    });
    expect(issues.some((issue) => issue.field === "verifiedQuantity")).toBe(
      true,
    );
  });

  it("rejects totals that do not add up to the received quantity", () => {
    const received = donation({ status: "RECEIVED", receivedQuantity: 25 });
    const issues = validateVerify(received, {
      receivedQuantity: 25,
      verifiedQuantity: 20,
      rejectedQuantity: 4,
      condition: "GOOD",
      decision: "ACCEPT",
    });
    expect(issues.some((issue) => /add up to/i.test(issue.message))).toBe(true);
  });

  it("rejects negative and non-integer quantities", () => {
    const received = donation({ status: "RECEIVED", receivedQuantity: 25 });
    expect(
      validateVerify(received, {
        receivedQuantity: 25,
        verifiedQuantity: 20,
        rejectedQuantity: -1,
        condition: "GOOD",
        decision: "ACCEPT",
      }).length,
    ).toBeGreaterThan(0);
    expect(
      validateVerify(received, {
        receivedQuantity: 25,
        verifiedQuantity: 20.5,
        rejectedQuantity: 4.5,
        condition: "GOOD",
        decision: "ACCEPT",
      }).length,
    ).toBeGreaterThan(0);
  });

  it("rejects a verification with zero accepted items", () => {
    const received = donation({ status: "RECEIVED", receivedQuantity: 25 });
    expect(
      validateVerify(received, {
        receivedQuantity: 25,
        verifiedQuantity: 0,
        rejectedQuantity: 25,
        condition: "GOOD",
        decision: "ACCEPT",
      }).length,
    ).toBeGreaterThan(0);
  });

  it("rejects damaged goods as accepted usable stock", () => {
    const received = donation({ status: "RECEIVED", receivedQuantity: 25 });
    const issues = validateVerify(received, {
      receivedQuantity: 25,
      verifiedQuantity: 10,
      rejectedQuantity: 15,
      condition: "DAMAGED",
      decision: "ACCEPT",
    });
    expect(issues.some((issue) => issue.field === "condition")).toBe(true);
  });

  it("rejects a verified quantity that does not match the recorded receipt", () => {
    const received = donation({ status: "RECEIVED", receivedQuantity: 25 });
    const issues = validateVerify(received, {
      receivedQuantity: 20,
      verifiedQuantity: 20,
      rejectedQuantity: 0,
      condition: "GOOD",
      decision: "ACCEPT",
    });
    expect(issues.some((issue) => issue.field === "receivedQuantity")).toBe(
      true,
    );
  });

  it("only verifies donations in RECEIVED status", () => {
    const issues = validateVerify(
      donation({ status: "PENDING_VERIFICATION", receivedQuantity: 5 }),
      {
        receivedQuantity: 5,
        verifiedQuantity: 5,
        rejectedQuantity: 0,
        condition: "GOOD",
        decision: "ACCEPT",
      },
    );
    expect(issues.some((issue) => issue.field === "form")).toBe(true);
  });
});

describe("verified donation availability and return rules", () => {
  it("allows only VERIFIED good/usable donations with positive quantity to become available", () => {
    const verified = donation({
      status: "VERIFIED",
      verifiedQuantity: 10,
      verifiedCondition: "GOOD",
    });
    expect(validateMakeDonationAvailable(verified)).toEqual([]);
    expect(
      validateMakeDonationAvailable({ ...verified, status: "AVAILABLE" })
        .length,
    ).toBeGreaterThan(0);
    expect(
      validateMakeDonationAvailable({
        ...verified,
        verifiedCondition: "DAMAGED",
      }).length,
    ).toBeGreaterThan(0);
    expect(
      validateMakeDonationAvailable({ ...verified, verifiedQuantity: 0 })
        .length,
    ).toBeGreaterThan(0);
  });

  it("validates centre return verification against the expected quantity", () => {
    const returned = task({
      status: "RETURNED",
      expectedQuantity: 12,
    });
    expect(
      validateReturnVerification(returned, {
        receivedQuantity: 10,
        usableQuantity: 8,
        damagedQuantity: 2,
        missingQuantity: 2,
        notes: "Two damaged and two missing",
      }),
    ).toEqual([]);
    expect(
      validateReturnVerification(returned, {
        receivedQuantity: 10,
        usableQuantity: 8,
        damagedQuantity: 2,
        missingQuantity: 1,
        notes: "Count mismatch",
      }).some((issue) => issue.field === "missingQuantity"),
    ).toBe(true);
    expect(
      validateReturnVerification(returned, {
        receivedQuantity: 10,
        usableQuantity: 8,
        damagedQuantity: 2,
        missingQuantity: 2,
      }).some((issue) => issue.field === "notes"),
    ).toBe(true);
    expect(
      validateReturnVerification(task({ status: "IN_TRANSIT" }), {
        receivedQuantity: 10,
        usableQuantity: 10,
        damagedQuantity: 0,
        missingQuantity: 0,
      }).some((issue) => issue.field === "form"),
    ).toBe(true);
    expect(
      validateReturnVerification(
        { ...returned, returnVerifiedAt: "2026-12-16T00:00:00.000Z" },
        {
          receivedQuantity: 12,
          usableQuantity: 12,
          damagedQuantity: 0,
          missingQuantity: 0,
        },
      ).some((issue) => issue.field === "form"),
    ).toBe(true);
  });

  it("checks volunteer eligibility for a task", () => {
    expect(
      isVolunteerEligibleForTask(task(), { role: "VOLUNTEER", active: true }),
    ).toBe(true);
    expect(
      isVolunteerEligibleForTask(task(), { role: "VOLUNTEER", active: false }),
    ).toBe(false);
    expect(isVolunteerEligibleForTask(task(), { role: "DONOR" })).toBe(false);
    expect(
      isVolunteerEligibleForTask(
        task({ status: "CLAIMED", volunteerId: "vol-1" }),
        { role: "VOLUNTEER" },
      ),
    ).toBe(false);
  });
});

describe("allocation rules", () => {
  it("counts only available, non-damaged stock for the chosen bucket", () => {
    expect(
      availableForAllocation(balances, "centre-1", {
        itemType: "BLANKET",
        condition: "GOOD",
      }),
    ).toBe(10);
    expect(
      availableForAllocation(balances, "centre-1", {
        itemType: "BLANKET",
        condition: "DAMAGED",
      }),
    ).toBe(0);
  });

  it("allows allocation within remaining need and available stock", () => {
    expect(
      validateAllocation(
        request(),
        {
          centreId: "centre-1",
          itemType: "BLANKET",
          condition: "GOOD",
          quantity: 10,
        },
        balances,
      ),
    ).toEqual([]);
    expect(remainingToAllocate(request())).toBe(10);
  });

  it("blocks allocation above available stock", () => {
    const issues = validateAllocation(
      request({ quantity: 30, allocatedQuantity: 0 }),
      {
        centreId: "centre-1",
        itemType: "BLANKET",
        condition: "GOOD",
        quantity: 11,
      },
      balances,
    );
    expect(issues[0]?.field).toBe("quantity");
  });

  it("blocks allocation above the remaining need", () => {
    const issues = validateAllocation(
      request({ quantity: 15, allocatedQuantity: 10 }),
      {
        centreId: "centre-1",
        itemType: "BLANKET",
        condition: "GOOD",
        quantity: 6,
      },
      balances,
    );
    expect(issues[0]?.message).toContain("remain unallocated");
  });

  it("blocks allocation for requests that are not approved", () => {
    const issues = validateAllocation(
      request({ status: "SUBMITTED" }),
      {
        centreId: "centre-1",
        itemType: "BLANKET",
        condition: "GOOD",
        quantity: 1,
      },
      balances,
    );
    expect(issues.some((issue) => issue.field === "form")).toBe(true);
  });

  it("blocks allocation of damaged stock", () => {
    const issues = validateAllocation(
      request({ quantity: 5, allocatedQuantity: 0 }),
      {
        centreId: "centre-1",
        itemType: "BLANKET",
        condition: "DAMAGED",
        quantity: 1,
      },
      balances,
    );
    expect(issues.some((issue) => issue.field === "condition")).toBe(true);
  });

  it("allows cancellation only before pickup and only once", () => {
    const allocation: Allocation = {
      allocationId: "alloc-1",
      requestId: "req-1",
      centreId: "centre-1",
      centreName: "Demo Centre",
      itemType: "BLANKET",
      condition: "GOOD",
      quantity: 10,
      status: "RESERVED",
      taskId: "task-1",
      createdAt: "2026-12-01T00:00:00.000Z",
      updatedAt: "2026-12-01T00:00:00.000Z",
    };
    expect(validateAllocationCancellation(allocation, task())).toEqual([]);
    expect(
      validateAllocationCancellation(
        allocation,
        task({ status: "CLAIMED", volunteerId: "vol-1" }),
      ),
    ).toEqual([]);
    expect(
      validateAllocationCancellation(
        allocation,
        task({ status: "PICKED_UP" }),
      ).some((issue) => /return workflow/i.test(issue.message)),
    ).toBe(true);
    expect(
      validateAllocationCancellation(
        { ...allocation, status: "RELEASED" },
        task(),
      ).some((issue) => /already been released/i.test(issue.message)),
    ).toBe(true);
    expect(
      validateAllocationCancellation(allocation, undefined).length,
    ).toBeGreaterThan(0);
  });
});

describe("delivery task rules", () => {
  it("allows only open, unclaimed tasks to be claimed", () => {
    expect(taskCanBeClaimed(task())).toBe(true);
    expect(
      taskCanBeClaimed(task({ status: "CLAIMED", volunteerId: "vol-1" })),
    ).toBe(false);
  });

  it("returns the next volunteer action through the full lifecycle", () => {
    expect(nextVolunteerAction(task({ status: "CLAIMED" }))).toBe("PICKED_UP");
    expect(nextVolunteerAction(task({ status: "PICKED_UP" }))).toBe(
      "IN_TRANSIT",
    );
    expect(nextVolunteerAction(task({ status: "IN_TRANSIT" }))).toBe(
      "AWAITING_RECEIPT_CONFIRMATION",
    );
    expect(
      nextVolunteerAction(task({ status: "AWAITING_RECEIPT_CONFIRMATION" })),
    ).toBeNull();
    expect(nextVolunteerAction(task({ status: "COMPLETED" }))).toBeNull();
  });

  it("requires shelter receipt confirmation only while awaiting receipt", () => {
    expect(
      taskNeedsReceiptConfirmation(
        task({ status: "AWAITING_RECEIPT_CONFIRMATION" }),
      ),
    ).toBe(true);
    expect(taskNeedsReceiptConfirmation(task({ status: "IN_TRANSIT" }))).toBe(
      false,
    );
    expect(
      taskNeedsReceiptConfirmation(
        task({ status: "COMPLETED", receivedQuantity: 10 }),
      ),
    ).toBe(false);
  });

  it("blocks invalid transitions and volunteer completion", () => {
    expect(isVolunteerStatusUpdateAllowed("CLAIMED", "IN_TRANSIT")).toBe(false);
    expect(
      isVolunteerStatusUpdateAllowed(
        "AWAITING_RECEIPT_CONFIRMATION",
        "PICKED_UP",
      ),
    ).toBe(false);
    expect(isVolunteerStatusUpdateAllowed("CLAIMED", "PICKED_UP")).toBe(true);
    expect(
      isVolunteerStatusUpdateAllowed(
        "IN_TRANSIT",
        "AWAITING_RECEIPT_CONFIRMATION",
      ),
    ).toBe(true);
    // COMPLETED is not part of the volunteer update schema at all.
    expect(
      validateTaskStatusUpdate({ status: "COMPLETED" as never }).length,
    ).toBeGreaterThan(0);
  });

  it("requires a note for failed or returned tasks", () => {
    expect(
      validateTaskStatusUpdate({ status: "FAILED" }).length,
    ).toBeGreaterThan(0);
    expect(
      validateTaskStatusUpdate({
        status: "RETURNED",
        notes: "Items returned to the centre desk",
      }),
    ).toEqual([]);
  });

  it("validates shelter receipts including short and damaged deliveries", () => {
    const awaiting = task({
      status: "AWAITING_RECEIPT_CONFIRMATION",
      expectedQuantity: 12,
    });
    expect(
      validateTaskReceipt(awaiting, {
        receivedQuantity: 12,
        missingQuantity: 0,
        damagedQuantity: 0,
      }),
    ).toEqual([]);
    expect(
      validateTaskReceipt(awaiting, {
        receivedQuantity: 10,
        missingQuantity: 2,
        damagedQuantity: 1,
        notes: "One torn blanket, two missing",
      }),
    ).toEqual([]);
    expect(
      validateTaskReceipt(awaiting, {
        receivedQuantity: 10,
        missingQuantity: 1,
        damagedQuantity: 0,
      }).length,
    ).toBeGreaterThan(0);
    expect(
      validateTaskReceipt(awaiting, {
        receivedQuantity: 10,
        missingQuantity: 2,
        damagedQuantity: 11,
      }).some((issue) => issue.field === "damagedQuantity"),
    ).toBe(true);
    expect(
      validateTaskReceipt(task({ status: "IN_TRANSIT" }), {
        receivedQuantity: 10,
        missingQuantity: 0,
        damagedQuantity: 0,
      }).some((issue) => issue.field === "form"),
    ).toBe(true);
  });

  it("detects short receipts", () => {
    expect(isShortReceipt(task(), 9)).toBe(true);
    expect(isShortReceipt(task(), 10)).toBe(false);
  });
});

describe("donation stage tracking", () => {
  it("maps statuses to completed stages", () => {
    expect(donationStageIndex("PENDING_VERIFICATION")).toBe(1);
    expect(donationStageIndex("RECEIVED")).toBe(2);
    expect(donationStageIndex("VERIFIED")).toBe(3);
    expect(donationStageIndex("AVAILABLE")).toBe(4);
    expect(donationStageIndex("PARTIALLY_ALLOCATED")).toBe(5);
    expect(donationStageIndex("DELIVERED")).toBe(6);
    expect(donationStageIndex("REJECTED")).toBe(0);
  });
});
