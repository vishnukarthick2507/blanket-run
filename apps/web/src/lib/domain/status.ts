import type {
  DonationCondition,
  ItemType,
  VerifiedCondition,
} from "@blanket-run/shared";
import type {
  AllocationStatus,
  AuditEvent,
  DonationStatus,
  LedgerEntryType,
  OrganisationApprovalStatus,
  OrganisationType,
  RequestStatus,
  RequestUrgency,
  Role,
  TaskStatus,
} from "@/lib/types";

export type Tone = "neutral" | "green" | "amber" | "red" | "blue";

export interface StatusMeta {
  label: string;
  tone: Tone;
  description?: string;
}

export const ROLE_LABELS: Record<Role, string> = {
  DONOR: "Donor",
  NGO_ADMIN: "NGO admin",
  CENTRE_STAFF: "Collection centre staff",
  SHELTER_STAFF: "Shelter staff",
  VOLUNTEER: "Volunteer",
  PLATFORM_ADMIN: "Platform admin",
};

export const ROLE_HOME: Record<Role, string> = {
  DONOR: "/donor",
  NGO_ADMIN: "/centre",
  CENTRE_STAFF: "/centre",
  SHELTER_STAFF: "/shelter",
  VOLUNTEER: "/volunteer",
  PLATFORM_ADMIN: "/admin",
};

export const ITEM_TYPE_LABELS: Record<ItemType, string> = {
  BLANKET: "Blanket",
  JACKET: "Jacket",
};

export const DONATION_CONDITION_LABELS: Record<DonationCondition, string> = {
  NEW: "New",
  GENTLY_USED: "Gently used",
};

export const VERIFIED_CONDITION_LABELS: Record<VerifiedCondition, string> = {
  GOOD: "Good",
  USABLE: "Usable",
  DAMAGED: "Damaged",
};

export const DONATION_STATUS: Record<DonationStatus, StatusMeta> = {
  PENDING_VERIFICATION: {
    label: "Pending verification",
    tone: "amber",
    description: "Waiting for a collection centre to receive the items.",
  },
  RECEIVED: {
    label: "Received",
    tone: "blue",
    description:
      "The centre recorded the physical receipt. Verification is next.",
  },
  VERIFIED: {
    label: "Verified",
    tone: "green",
    description:
      "The centre verified the accepted items. Availability posting is next.",
  },
  AVAILABLE: {
    label: "Available",
    tone: "green",
    description: "Verified items are available for shelter requests.",
  },
  PARTIALLY_ALLOCATED: {
    label: "Partially allocated",
    tone: "amber",
    description: "Some verified items are reserved or delivered.",
  },
  FULLY_ALLOCATED: {
    label: "Fully allocated",
    tone: "amber",
    description: "All verified items are reserved for delivery.",
  },
  DELIVERED: {
    label: "Delivered",
    tone: "green",
    description: "Shelters confirmed receipt of the items.",
  },
  REJECTED: {
    label: "Rejected",
    tone: "red",
    description:
      "The centre did not accept the items. They did not enter stock.",
  },
  CANCELLED: {
    label: "Cancelled",
    tone: "neutral",
    description: "This pledge was cancelled.",
  },
};

export const REQUEST_STATUS: Record<RequestStatus, StatusMeta> = {
  SUBMITTED: {
    label: "Submitted",
    tone: "amber",
    description: "Waiting for review.",
  },
  UNDER_REVIEW: {
    label: "Under review",
    tone: "blue",
    description: "A reviewer is checking the request.",
  },
  APPROVED: {
    label: "Approved",
    tone: "green",
    description: "Ready for stock allocation.",
  },
  PARTIALLY_ALLOCATED: {
    label: "Partially allocated",
    tone: "amber",
    description: "Some items are reserved. More stock is needed for the rest.",
  },
  FULLY_ALLOCATED: {
    label: "Fully allocated",
    tone: "green",
    description: "All requested items are reserved for delivery.",
  },
  FULFILLED: {
    label: "Fulfilled",
    tone: "green",
    description: "The shelter confirmed receipt.",
  },
  REJECTED: {
    label: "Rejected",
    tone: "red",
    description: "The request was rejected.",
  },
  CANCELLED: {
    label: "Cancelled",
    tone: "neutral",
    description: "The request was cancelled.",
  },
};

export const URGENCY_LABELS: Record<RequestUrgency, string> = {
  LOW: "Low",
  NORMAL: "Normal",
  HIGH: "High",
  URGENT: "Urgent",
};

export const TASK_STATUS: Record<TaskStatus, StatusMeta> = {
  OPEN: {
    label: "Open",
    tone: "amber",
    description: "Open for a volunteer to claim.",
  },
  CLAIMED: {
    label: "Claimed",
    tone: "blue",
    description: "Assigned. Pick up the items from the centre.",
  },
  PICKED_UP: {
    label: "Picked up",
    tone: "blue",
    description: "Items collected from the centre.",
  },
  IN_TRANSIT: {
    label: "In transit",
    tone: "blue",
    description: "On the way to the shelter.",
  },
  AWAITING_RECEIPT_CONFIRMATION: {
    label: "Awaiting receipt confirmation",
    tone: "amber",
    description:
      "Handed over at the shelter. Shelter staff must confirm the quantities received.",
  },
  COMPLETED: {
    label: "Completed",
    tone: "green",
    description: "The shelter confirmed receipt. The delivery is complete.",
  },
  CANCELLED: { label: "Cancelled", tone: "neutral" },
  FAILED: { label: "Failed", tone: "red" },
  RETURNED: {
    label: "Returned",
    tone: "red",
    description: "Items returned to the centre.",
  },
};

export const ALLOCATION_STATUS: Record<AllocationStatus, StatusMeta> = {
  RESERVED: {
    label: "Reserved",
    tone: "amber",
    description: "Stock is reserved and awaits a volunteer.",
  },
  IN_TRANSIT: {
    label: "In transit",
    tone: "blue",
    description: "A volunteer is delivering the items.",
  },
  DELIVERED: {
    label: "Delivered",
    tone: "green",
    description: "The shelter confirmed receipt.",
  },
  RELEASED: {
    label: "Released",
    tone: "neutral",
    description: "The reservation was released back to stock.",
  },
};

export const LEDGER_ENTRY_LABELS: Record<LedgerEntryType, StatusMeta> = {
  RECEIPT: { label: "Receipt", tone: "green" },
  RESERVATION: { label: "Reservation", tone: "amber" },
  RELEASE: { label: "Release", tone: "neutral" },
  DELIVERY: { label: "Delivery", tone: "green" },
  ADJUSTMENT: { label: "Adjustment", tone: "blue" },
  RETURN: { label: "Return", tone: "blue" },
  WRITE_OFF: { label: "Write-off", tone: "red" },
};

export const ORG_TYPE_LABELS: Record<OrganisationType, string> = {
  COLLECTION_CENTRE: "Collection centre",
  SHELTER: "Shelter",
  NGO: "NGO",
};

export const ORG_APPROVAL: Record<OrganisationApprovalStatus, StatusMeta> = {
  PENDING: { label: "Pending approval", tone: "amber" },
  APPROVED: { label: "Approved", tone: "green" },
  REJECTED: { label: "Rejected", tone: "red" },
};

export const AUDIT_OUTCOME: Record<AuditEvent["outcome"], StatusMeta> = {
  SUCCESS: { label: "Success", tone: "green" },
  DENIED: { label: "Denied", tone: "red" },
  FAILED: { label: "Failed", tone: "red" },
};
