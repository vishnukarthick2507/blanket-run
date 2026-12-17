import {
  ReturnVerificationSchema,
  TaskReceiptSchema,
  TaskStatusUpdateSchema,
  VerifyDonationSchema,
  type AllocationCreateInput,
  type ReceiveDonationInput,
  type ReturnVerificationInput,
  type TaskReceiptInput,
  type TaskStatusUpdateInput,
  type VerifyDonationInput,
} from "@blanket-run/shared";
import type {
  Allocation,
  DeliveryTask,
  Donation,
  InventoryBalance,
  ShelterRequest,
  TaskStatus,
} from "@/lib/types";

export type ValidationIssue = { field: string; message: string };

type SchemaIssuesResult =
  | { success: true }
  | {
      success: false;
      error: {
        issues: Array<{
          path: Array<string | number | symbol>;
          message: string;
        }>;
      };
    };

function issuesFromSchema(result: SchemaIssuesResult): ValidationIssue[] {
  if (result.success) return [];
  return result.error.issues.map((issue) => ({
    field:
      typeof issue.path[0] === "string"
        ? issue.path[0]
        : String(issue.path[0] ?? "form"),
    message: issue.message,
  }));
}

function uniqueIssues(issues: ValidationIssue[]): ValidationIssue[] {
  const seen = new Set<string>();
  return issues.filter((issue) => {
    const key = `${issue.field}:${issue.message}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function validateReceive(
  donation: Donation,
  input: ReceiveDonationInput,
): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  if (donation.status !== "PENDING_VERIFICATION") {
    issues.push({
      field: "form",
      message: "Only pending donations can be received.",
    });
  }
  if (input.receivedQuantity < 1) {
    issues.push({
      field: "receivedQuantity",
      message: "Enter the quantity received.",
    });
  }
  if (input.receivedQuantity > donation.quantity * 2) {
    issues.push({
      field: "receivedQuantity",
      message: "The received quantity looks too high for this pledge.",
    });
  }
  return issues;
}

export function rejectedQuantityFor(
  receivedQuantity: number,
  verifiedQuantity: number,
): number {
  return Math.max(0, receivedQuantity - verifiedQuantity);
}

/**
 * Validates a centre verification against the recorded receipt and the shared
 * schema. Accepted and rejected quantities must add up to the received
 * quantity. A zero verified quantity never enters stock, and damaged items can
 * never be accepted as usable stock.
 */
export function validateVerify(
  donation: Donation,
  input: VerifyDonationInput,
): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  if (donation.status !== "RECEIVED") {
    issues.push({
      field: "form",
      message: "Only received donations can be verified.",
    });
  }
  const received = donation.receivedQuantity ?? 0;
  if (
    donation.receivedQuantity !== undefined &&
    input.receivedQuantity !== donation.receivedQuantity
  ) {
    issues.push({
      field: "receivedQuantity",
      message: `Received quantity must match the recorded receipt (${received}).`,
    });
  }
  const parsed = VerifyDonationSchema.safeParse(input);
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      issues.push({
        field:
          typeof issue.path[0] === "string"
            ? issue.path[0]
            : String(issue.path[0] ?? "form"),
        message: issue.message,
      });
    }
  }
  return uniqueIssues(issues);
}

/**
 * Checks that a verified donation can move from VERIFIED to AVAILABLE.
 * Only an accepted, non-damaged verified quantity can be posted to stock.
 */
export function validateMakeDonationAvailable(
  donation: Donation,
): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  if (donation.status !== "VERIFIED") {
    issues.push({
      field: "form",
      message: "Only verified donations can move to available stock.",
    });
  }
  if ((donation.verifiedQuantity ?? 0) < 1) {
    issues.push({
      field: "verifiedQuantity",
      message: "A donation with zero verified quantity cannot become stock.",
    });
  }
  if (
    donation.verifiedCondition === "DAMAGED" ||
    donation.verifiedCondition === undefined
  ) {
    issues.push({
      field: "condition",
      message: "Only good or usable verified items can become available stock.",
    });
  }
  return issues;
}

export function availableForAllocation(
  balances: InventoryBalance[],
  centreId: string,
  input: Pick<AllocationCreateInput, "itemType" | "condition">,
): number {
  return balances
    .filter(
      (balance) =>
        balance.centreId === centreId &&
        balance.itemType === input.itemType &&
        balance.condition === input.condition &&
        balance.condition !== "DAMAGED",
    )
    .reduce((total, balance) => total + Math.max(0, balance.availableQty), 0);
}

export function validateAllocation(
  request: ShelterRequest,
  input: AllocationCreateInput,
  balances: InventoryBalance[],
): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  if (!["APPROVED", "PARTIALLY_ALLOCATED"].includes(request.status)) {
    issues.push({
      field: "form",
      message:
        "Stock can be allocated only to approved requests that still need items.",
    });
  }
  if (input.itemType !== request.itemType) {
    issues.push({
      field: "itemType",
      message: "The item type must match the request.",
    });
  }
  const remaining = remainingToAllocate(request);
  if (input.quantity > remaining) {
    issues.push({
      field: "quantity",
      message: `Only ${remaining} item(s) remain unallocated on this request.`,
    });
  }
  if (input.condition === "DAMAGED") {
    issues.push({
      field: "condition",
      message: "Damaged items cannot be allocated.",
    });
  }
  const available = availableForAllocation(balances, input.centreId, input);
  if (input.quantity > available) {
    issues.push({
      field: "quantity",
      message: `Only ${available} item(s) are available in this stock bucket.`,
    });
  }
  return issues;
}

export function remainingToAllocate(request: ShelterRequest): number {
  return Math.max(0, request.quantity - request.allocatedQuantity);
}

/**
 * Delivery lifecycle:
 * OPEN -> CLAIMED -> PICKED_UP -> IN_TRANSIT ->
 * AWAITING_RECEIPT_CONFIRMATION -> COMPLETED
 * Volunteers can move a task as far as AWAITING_RECEIPT_CONFIRMATION.
 * COMPLETED is set only by an authorised shelter receipt confirmation.
 */
export const TASK_TRANSITIONS: Partial<Record<TaskStatus, TaskStatus>> = {
  OPEN: "CLAIMED",
  CLAIMED: "PICKED_UP",
  PICKED_UP: "IN_TRANSIT",
  IN_TRANSIT: "AWAITING_RECEIPT_CONFIRMATION",
  AWAITING_RECEIPT_CONFIRMATION: "COMPLETED",
};

export const VOLUNTEER_TASK_UPDATES: Array<TaskStatusUpdateInput["status"]> = [
  "PICKED_UP",
  "IN_TRANSIT",
  "AWAITING_RECEIPT_CONFIRMATION",
];

export const TASK_ACTION_LABELS: Record<
  TaskStatusUpdateInput["status"],
  string
> = {
  PICKED_UP: "Confirm pickup",
  IN_TRANSIT: "Start delivery",
  AWAITING_RECEIPT_CONFIRMATION: "Confirm handover at shelter",
  FAILED: "Mark as failed",
  RETURNED: "Mark as returned to centre",
};

export const ACTIVE_TASK_STATUSES: TaskStatus[] = [
  "CLAIMED",
  "PICKED_UP",
  "IN_TRANSIT",
  "AWAITING_RECEIPT_CONFIRMATION",
];

export function nextVolunteerAction(
  task: DeliveryTask,
): TaskStatusUpdateInput["status"] | null {
  if (task.status === "CLAIMED") return "PICKED_UP";
  if (task.status === "PICKED_UP") return "IN_TRANSIT";
  if (task.status === "IN_TRANSIT") return "AWAITING_RECEIPT_CONFIRMATION";
  return null;
}

/** Server-side style guard for volunteer status updates. */
export function isVolunteerStatusUpdateAllowed(
  current: TaskStatus,
  next: TaskStatusUpdateInput["status"],
): boolean {
  if (next === "FAILED" || next === "RETURNED") {
    return ["CLAIMED", "PICKED_UP", "IN_TRANSIT"].includes(current);
  }
  return TASK_TRANSITIONS[current] === next;
}

export function taskCanBeClaimed(task: DeliveryTask): boolean {
  return task.status === "OPEN" && !task.volunteerId;
}

/**
 * Volunteer eligibility for claiming a task: an active volunteer account and a
 * task that is open with no existing assignment.
 */
export function isVolunteerEligibleForTask(
  task: DeliveryTask,
  volunteer: { role: string; active?: boolean },
): boolean {
  return (
    volunteer.role === "VOLUNTEER" &&
    volunteer.active !== false &&
    taskCanBeClaimed(task)
  );
}

export function taskNeedsReceiptConfirmation(task: DeliveryTask): boolean {
  return task.status === "AWAITING_RECEIPT_CONFIRMATION";
}

export function isShortReceipt(
  task: DeliveryTask,
  receivedQuantity: number,
): boolean {
  return receivedQuantity < task.expectedQuantity;
}

/**
 * Validates a shelter receipt confirmation. Missing and damaged quantities
 * are recorded explicitly. Goods that are missing or damaged never return to
 * available stock from this step.
 */
export function validateTaskReceipt(
  task: DeliveryTask,
  input: TaskReceiptInput,
): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  if (task.status !== "AWAITING_RECEIPT_CONFIRMATION") {
    issues.push({
      field: "form",
      message:
        "Only deliveries that are awaiting receipt confirmation can be completed.",
    });
  }
  if (input.receivedQuantity > task.expectedQuantity) {
    issues.push({
      field: "receivedQuantity",
      message: `The expected delivery is ${task.expectedQuantity} item(s). Received quantity cannot be higher.`,
    });
  }
  if (
    input.receivedQuantity + input.missingQuantity !==
    task.expectedQuantity
  ) {
    issues.push({
      field: "missingQuantity",
      message: `Received and missing quantities must add up to the expected quantity (${task.expectedQuantity}).`,
    });
  }
  const parsed = TaskReceiptSchema.safeParse(input);
  issues.push(...issuesFromSchema(parsed));
  return uniqueIssues(issues);
}

export function validateTaskStatusUpdate(
  input: TaskStatusUpdateInput,
): ValidationIssue[] {
  const parsed = TaskStatusUpdateSchema.safeParse(input);
  if (parsed.success) return [];
  return parsed.error.issues.map((issue) => ({
    field:
      typeof issue.path[0] === "string"
        ? issue.path[0]
        : String(issue.path[0] ?? "form"),
    message: issue.message,
  }));
}

/**
 * Validates centre verification of physically returned goods. Quantities must
 * cover the expected task quantity; usable + damaged must equal the physical
 * return count. Missing or damaged goods need an audit note.
 */
export function validateReturnVerification(
  task: DeliveryTask,
  input: ReturnVerificationInput,
): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  if (task.status !== "RETURNED") {
    issues.push({
      field: "form",
      message: "Only returned tasks can be verified by the centre.",
    });
  }
  if (task.returnVerifiedAt) {
    issues.push({
      field: "form",
      message: "This return has already been verified.",
    });
  }
  if (
    input.receivedQuantity + input.missingQuantity !==
    task.expectedQuantity
  ) {
    issues.push({
      field: "missingQuantity",
      message: `Physically returned and missing quantities must add up to the expected quantity (${task.expectedQuantity}).`,
    });
  }
  issues.push(...issuesFromSchema(ReturnVerificationSchema.safeParse(input)));
  return uniqueIssues(issues);
}

/**
 * Before pickup an allocation can release reserved stock. Once items are
 * picked up, the return workflow and centre verification are required first.
 */
export function validateAllocationCancellation(
  allocation: Allocation,
  task: DeliveryTask | undefined,
): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  if (allocation.status === "RELEASED") {
    issues.push({
      field: "form",
      message: "This allocation has already been released.",
    });
  }
  if (!task) {
    issues.push({
      field: "form",
      message: "No delivery task is linked to this allocation.",
    });
    return issues;
  }
  if (task.status !== "OPEN" && task.status !== "CLAIMED") {
    issues.push({
      field: "form",
      message:
        task.status === "PICKED_UP" ||
        task.status === "IN_TRANSIT" ||
        task.status === "AWAITING_RECEIPT_CONFIRMATION"
          ? "Items have already been picked up. Use the return workflow and centre return verification before stock can become available."
          : "This task can no longer be cancelled before pickup.",
    });
  }
  return issues;
}

export const DONATION_STAGES = [
  "Pledge submitted",
  "Physically received",
  "Verified by centre",
  "Available for requests",
  "Allocated to a shelter",
  "Delivered and confirmed",
] as const;

/** Returns the number of completed stages for the donation tracking view. */
export function donationStageIndex(status: Donation["status"]): number {
  switch (status) {
    case "PENDING_VERIFICATION":
      return 1;
    case "RECEIVED":
      return 2;
    case "VERIFIED":
      return 3;
    case "AVAILABLE":
      return 4;
    case "PARTIALLY_ALLOCATED":
    case "FULLY_ALLOCATED":
      return 5;
    case "DELIVERED":
      return 6;
    default:
      return 0;
  }
}
