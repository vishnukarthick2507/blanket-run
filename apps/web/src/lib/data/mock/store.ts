import {
  AllocationCancellationSchema,
  AllocationCreateSchema,
  MembershipActivationSchema,
  MembershipAssignSchema,
  MembershipRevokeSchema,
  MembershipUpdateSchema,
  TaskCancellationSchema,
  type AllocationCancellationInput,
  type AllocationCreateInput,
  type ContactMessageInput,
  type DonationSubmission,
  type InventoryAdjustmentInput,
  type MembershipActivationInput,
  type MembershipAssignInput,
  type MembershipRevokeInput,
  type MembershipUpdateInput,
  type OrganisationCreateInput,
  type OrganisationReviewInput,
  type ReceiveDonationInput,
  type ReturnVerificationInput,
  type ShelterRequest as ShelterRequestInput,
  type TaskCancellationInput,
  type TaskReceiptInput,
  type TaskStatusUpdateInput,
  type VerifyDonationInput,
} from "@blanket-run/shared";
import { ApiError } from "@/lib/api/client";
import { notImplementedMessage } from "@/lib/api/proposed-endpoints";
import {
  isVolunteerStatusUpdateAllowed,
  remainingToAllocate,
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
  AuditEvent,
  AuditQuery,
  DeliveryTask,
  Donation,
  DonationDetail,
  DonationEvent,
  DonationQuery,
  DonationStatus,
  InventoryBalance,
  LedgerEntry,
  MembershipRecord,
  Organisation,
  PageQuery,
  Paginated,
  RequestQuery,
  Role,
  ShelterRequest,
  TaskEvent,
  TaskQuery,
  UserProfile,
  UserSummary,
} from "@/lib/types";
import { DEFAULT_PAGE_SIZE } from "@/lib/data/provider";

/**
 * Development-only demo data. Every record here is fictional and clearly
 * labelled "Demo". It is never used when NEXT_PUBLIC_DATA_SOURCE=api.
 */

export interface MockActor {
  userId: string;
  name: string;
  email?: string;
  role: Role;
  active?: boolean;
  orgId?: string;
  centreId?: string;
  centreName?: string;
  shelterId?: string;
  shelterName?: string;
}

interface SchemaIssues {
  issues: ReadonlyArray<{ path: ReadonlyArray<PropertyKey>; message: string }>;
}

function validationDetails(
  error: SchemaIssues,
): Array<{ field?: string; message: string }> {
  return error.issues.map((issue) => {
    const field = typeof issue.path[0] === "string" ? issue.path[0] : undefined;
    return field
      ? { field, message: issue.message }
      : { message: issue.message };
  });
}

const CENTRE_ID = "centre-demo-chennai";
const CENTRE_NAME = "Demo Centre — Chennai Central";
const CENTRE_ADDRESS = "12 Poonamallee High Road, Chennai (demo address)";
const SHELTER_ID = "org-demo-hope";
const SHELTER_NAME = "Demo Shelter — Hope Nights";

function iso(date: string): string {
  return new Date(date).toISOString();
}

function pageOf<T>(items: T[], query: PageQuery = {}): Paginated<T> {
  const pageSize = Math.min(
    Math.max(query.pageSize ?? DEFAULT_PAGE_SIZE, 1),
    100,
  );
  const start = query.nextToken ? Number.parseInt(query.nextToken, 10) || 0 : 0;
  const page = items.slice(start, start + pageSize);
  const next =
    start + pageSize < items.length ? String(start + pageSize) : null;
  return { items: page, nextToken: next };
}

function seedState() {
  const organisations: Organisation[] = [
    {
      orgId: "org-demo-chennai",
      name: CENTRE_NAME,
      type: "COLLECTION_CENTRE",
      city: "Chennai",
      contactEmail: "chennai.centre@demo.blanketrun.local",
      description: "Demo collection centre record. Not a confirmed partner.",
      approvalStatus: "APPROVED",
      createdAt: iso("2026-11-01T09:00:00Z"),
      updatedAt: iso("2026-11-02T10:00:00Z"),
    },
    {
      orgId: SHELTER_ID,
      name: SHELTER_NAME,
      type: "SHELTER",
      city: "Chennai",
      contactEmail: "hope.shelter@demo.blanketrun.local",
      description: "Demo shelter record. Not a confirmed partner.",
      approvalStatus: "APPROVED",
      createdAt: iso("2026-11-03T09:00:00Z"),
      updatedAt: iso("2026-11-04T10:00:00Z"),
    },
    {
      orgId: "org-demo-riverbank",
      name: "Demo Shelter — Riverbank",
      type: "SHELTER",
      city: "Tiruchirapalli",
      contactEmail: "riverbank@demo.blanketrun.local",
      description: "Demo pending organisation for the approval screen.",
      approvalStatus: "PENDING",
      createdAt: iso("2026-12-10T09:00:00Z"),
      updatedAt: iso("2026-12-10T09:00:00Z"),
    },
    {
      orgId: "org-demo-coimbatore",
      name: "Demo Centre — Coimbatore West",
      type: "COLLECTION_CENTRE",
      city: "Coimbatore",
      contactEmail: "coimbatore@demo.blanketrun.local",
      description: "Demo pending organisation for the approval screen.",
      approvalStatus: "PENDING",
      createdAt: iso("2026-12-12T09:00:00Z"),
      updatedAt: iso("2026-12-12T09:00:00Z"),
    },
    {
      orgId: "org-demo-warmth",
      name: "Demo NGO — Warmth Circle",
      type: "NGO",
      city: "Madurai",
      contactEmail: "warmth@demo.blanketrun.local",
      description: "Demo rejected organisation for the approval screen.",
      approvalStatus: "REJECTED",
      reviewReason:
        "Registration details were not attached in the demo record.",
      createdAt: iso("2026-12-01T09:00:00Z"),
      updatedAt: iso("2026-12-03T09:00:00Z"),
    },
  ];

  const users: UserSummary[] = [
    {
      userId: "user-demo-donor",
      name: "Demo Donor — Asha Rao",
      email: "asha@demo.blanketrun.local",
      role: "DONOR",
      status: "ACTIVE",
      createdAt: iso("2026-11-05T09:00:00Z"),
    },
    {
      userId: "user-demo-centre",
      name: "Demo Centre Staff — Karthik Subramanian",
      email: "karthik@demo.blanketrun.local",
      role: "CENTRE_STAFF",
      organisationName: CENTRE_NAME,
      status: "ACTIVE",
      createdAt: iso("2026-11-05T09:00:00Z"),
    },
    {
      userId: "user-demo-shelter",
      name: "Demo Shelter Staff — Meera Nair",
      email: "meera@demo.blanketrun.local",
      role: "SHELTER_STAFF",
      organisationName: SHELTER_NAME,
      status: "ACTIVE",
      createdAt: iso("2026-11-05T09:00:00Z"),
    },
    {
      userId: "user-demo-volunteer",
      name: "Demo Volunteer — Ravi Kumar",
      email: "ravi@demo.blanketrun.local",
      role: "VOLUNTEER",
      status: "ACTIVE",
      createdAt: iso("2026-11-06T09:00:00Z"),
    },
    {
      userId: "user-demo-admin",
      name: "Demo Platform Admin — Priya Menon",
      email: "priya@demo.blanketrun.local",
      role: "PLATFORM_ADMIN",
      status: "ACTIVE",
      createdAt: iso("2026-11-01T09:00:00Z"),
    },
    {
      userId: "user-demo-riverbank",
      name: "Demo Shelter Staff — Suresh Iyer",
      email: "suresh@demo.blanketrun.local",
      role: "SHELTER_STAFF",
      organisationName: "Demo Shelter — Riverbank",
      status: "INVITED",
      createdAt: iso("2026-12-10T09:00:00Z"),
    },
  ];

  const donationEvents: DonationEvent[] = [
    {
      eventId: "ev-1001",
      donationId: "don-1001",
      type: "SUBMITTED",
      description:
        "Donor submitted the pledge. Waiting for the collection centre.",
      actorRole: "DONOR",
      createdAt: iso("2026-12-14T10:15:00Z"),
    },
    {
      eventId: "ev-1002",
      donationId: "don-1002",
      type: "SUBMITTED",
      description:
        "Donor submitted the pledge. Waiting for the collection centre.",
      actorRole: "DONOR",
      createdAt: iso("2026-12-15T16:40:00Z"),
    },
    {
      eventId: "ev-1003",
      donationId: "don-1003",
      type: "SUBMITTED",
      description: "Donor submitted the pledge.",
      actorRole: "DONOR",
      createdAt: iso("2026-12-11T09:30:00Z"),
    },
    {
      eventId: "ev-1004",
      donationId: "don-1003",
      type: "RECEIVED",
      description: "Centre staff recorded physical receipt of 25 items.",
      actorRole: "CENTRE_STAFF",
      createdAt: iso("2026-12-12T11:00:00Z"),
    },
    {
      eventId: "ev-1005",
      donationId: "don-1004",
      type: "SUBMITTED",
      description: "Donor submitted the pledge.",
      actorRole: "DONOR",
      createdAt: iso("2026-12-05T08:00:00Z"),
    },
    {
      eventId: "ev-1006",
      donationId: "don-1004",
      type: "RECEIVED",
      description: "Centre staff recorded physical receipt of 30 items.",
      actorRole: "CENTRE_STAFF",
      createdAt: iso("2026-12-06T10:30:00Z"),
    },
    {
      eventId: "ev-1007",
      donationId: "don-1004",
      type: "VERIFIED",
      description: "Centre staff verified 30 items in good condition.",
      actorRole: "CENTRE_STAFF",
      createdAt: iso("2026-12-06T15:10:00Z"),
    },
    {
      eventId: "ev-1008",
      donationId: "don-1005",
      type: "SUBMITTED",
      description: "Donor submitted the pledge.",
      actorRole: "DONOR",
      createdAt: iso("2026-12-07T08:00:00Z"),
    },
    {
      eventId: "ev-1009",
      donationId: "don-1005",
      type: "RECEIVED",
      description: "Centre staff recorded physical receipt of 15 items.",
      actorRole: "CENTRE_STAFF",
      createdAt: iso("2026-12-08T10:00:00Z"),
    },
    {
      eventId: "ev-1010",
      donationId: "don-1005",
      type: "VERIFIED",
      description: "Centre staff verified 15 items in good condition.",
      actorRole: "CENTRE_STAFF",
      createdAt: iso("2026-12-08T14:20:00Z"),
    },
    {
      eventId: "ev-1011",
      donationId: "don-1006",
      type: "SUBMITTED",
      description: "Donor submitted the pledge.",
      actorRole: "DONOR",
      createdAt: iso("2026-12-13T09:00:00Z"),
    },
    {
      eventId: "ev-1012",
      donationId: "don-1006",
      type: "RECEIVED",
      description: "Centre staff recorded physical receipt of 18 items.",
      actorRole: "CENTRE_STAFF",
      createdAt: iso("2026-12-13T17:00:00Z"),
    },
    {
      eventId: "ev-1013",
      donationId: "don-1007",
      type: "SUBMITTED",
      description: "Donor submitted the pledge.",
      actorRole: "DONOR",
      createdAt: iso("2026-12-09T09:00:00Z"),
    },
    {
      eventId: "ev-1014",
      donationId: "don-1007",
      type: "RECEIVED",
      description: "Centre staff recorded physical receipt of 6 items.",
      actorRole: "CENTRE_STAFF",
      createdAt: iso("2026-12-09T16:00:00Z"),
    },
    {
      eventId: "ev-1015",
      donationId: "don-1007",
      type: "REJECTED",
      description:
        "All 6 items were damaged and rejected. They did not enter stock.",
      actorRole: "CENTRE_STAFF",
      createdAt: iso("2026-12-10T10:00:00Z"),
    },
    {
      eventId: "ev-1016",
      donationId: "don-1008",
      type: "SUBMITTED",
      description: "Donor submitted the pledge.",
      actorRole: "DONOR",
      createdAt: iso("2026-12-01T08:00:00Z"),
    },
    {
      eventId: "ev-1017",
      donationId: "don-1008",
      type: "RECEIVED",
      description: "Centre staff recorded physical receipt of 40 items.",
      actorRole: "CENTRE_STAFF",
      createdAt: iso("2026-12-02T10:00:00Z"),
    },
    {
      eventId: "ev-1018",
      donationId: "don-1008",
      type: "VERIFIED",
      description: "Centre staff verified 40 items in good condition.",
      actorRole: "CENTRE_STAFF",
      createdAt: iso("2026-12-02T15:00:00Z"),
    },
    {
      eventId: "ev-1019",
      donationId: "don-1008",
      type: "ALLOCATED",
      description: "24 verified blankets were reserved for shelter requests.",
      actorRole: "CENTRE_STAFF",
      createdAt: iso("2026-12-03T09:00:00Z"),
    },
    {
      eventId: "ev-1020",
      donationId: "don-1004",
      type: "AVAILABLE",
      description: "30 verified blankets were posted to available stock.",
      actorRole: "CENTRE_STAFF",
      createdAt: iso("2026-12-06T15:15:00Z"),
    },
    {
      eventId: "ev-1021",
      donationId: "don-1005",
      type: "AVAILABLE",
      description: "15 verified jackets were posted to available stock.",
      actorRole: "CENTRE_STAFF",
      createdAt: iso("2026-12-08T14:30:00Z"),
    },
    {
      eventId: "ev-1022",
      donationId: "don-1008",
      type: "AVAILABLE",
      description: "40 verified blankets were posted to available stock.",
      actorRole: "CENTRE_STAFF",
      createdAt: iso("2026-12-02T15:15:00Z"),
    },
  ];

  const donations: Donation[] = [
    {
      donationId: "don-1001",
      donorUserId: "user-demo-donor",
      donorName: "Demo Donor — Asha Rao",
      itemType: "BLANKET",
      quantity: 20,
      condition: "NEW",
      status: "PENDING_VERIFICATION",
      preferredCentreId: CENTRE_ID,
      centreId: CENTRE_ID,
      centreName: CENTRE_NAME,
      notes: "Packed in two clean bags.",
      version: 1,
      createdAt: iso("2026-12-14T10:15:00Z"),
      updatedAt: iso("2026-12-14T10:15:00Z"),
    },
    {
      donationId: "don-1002",
      donorUserId: "user-demo-donor",
      donorName: "Demo Donor — Asha Rao",
      itemType: "JACKET",
      quantity: 8,
      condition: "GENTLY_USED",
      status: "PENDING_VERIFICATION",
      preferredCentreId: CENTRE_ID,
      centreId: CENTRE_ID,
      centreName: CENTRE_NAME,
      notes: "Washed and folded.",
      version: 1,
      createdAt: iso("2026-12-15T16:40:00Z"),
      updatedAt: iso("2026-12-15T16:40:00Z"),
    },
    {
      donationId: "don-1003",
      donorUserId: "user-demo-donor",
      donorName: "Demo Donor — Asha Rao",
      itemType: "BLANKET",
      quantity: 25,
      condition: "GENTLY_USED",
      status: "RECEIVED",
      receivedQuantity: 25,
      preferredCentreId: CENTRE_ID,
      centreId: CENTRE_ID,
      centreName: CENTRE_NAME,
      notes: "Dropped off at the centre desk.",
      version: 2,
      createdAt: iso("2026-12-11T09:30:00Z"),
      updatedAt: iso("2026-12-12T11:00:00Z"),
    },
    {
      donationId: "don-1004",
      donorUserId: "user-demo-donor",
      donorName: "Demo Donor — Asha Rao",
      itemType: "BLANKET",
      quantity: 30,
      condition: "NEW",
      status: "AVAILABLE",
      receivedQuantity: 30,
      verifiedQuantity: 30,
      rejectedQuantity: 0,
      verifiedCondition: "GOOD",
      preferredCentreId: CENTRE_ID,
      centreId: CENTRE_ID,
      centreName: CENTRE_NAME,
      version: 3,
      createdAt: iso("2026-12-05T08:00:00Z"),
      updatedAt: iso("2026-12-06T15:10:00Z"),
    },
    {
      donationId: "don-1005",
      donorUserId: "user-demo-donor",
      donorName: "Demo Donor — Asha Rao",
      itemType: "JACKET",
      quantity: 15,
      condition: "NEW",
      status: "AVAILABLE",
      receivedQuantity: 15,
      verifiedQuantity: 15,
      rejectedQuantity: 0,
      verifiedCondition: "GOOD",
      preferredCentreId: CENTRE_ID,
      centreId: CENTRE_ID,
      centreName: CENTRE_NAME,
      version: 3,
      createdAt: iso("2026-12-07T08:00:00Z"),
      updatedAt: iso("2026-12-08T14:20:00Z"),
    },
    {
      donationId: "don-1006",
      donorUserId: "user-demo-donor",
      donorName: "Demo Donor — Asha Rao",
      itemType: "BLANKET",
      quantity: 18,
      condition: "GENTLY_USED",
      status: "RECEIVED",
      receivedQuantity: 18,
      preferredCentreId: CENTRE_ID,
      centreId: CENTRE_ID,
      centreName: CENTRE_NAME,
      notes: "Four items look worn.",
      version: 2,
      createdAt: iso("2026-12-13T09:00:00Z"),
      updatedAt: iso("2026-12-13T17:00:00Z"),
    },
    {
      donationId: "don-1007",
      donorUserId: "user-demo-donor",
      donorName: "Demo Donor — Asha Rao",
      itemType: "JACKET",
      quantity: 6,
      condition: "GENTLY_USED",
      status: "REJECTED",
      receivedQuantity: 6,
      verifiedQuantity: 0,
      rejectedQuantity: 6,
      verifiedCondition: "DAMAGED",
      preferredCentreId: CENTRE_ID,
      centreId: CENTRE_ID,
      centreName: CENTRE_NAME,
      staffNotes: "Zips and linings are torn.",
      version: 3,
      createdAt: iso("2026-12-09T09:00:00Z"),
      updatedAt: iso("2026-12-10T10:00:00Z"),
    },
    {
      donationId: "don-1008",
      donorUserId: "user-demo-donor",
      donorName: "Demo Donor — Asha Rao",
      itemType: "BLANKET",
      quantity: 40,
      condition: "NEW",
      status: "PARTIALLY_ALLOCATED",
      receivedQuantity: 40,
      verifiedQuantity: 40,
      rejectedQuantity: 0,
      verifiedCondition: "GOOD",
      preferredCentreId: CENTRE_ID,
      centreId: CENTRE_ID,
      centreName: CENTRE_NAME,
      version: 4,
      createdAt: iso("2026-12-01T08:00:00Z"),
      updatedAt: iso("2026-12-03T09:00:00Z"),
    },
  ];

  const inventory: InventoryBalance[] = [
    {
      centreId: CENTRE_ID,
      centreName: CENTRE_NAME,
      itemType: "BLANKET",
      condition: "GOOD",
      availableQty: 30,
      reservedQty: 24,
      deliveredQty: 10,
      updatedAt: iso("2026-12-12T09:00:00Z"),
    },
    {
      centreId: CENTRE_ID,
      centreName: CENTRE_NAME,
      itemType: "BLANKET",
      condition: "USABLE",
      availableQty: 8,
      reservedQty: 0,
      deliveredQty: 0,
      updatedAt: iso("2026-12-12T09:00:00Z"),
    },
    {
      centreId: CENTRE_ID,
      centreName: CENTRE_NAME,
      itemType: "JACKET",
      condition: "GOOD",
      availableQty: 20,
      reservedQty: 6,
      deliveredQty: 4,
      updatedAt: iso("2026-12-12T09:00:00Z"),
    },
    {
      centreId: CENTRE_ID,
      centreName: CENTRE_NAME,
      itemType: "JACKET",
      condition: "USABLE",
      availableQty: 5,
      reservedQty: 0,
      deliveredQty: 0,
      updatedAt: iso("2026-12-12T09:00:00Z"),
    },
  ];

  const ledger: LedgerEntry[] = [
    {
      entryId: "led-1001",
      centreId: CENTRE_ID,
      itemType: "BLANKET",
      condition: "GOOD",
      entryType: "RECEIPT",
      quantity: 40,
      referenceId: "don-1008",
      note: "Verified donation receipt",
      createdAt: iso("2026-12-02T15:00:00Z"),
    },
    {
      entryId: "led-1002",
      centreId: CENTRE_ID,
      itemType: "BLANKET",
      condition: "GOOD",
      entryType: "RECEIPT",
      quantity: 30,
      referenceId: "don-1004",
      note: "Verified donation receipt",
      createdAt: iso("2026-12-06T15:10:00Z"),
    },
    {
      entryId: "led-1003",
      centreId: CENTRE_ID,
      itemType: "JACKET",
      condition: "GOOD",
      entryType: "RECEIPT",
      quantity: 15,
      referenceId: "don-1005",
      note: "Verified donation receipt",
      createdAt: iso("2026-12-08T14:20:00Z"),
    },
    {
      entryId: "led-1004",
      centreId: CENTRE_ID,
      itemType: "BLANKET",
      condition: "GOOD",
      entryType: "RESERVATION",
      quantity: 12,
      referenceId: "alloc-1001",
      note: "Reserved for request req-1001",
      createdAt: iso("2026-12-10T09:00:00Z"),
    },
    {
      entryId: "led-1005",
      centreId: CENTRE_ID,
      itemType: "BLANKET",
      condition: "GOOD",
      entryType: "RESERVATION",
      quantity: 12,
      referenceId: "alloc-1002",
      note: "Reserved for request req-1001",
      createdAt: iso("2026-12-12T09:00:00Z"),
    },
    {
      entryId: "led-1006",
      centreId: CENTRE_ID,
      itemType: "BLANKET",
      condition: "GOOD",
      entryType: "DELIVERY",
      quantity: 10,
      referenceId: "alloc-1003",
      note: "Shelter confirmed receipt",
      createdAt: iso("2026-12-11T12:00:00Z"),
    },
    {
      entryId: "led-1007",
      centreId: CENTRE_ID,
      itemType: "JACKET",
      condition: "GOOD",
      entryType: "DELIVERY",
      quantity: 4,
      referenceId: "alloc-1006",
      note: "Shelter confirmed receipt",
      createdAt: iso("2026-12-09T12:00:00Z"),
    },
    {
      entryId: "led-1008",
      centreId: CENTRE_ID,
      itemType: "JACKET",
      condition: "GOOD",
      entryType: "RESERVATION",
      quantity: 6,
      referenceId: "alloc-1004",
      note: "Reserved for request req-1005",
      createdAt: iso("2026-12-13T09:00:00Z"),
    },
    {
      entryId: "led-1009",
      centreId: CENTRE_ID,
      itemType: "BLANKET",
      condition: "GOOD",
      entryType: "ADJUSTMENT",
      quantity: -3,
      referenceId: "adj-1001",
      note: "Demo write-off after water damage",
      createdAt: iso("2026-12-07T11:00:00Z"),
    },
  ];

  const allocations: Allocation[] = [
    {
      allocationId: "alloc-1001",
      requestId: "req-1001",
      centreId: CENTRE_ID,
      centreName: CENTRE_NAME,
      itemType: "BLANKET",
      condition: "GOOD",
      quantity: 12,
      status: "IN_TRANSIT",
      taskId: "task-1003",
      createdAt: iso("2026-12-10T09:00:00Z"),
      updatedAt: iso("2026-12-14T09:00:00Z"),
    },
    {
      allocationId: "alloc-1002",
      requestId: "req-1001",
      centreId: CENTRE_ID,
      centreName: CENTRE_NAME,
      itemType: "BLANKET",
      condition: "GOOD",
      quantity: 12,
      status: "RESERVED",
      taskId: "task-1001",
      createdAt: iso("2026-12-12T09:00:00Z"),
      updatedAt: iso("2026-12-12T09:00:00Z"),
    },
    {
      allocationId: "alloc-1003",
      requestId: "req-1003",
      centreId: CENTRE_ID,
      centreName: CENTRE_NAME,
      itemType: "BLANKET",
      condition: "GOOD",
      quantity: 10,
      status: "DELIVERED",
      taskId: "task-1004",
      createdAt: iso("2026-12-09T09:00:00Z"),
      updatedAt: iso("2026-12-11T12:00:00Z"),
    },
    {
      allocationId: "alloc-1004",
      requestId: "req-1005",
      centreId: CENTRE_ID,
      centreName: CENTRE_NAME,
      itemType: "JACKET",
      condition: "GOOD",
      quantity: 6,
      status: "RESERVED",
      taskId: "task-1002",
      createdAt: iso("2026-12-13T09:00:00Z"),
      updatedAt: iso("2026-12-13T09:00:00Z"),
    },
    {
      allocationId: "alloc-1006",
      requestId: "req-1003",
      centreId: CENTRE_ID,
      centreName: CENTRE_NAME,
      itemType: "JACKET",
      condition: "GOOD",
      quantity: 4,
      status: "DELIVERED",
      createdAt: iso("2026-12-08T09:00:00Z"),
      updatedAt: iso("2026-12-09T12:00:00Z"),
    },
  ];

  const requests: ShelterRequest[] = [
    {
      requestId: "req-1001",
      shelterOrgId: SHELTER_ID,
      shelterName: SHELTER_NAME,
      itemType: "BLANKET",
      quantity: 40,
      urgency: "HIGH",
      status: "PARTIALLY_ALLOCATED",
      neededBy: iso("2026-12-24T00:00:00Z"),
      deliveryArea: "Chennai — Central",
      notes: "For families at the night shelter.",
      allocatedQuantity: 24,
      fulfilledQuantity: 0,
      allocations: [],
      createdAt: iso("2026-12-08T09:00:00Z"),
      updatedAt: iso("2026-12-12T09:00:00Z"),
    },
    {
      requestId: "req-1002",
      shelterOrgId: SHELTER_ID,
      shelterName: SHELTER_NAME,
      itemType: "JACKET",
      quantity: 20,
      urgency: "NORMAL",
      status: "SUBMITTED",
      neededBy: iso("2026-12-30T00:00:00Z"),
      deliveryArea: "Chennai — Central",
      notes: "Winter jackets for adults.",
      allocatedQuantity: 0,
      fulfilledQuantity: 0,
      allocations: [],
      createdAt: iso("2026-12-15T09:00:00Z"),
      updatedAt: iso("2026-12-15T09:00:00Z"),
    },
    {
      requestId: "req-1003",
      shelterOrgId: SHELTER_ID,
      shelterName: SHELTER_NAME,
      itemType: "BLANKET",
      quantity: 10,
      urgency: "URGENT",
      status: "FULFILLED",
      neededBy: iso("2026-12-12T00:00:00Z"),
      deliveryArea: "Chennai — Central",
      allocatedQuantity: 10,
      fulfilledQuantity: 10,
      allocations: [],
      createdAt: iso("2026-12-06T09:00:00Z"),
      updatedAt: iso("2026-12-11T12:00:00Z"),
    },
    {
      requestId: "req-1004",
      shelterOrgId: SHELTER_ID,
      shelterName: SHELTER_NAME,
      itemType: "BLANKET",
      quantity: 15,
      urgency: "NORMAL",
      status: "APPROVED",
      neededBy: iso("2026-12-28T00:00:00Z"),
      deliveryArea: "Chennai — Central",
      notes: "Approved by the demo centre, waiting for stock allocation.",
      allocatedQuantity: 0,
      fulfilledQuantity: 0,
      allocations: [],
      createdAt: iso("2026-12-14T09:00:00Z"),
      updatedAt: iso("2026-12-14T15:00:00Z"),
    },
    {
      requestId: "req-1005",
      shelterOrgId: SHELTER_ID,
      shelterName: SHELTER_NAME,
      itemType: "JACKET",
      quantity: 6,
      urgency: "HIGH",
      status: "FULLY_ALLOCATED",
      neededBy: iso("2026-12-22T00:00:00Z"),
      deliveryArea: "Chennai — South",
      allocatedQuantity: 6,
      fulfilledQuantity: 0,
      allocations: [],
      createdAt: iso("2026-12-13T09:00:00Z"),
      updatedAt: iso("2026-12-13T09:00:00Z"),
    },
  ];

  const tasks: DeliveryTask[] = [
    {
      taskId: "task-1001",
      allocationId: "alloc-1002",
      requestId: "req-1001",
      centreId: CENTRE_ID,
      centreName: CENTRE_NAME,
      itemType: "BLANKET",
      quantity: 12,
      condition: "GOOD",
      status: "OPEN",
      deliveryArea: "Chennai — Central",
      expectedQuantity: 12,
      createdAt: iso("2026-12-12T09:30:00Z"),
      updatedAt: iso("2026-12-12T09:30:00Z"),
      events: [
        {
          eventId: "tev-1001",
          type: "OPEN",
          description: "Delivery task created from a stock reservation.",
          createdAt: iso("2026-12-12T09:30:00Z"),
        },
      ],
    },
    {
      taskId: "task-1002",
      allocationId: "alloc-1004",
      requestId: "req-1005",
      centreId: CENTRE_ID,
      centreName: CENTRE_NAME,
      itemType: "JACKET",
      quantity: 6,
      condition: "GOOD",
      status: "OPEN",
      deliveryArea: "Chennai — South",
      expectedQuantity: 6,
      createdAt: iso("2026-12-13T09:30:00Z"),
      updatedAt: iso("2026-12-13T09:30:00Z"),
      events: [
        {
          eventId: "tev-1002",
          type: "OPEN",
          description: "Delivery task created from a stock reservation.",
          createdAt: iso("2026-12-13T09:30:00Z"),
        },
      ],
    },
    {
      taskId: "task-1003",
      allocationId: "alloc-1001",
      requestId: "req-1001",
      centreId: CENTRE_ID,
      centreName: CENTRE_NAME,
      centreAddress: CENTRE_ADDRESS,
      itemType: "BLANKET",
      quantity: 12,
      condition: "GOOD",
      status: "AWAITING_RECEIPT_CONFIRMATION",
      volunteerId: "user-demo-volunteer",
      volunteerName: "Demo Volunteer — Ravi Kumar",
      deliveryArea: "Chennai — Central",
      shelterName: SHELTER_NAME,
      expectedQuantity: 12,
      createdAt: iso("2026-12-10T09:30:00Z"),
      updatedAt: iso("2026-12-14T09:00:00Z"),
      events: [
        {
          eventId: "tev-1003",
          type: "OPEN",
          description: "Delivery task created from a stock reservation.",
          createdAt: iso("2026-12-10T09:30:00Z"),
        },
        {
          eventId: "tev-1004",
          type: "CLAIMED",
          description: "Demo Volunteer — Ravi Kumar claimed the task.",
          createdAt: iso("2026-12-13T08:00:00Z"),
        },
        {
          eventId: "tev-1005",
          type: "PICKED_UP",
          description: "Pickup confirmed at the collection centre.",
          createdAt: iso("2026-12-13T17:00:00Z"),
        },
        {
          eventId: "tev-1006",
          type: "IN_TRANSIT",
          description: "Delivery started from the collection centre.",
          createdAt: iso("2026-12-14T08:30:00Z"),
        },
        {
          eventId: "tev-1010",
          type: "AWAITING_RECEIPT_CONFIRMATION",
          description:
            "Handover confirmed at the shelter. Waiting for receipt confirmation.",
          createdAt: iso("2026-12-14T09:00:00Z"),
        },
      ],
    },
    {
      taskId: "task-1004",
      allocationId: "alloc-1003",
      requestId: "req-1003",
      centreId: CENTRE_ID,
      centreName: CENTRE_NAME,
      centreAddress: CENTRE_ADDRESS,
      itemType: "BLANKET",
      quantity: 10,
      condition: "GOOD",
      status: "COMPLETED",
      volunteerId: "user-demo-volunteer",
      volunteerName: "Demo Volunteer — Ravi Kumar",
      deliveryArea: "Chennai — Central",
      shelterName: SHELTER_NAME,
      expectedQuantity: 10,
      receivedQuantity: 10,
      missingQuantity: 0,
      damagedQuantity: 0,
      createdAt: iso("2026-12-09T09:30:00Z"),
      updatedAt: iso("2026-12-11T12:00:00Z"),
      events: [
        {
          eventId: "tev-1007",
          type: "OPEN",
          description: "Delivery task created from a stock reservation.",
          createdAt: iso("2026-12-09T09:30:00Z"),
        },
        {
          eventId: "tev-1008",
          type: "CLAIMED",
          description: "Demo Volunteer — Ravi Kumar claimed the task.",
          createdAt: iso("2026-12-09T15:00:00Z"),
        },
        {
          eventId: "tev-1009",
          type: "COMPLETED",
          description: "Shelter confirmed receipt of 10 items.",
          createdAt: iso("2026-12-11T12:00:00Z"),
        },
      ],
    },
  ];

  const memberships: MembershipRecord[] = [
    {
      userId: "user-demo-centre",
      email: "karthik@demo.blanketrun.local",
      name: "Demo Centre Staff — Karthik Subramanian",
      orgId: "org-demo-chennai",
      orgName: CENTRE_NAME,
      role: "CENTRE_STAFF",
      status: "ACTIVE",
      centreId: CENTRE_ID,
      createdAt: iso("2026-11-05T09:00:00Z"),
      updatedAt: iso("2026-11-05T09:00:00Z"),
    },
    {
      userId: "user-demo-shelter",
      email: "meera@demo.blanketrun.local",
      name: "Demo Shelter Staff — Meera Nair",
      orgId: SHELTER_ID,
      orgName: SHELTER_NAME,
      role: "SHELTER_STAFF",
      status: "ACTIVE",
      shelterId: SHELTER_ID,
      createdAt: iso("2026-11-05T09:00:00Z"),
      updatedAt: iso("2026-11-05T09:00:00Z"),
    },
    {
      userId: "user-demo-riverbank",
      email: "suresh@demo.blanketrun.local",
      name: "Demo Shelter Staff — Suresh Iyer",
      orgId: "org-demo-riverbank",
      orgName: "Demo Shelter — Riverbank",
      role: "SHELTER_STAFF",
      status: "INVITED",
      shelterId: "org-demo-riverbank",
      createdAt: iso("2026-12-10T09:00:00Z"),
      updatedAt: iso("2026-12-10T09:00:00Z"),
    },
  ];

  const auditEvents: AuditEvent[] = [
    {
      eventId: "aud-1001",
      entityType: "ORGANISATION",
      entityId: "org-demo-chennai",
      action: "ORG_APPROVED",
      actorName: "Demo Platform Admin — Priya Menon",
      actorRole: "PLATFORM_ADMIN",
      orgScope: "Platform",
      outcome: "SUCCESS",
      requestId: "req_aud_1001",
      createdAt: iso("2026-11-02T10:00:00Z"),
    },
    {
      eventId: "aud-1002",
      entityType: "DONATION",
      entityId: "don-1004",
      action: "DONATION_RECEIVED",
      actorName: "Demo Centre Staff — Karthik Subramanian",
      actorRole: "CENTRE_STAFF",
      orgScope: CENTRE_NAME,
      outcome: "SUCCESS",
      requestId: "req_aud_1002",
      createdAt: iso("2026-12-06T10:30:00Z"),
    },
    {
      eventId: "aud-1003",
      entityType: "DONATION",
      entityId: "don-1004",
      action: "DONATION_VERIFIED",
      actorName: "Demo Centre Staff — Karthik Subramanian",
      actorRole: "CENTRE_STAFF",
      orgScope: CENTRE_NAME,
      outcome: "SUCCESS",
      requestId: "req_aud_1003",
      createdAt: iso("2026-12-06T15:10:00Z"),
    },
    {
      eventId: "aud-1004",
      entityType: "DONATION",
      entityId: "don-1007",
      action: "DONATION_REJECTED",
      actorName: "Demo Centre Staff — Karthik Subramanian",
      actorRole: "CENTRE_STAFF",
      orgScope: CENTRE_NAME,
      outcome: "SUCCESS",
      reason: "Items damaged",
      requestId: "req_aud_1004",
      createdAt: iso("2026-12-10T10:00:00Z"),
    },
    {
      eventId: "aud-1005",
      entityType: "ALLOCATION",
      entityId: "alloc-1001",
      action: "ALLOCATION_CREATED",
      actorName: "Demo Centre Staff — Karthik Subramanian",
      actorRole: "CENTRE_STAFF",
      orgScope: CENTRE_NAME,
      outcome: "SUCCESS",
      reason: "Request req-1001",
      requestId: "req_aud_1005",
      createdAt: iso("2026-12-10T09:00:00Z"),
    },
    {
      eventId: "aud-1006",
      entityType: "TASK",
      entityId: "task-1003",
      action: "TASK_CLAIMED",
      actorName: "Demo Volunteer — Ravi Kumar",
      actorRole: "VOLUNTEER",
      orgScope: "Volunteer",
      outcome: "SUCCESS",
      requestId: "req_aud_1006",
      createdAt: iso("2026-12-13T08:00:00Z"),
    },
    {
      eventId: "aud-1007",
      entityType: "TASK",
      entityId: "task-1004",
      action: "TASK_RECEIPT_CONFIRMED",
      actorName: "Demo Shelter Staff — Meera Nair",
      actorRole: "SHELTER_STAFF",
      orgScope: SHELTER_NAME,
      outcome: "SUCCESS",
      requestId: "req_aud_1007",
      createdAt: iso("2026-12-11T12:00:00Z"),
    },
    {
      eventId: "aud-1008",
      entityType: "ORGANISATION",
      entityId: "org-demo-warmth",
      action: "ORG_REJECTED",
      actorName: "Demo Platform Admin — Priya Menon",
      actorRole: "PLATFORM_ADMIN",
      orgScope: "Platform",
      outcome: "SUCCESS",
      reason: "Registration details missing",
      requestId: "req_aud_1008",
      createdAt: iso("2026-12-03T09:00:00Z"),
    },
    {
      eventId: "aud-1009",
      entityType: "INVENTORY",
      entityId: "centre-demo-chennai",
      action: "INVENTORY_ADJUSTED",
      actorName: "Demo Centre Staff — Karthik Subramanian",
      actorRole: "CENTRE_STAFF",
      orgScope: CENTRE_NAME,
      outcome: "SUCCESS",
      reason: "Demo write-off after water damage",
      requestId: "req_aud_1009",
      createdAt: iso("2026-12-07T11:00:00Z"),
    },
    {
      eventId: "aud-1010",
      entityType: "DONATION",
      entityId: "don-1001",
      action: "CROSS_ORG_ACCESS_DENIED",
      actorName: "Demo user",
      actorRole: "SHELTER_STAFF",
      orgScope: "Other organisation",
      outcome: "DENIED",
      reason: "Tenant scope mismatch",
      requestId: "req_aud_1010",
      createdAt: iso("2026-12-14T12:00:00Z"),
    },
  ];

  return {
    organisations,
    users,
    memberships,
    donations,
    donationEvents,
    inventory,
    ledger,
    allocations,
    requests,
    tasks,
    auditEvents,
  };
}

type State = ReturnType<typeof seedState>;

export class MockStore {
  private state: State = seedState();
  private actor: MockActor | null = null;
  private contactMessages: ContactMessageInput[] = [];
  private idempotency = new Set<string>();
  private sequence = 2000;
  private nextId(prefix: string): string {
    this.sequence += 1;
    return `${prefix}-${this.sequence}`;
  }

  setActor(actor: MockActor | null): void {
    this.actor = actor;
  }

  getActor(): MockActor {
    if (!this.actor) {
      throw new ApiError({
        code: "UNAUTHENTICATED",
        message: "Sign in to continue.",
        status: 401,
      });
    }
    return this.actor;
  }

  private requireActor(): MockActor {
    return this.getActor();
  }

  private requireRole(...roles: Role[]): MockActor {
    const actor = this.requireActor();
    if (!roles.includes(actor.role)) {
      throw new ApiError({
        code: "FORBIDDEN",
        message:
          "Your role does not allow this action. The backend enforces this rule.",
        status: 403,
      });
    }
    return actor;
  }

  /** Organisation memberships must belong to an approved organisation. */
  private assertApprovedOrg(
    actor: MockActor,
    orgId: string | undefined,
    label: string,
  ): void {
    const org = orgId
      ? this.state.organisations.find((item) => item.orgId === orgId)
      : undefined;
    if (!org || org.approvalStatus !== "APPROVED") {
      throw new ApiError({
        code: "FORBIDDEN",
        message: `${label} must belong to an approved organisation.`,
        status: 403,
      });
    }
  }

  /** Centre staff can act only for their assigned collection centre. */
  private assertCentreScope(actor: MockActor, centreId: string): void {
    if (actor.role === "PLATFORM_ADMIN") return;
    if (actor.role !== "CENTRE_STAFF" || actor.centreId !== centreId) {
      throw new ApiError({
        code: "FORBIDDEN",
        message: "Your account is not assigned to this collection centre.",
        status: 403,
      });
    }
  }

  private audit(input: {
    entityType: string;
    entityId: string;
    action: string;
    outcome?: AuditEvent["outcome"];
    reason?: string;
    orgScope?: string;
  }): void {
    const actor = this.getActor();
    this.state.auditEvents.unshift({
      eventId: this.nextId("aud"),
      entityType: input.entityType,
      entityId: input.entityId,
      action: input.action,
      actorName: actor.name,
      actorRole: actor.role,
      ...(input.orgScope !== undefined ? { orgScope: input.orgScope } : {}),
      outcome: input.outcome ?? "SUCCESS",
      ...(input.reason !== undefined ? { reason: input.reason } : {}),
      requestId: `req_mock_${this.sequence}`,
      createdAt: new Date().toISOString(),
    });
  }

  private once(idempotencyKey: string): boolean {
    if (this.idempotency.has(idempotencyKey)) return false;
    this.idempotency.add(idempotencyKey);
    return true;
  }

  getMe(): UserProfile {
    const actor = this.requireActor();
    const memberships =
      actor.orgId &&
      actor.role !== "DONOR" &&
      actor.role !== "VOLUNTEER" &&
      actor.role !== "PLATFORM_ADMIN"
        ? [
            {
              orgId: actor.orgId,
              orgName:
                actor.centreName ?? actor.shelterName ?? "Demo organisation",
              role: actor.role,
              status: "ACTIVE" as const,
              ...(actor.centreId ? { centreId: actor.centreId } : {}),
              ...(actor.shelterId ? { shelterId: actor.shelterId } : {}),
            },
          ]
        : [];
    return {
      userId: actor.userId,
      name: actor.name,
      email:
        actor.email ??
        actor.userId.replace("user-demo-", "") + "@demo.blanketrun.local",
      memberships,
    };
  }

  updateMe(input: { name?: string; phone?: string }): UserProfile {
    const actor = this.requireActor();
    if (input.name && input.name.trim().length >= 2) {
      this.actor = { ...actor, name: input.name.trim() };
    }
    return this.getMe();
  }

  listDonations(query: DonationQuery = {}): Paginated<Donation> {
    const actor = this.requireActor();
    let items = [...this.state.donations];
    if (actor.role === "DONOR") {
      // A donor can read only their own donations.
      items = items.filter((donation) => donation.donorUserId === actor.userId);
      if (query.scope === "verified") {
        items = items.filter((donation) =>
          [
            "AVAILABLE",
            "PARTIALLY_ALLOCATED",
            "FULLY_ALLOCATED",
            "DELIVERED",
          ].includes(donation.status),
        );
      }
    } else if (actor.role === "CENTRE_STAFF") {
      items = items.filter(
        (donation) => donation.centreId === (actor.centreId ?? CENTRE_ID),
      );
      if (query.scope === "pending") {
        items = items.filter(
          (donation) => donation.status === "PENDING_VERIFICATION",
        );
      } else if (query.scope === "received") {
        items = items.filter((donation) => donation.status === "RECEIVED");
      } else if (query.scope === "verified") {
        items = items.filter((donation) =>
          [
            "VERIFIED",
            "AVAILABLE",
            "PARTIALLY_ALLOCATED",
            "FULLY_ALLOCATED",
            "DELIVERED",
          ].includes(donation.status),
        );
      }
    } else if (actor.role !== "PLATFORM_ADMIN") {
      throw new ApiError({
        code: "FORBIDDEN",
        message: "You cannot view donations.",
        status: 403,
      });
    }
    if (query.status) {
      items = items.filter((donation) => donation.status === query.status);
    }
    items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return pageOf(items, query);
  }

  createDonation(input: DonationSubmission): Donation {
    const actor = this.requireRole("DONOR");
    const now = new Date().toISOString();
    // The demo has one approved receiving centre. The backend validates a
    // preferred centre and confirms exactly one receiving centre at submission.
    if (
      input.preferredCentreId !== undefined &&
      input.preferredCentreId !== CENTRE_ID
    ) {
      throw new ApiError({
        code: "VALIDATION_ERROR",
        message: "Choose an approved collection centre.",
        status: 400,
        details: [
          {
            field: "preferredCentreId",
            message: "Choose an approved collection centre.",
          },
        ],
      });
    }
    const confirmedCentre = this.approvedCentres().find(
      (centre) => centre.centreId === CENTRE_ID,
    );
    if (!confirmedCentre) {
      throw new ApiError({
        code: "VALIDATION_ERROR",
        message: "No approved receiving centre is available.",
        status: 400,
      });
    }
    const donation: Donation = {
      donationId: this.nextId("don"),
      donorUserId: actor.userId,
      donorName: actor.name,
      itemType: input.itemType,
      quantity: input.quantity,
      condition: input.condition,
      status: "PENDING_VERIFICATION",
      ...(input.preferredCentreId !== undefined
        ? { preferredCentreId: input.preferredCentreId }
        : {}),
      centreId: confirmedCentre.centreId,
      centreName: confirmedCentre.name,
      ...(input.notes ? { notes: input.notes } : {}),
      version: 1,
      createdAt: now,
      updatedAt: now,
    };
    this.state.donations.unshift(donation);
    this.state.donationEvents.push({
      eventId: this.nextId("ev"),
      donationId: donation.donationId,
      type: "SUBMITTED",
      description:
        "Donor submitted the pledge. Waiting for the collection centre.",
      actorRole: "DONOR",
      createdAt: now,
    });
    this.audit({
      entityType: "DONATION",
      entityId: donation.donationId,
      action: "DONATION_SUBMITTED",
    });
    return donation;
  }

  getDonation(donationId: string): DonationDetail {
    const actor = this.requireActor();
    const donation = this.findDonation(donationId);
    if (actor.role === "DONOR") {
      if (donation.donorUserId !== actor.userId) {
        throw new ApiError({
          code: "NOT_FOUND",
          message: "Donation not found.",
          status: 404,
        });
      }
    } else if (actor.role === "CENTRE_STAFF") {
      if (donation.centreId !== actor.centreId) {
        throw new ApiError({
          code: "NOT_FOUND",
          message: "Donation not found.",
          status: 404,
        });
      }
    } else if (actor.role !== "PLATFORM_ADMIN") {
      throw new ApiError({
        code: "FORBIDDEN",
        message: "You cannot view this donation.",
        status: 403,
      });
    }
    const events = this.state.donationEvents
      .filter((event) => event.donationId === donationId)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    return { donation, events };
  }

  private findDonation(donationId: string): Donation {
    const donation = this.state.donations.find(
      (item) => item.donationId === donationId,
    );
    if (!donation) {
      throw new ApiError({
        code: "NOT_FOUND",
        message: "Donation not found.",
        status: 404,
      });
    }
    return donation;
  }

  receiveDonation(donationId: string, input: ReceiveDonationInput): Donation {
    const actor = this.requireRole("CENTRE_STAFF", "PLATFORM_ADMIN");
    const donation = this.findDonation(donationId);
    if (actor.role === "CENTRE_STAFF") {
      this.assertApprovedOrg(actor, actor.orgId, "Centre staff");
      this.assertCentreScope(actor, donation.centreId ?? CENTRE_ID);
      if (donation.centreId !== actor.centreId) {
        throw new ApiError({
          code: "NOT_FOUND",
          message: "Donation not found.",
          status: 404,
        });
      }
    }
    const issues = validateReceive(donation, input);
    if (issues.length > 0) {
      throw new ApiError({
        code: "VALIDATION_ERROR",
        message: issues[0]?.message ?? "The request is invalid.",
        status: 400,
        details: issues,
      });
    }
    const now = new Date().toISOString();
    donation.status = "RECEIVED";
    donation.receivedQuantity = input.receivedQuantity;
    donation.version += 1;
    donation.updatedAt = now;
    this.state.donationEvents.push({
      eventId: this.nextId("ev"),
      donationId,
      type: "RECEIVED",
      description: `Centre staff recorded physical receipt of ${input.receivedQuantity} item(s).`,
      actorRole: actor.role,
      createdAt: now,
    });
    this.audit({
      entityType: "DONATION",
      entityId: donationId,
      action: "DONATION_RECEIVED",
    });
    return donation;
  }

  verifyDonation(donationId: string, input: VerifyDonationInput): Donation {
    const actor = this.requireRole("CENTRE_STAFF", "PLATFORM_ADMIN");
    const donation = this.findDonation(donationId);
    if (actor.role === "CENTRE_STAFF") {
      this.assertApprovedOrg(actor, actor.orgId, "Centre staff");
      if (donation.centreId !== actor.centreId) {
        throw new ApiError({
          code: "NOT_FOUND",
          message: "Donation not found.",
          status: 404,
        });
      }
    }
    const issues = validateVerify(donation, input);
    if (issues.length > 0) {
      throw new ApiError({
        code: "VALIDATION_ERROR",
        message: issues[0]?.message ?? "The request is invalid.",
        status: 400,
        details: issues,
      });
    }
    const now = new Date().toISOString();
    const received = donation.receivedQuantity ?? 0;
    donation.verifiedQuantity = input.verifiedQuantity;
    donation.rejectedQuantity = input.rejectedQuantity;
    donation.verifiedCondition = input.condition;
    if (input.notes !== undefined) {
      donation.staffNotes = input.notes;
    } else {
      delete donation.staffNotes;
    }
    // Verification persists VERIFIED for accepted donations. Stock is posted
    // only by the explicit VERIFIED -> AVAILABLE transition below.
    donation.status = input.decision === "REJECT" ? "REJECTED" : "VERIFIED";
    donation.version += 1;
    donation.updatedAt = now;

    this.state.donationEvents.push({
      eventId: this.nextId("ev"),
      donationId,
      type: input.decision === "REJECT" ? "REJECTED" : "VERIFIED",
      description:
        input.decision === "REJECT"
          ? `Centre staff rejected all ${received} received item(s). They did not enter stock.`
          : `Centre staff verified ${input.verifiedQuantity} item(s) in ${input.condition.toLowerCase()} condition. ${input.rejectedQuantity} item(s) rejected and kept out of stock. The donation is verified and awaits availability posting.`,
      actorRole: actor.role,
      createdAt: now,
    });
    this.audit({
      entityType: "DONATION",
      entityId: donationId,
      action:
        input.decision === "REJECT" ? "DONATION_REJECTED" : "DONATION_VERIFIED",
    });
    return donation;
  }

  makeDonationAvailable(donationId: string): Donation {
    const actor = this.requireRole("CENTRE_STAFF", "PLATFORM_ADMIN");
    const donation = this.findDonation(donationId);
    if (actor.role === "CENTRE_STAFF") {
      this.assertApprovedOrg(actor, actor.orgId, "Centre staff");
      if (donation.centreId !== actor.centreId) {
        throw new ApiError({
          code: "NOT_FOUND",
          message: "Donation not found.",
          status: 404,
        });
      }
    }
    const issues = validateMakeDonationAvailable(donation);
    if (issues.length > 0) {
      throw new ApiError({
        code: "VALIDATION_ERROR",
        message: issues[0]?.message ?? "The donation cannot become available.",
        status: 400,
        details: issues,
      });
    }
    const verifiedQuantity = donation.verifiedQuantity ?? 0;
    const condition = donation.verifiedCondition;
    if (condition !== "GOOD" && condition !== "USABLE") {
      throw new ApiError({
        code: "VALIDATION_ERROR",
        message:
          "Only good or usable verified items can become available stock.",
        status: 400,
      });
    }
    const centreId = donation.centreId ?? CENTRE_ID;
    const centreName = donation.centreName ?? CENTRE_NAME;
    const now = new Date().toISOString();
    donation.status = "AVAILABLE";
    donation.version += 1;
    donation.updatedAt = now;
    this.addStock(
      centreId,
      centreName,
      donation.itemType,
      condition,
      verifiedQuantity,
      {
        entryType: "RECEIPT",
        referenceId: donationId,
        note: "Verified donation posted to available stock",
      },
    );
    this.state.donationEvents.push({
      eventId: this.nextId("ev"),
      donationId,
      type: "AVAILABLE",
      description: `${verifiedQuantity} verified ${donation.itemType.toLowerCase()}(s) were posted to available stock at ${centreName}.`,
      actorRole: actor.role,
      createdAt: now,
    });
    this.audit({
      entityType: "DONATION",
      entityId: donationId,
      action: "DONATION_AVAILABLE",
      orgScope: centreName,
    });
    return donation;
  }

  private addStock(
    centreId: string,
    centreName: string,
    itemType: Donation["itemType"],
    condition: NonNullable<Donation["verifiedCondition"]>,
    quantity: number,
    ledger: {
      entryType: LedgerEntry["entryType"];
      referenceId: string;
      note: string;
    },
  ): void {
    const now = new Date().toISOString();
    let balance = this.state.inventory.find(
      (row) =>
        row.centreId === centreId &&
        row.itemType === itemType &&
        row.condition === condition,
    );
    if (!balance) {
      balance = {
        centreId,
        centreName,
        itemType,
        condition,
        availableQty: 0,
        reservedQty: 0,
        deliveredQty: 0,
        updatedAt: now,
      };
      this.state.inventory.push(balance);
    }
    balance.availableQty += quantity;
    balance.updatedAt = now;
    this.state.ledger.unshift({
      entryId: this.nextId("led"),
      centreId,
      itemType,
      condition,
      entryType: ledger.entryType,
      quantity,
      referenceId: ledger.referenceId,
      note: ledger.note,
      createdAt: now,
    });
  }

  getInventory(centreId: string): InventoryBalance[] {
    const actor = this.requireRole("CENTRE_STAFF", "PLATFORM_ADMIN");
    this.assertCentreScope(actor, centreId);
    return this.state.inventory.filter((row) => row.centreId === centreId);
  }

  adjustInventory(
    centreId: string,
    input: InventoryAdjustmentInput,
  ): InventoryBalance[] {
    const actor = this.requireRole("CENTRE_STAFF", "PLATFORM_ADMIN");
    if (actor.role === "CENTRE_STAFF") {
      this.assertApprovedOrg(actor, actor.orgId, "Centre staff");
      this.assertCentreScope(actor, centreId);
    }
    if (input.condition === "DAMAGED" && input.quantityDelta > 0) {
      throw new ApiError({
        code: "VALIDATION_ERROR",
        message: "Damaged stock cannot be added as available inventory.",
        status: 400,
      });
    }
    const balance = this.state.inventory.find(
      (row) =>
        row.centreId === centreId &&
        row.itemType === input.itemType &&
        row.condition === input.condition,
    );
    if (!balance || balance.availableQty + input.quantityDelta < 0) {
      throw new ApiError({
        code: "INSUFFICIENT_STOCK",
        message: "The adjustment would make available stock negative.",
        status: 409,
      });
    }
    balance.availableQty += input.quantityDelta;
    balance.updatedAt = new Date().toISOString();
    this.state.ledger.unshift({
      entryId: this.nextId("led"),
      centreId,
      itemType: input.itemType,
      condition: input.condition,
      entryType: "ADJUSTMENT",
      quantity: input.quantityDelta,
      note: input.reason,
      createdAt: balance.updatedAt,
    });
    this.audit({
      entityType: "INVENTORY",
      entityId: centreId,
      action: "INVENTORY_ADJUSTED",
      reason: input.reason,
    });
    return this.state.inventory.filter((row) => row.centreId === centreId);
  }

  listLedger(centreId: string, query: PageQuery = {}): Paginated<LedgerEntry> {
    const actor = this.requireRole("CENTRE_STAFF", "PLATFORM_ADMIN");
    this.assertCentreScope(actor, centreId);
    const items = this.state.ledger
      .filter((entry) => entry.centreId === centreId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return pageOf(items, query);
  }

  private withAllocations(request: ShelterRequest): ShelterRequest {
    const allocations = this.state.allocations.filter(
      (allocation) => allocation.requestId === request.requestId,
    );
    return { ...request, allocations };
  }

  private recalculateRequestStatus(request: ShelterRequest): void {
    if (request.allocatedQuantity >= request.quantity) {
      request.status = "FULLY_ALLOCATED";
    } else if (request.allocatedQuantity > 0) {
      request.status = "PARTIALLY_ALLOCATED";
    } else if (request.fulfilledQuantity >= request.quantity) {
      request.status = "FULFILLED";
    } else {
      request.status = "APPROVED";
    }
  }

  listRequests(query: RequestQuery = {}): Paginated<ShelterRequest> {
    const actor = this.requireActor();
    let items = this.state.requests.map((request) =>
      this.withAllocations(request),
    );
    if (actor.role === "SHELTER_STAFF") {
      items = items.filter(
        (request) => request.shelterOrgId === (actor.shelterId ?? SHELTER_ID),
      );
    } else if (actor.role === "CENTRE_STAFF") {
      items = items.filter((request) =>
        [
          "SUBMITTED",
          "UNDER_REVIEW",
          "APPROVED",
          "PARTIALLY_ALLOCATED",
          "FULLY_ALLOCATED",
        ].includes(request.status),
      );
    } else if (actor.role === "NGO_ADMIN") {
      const scope = actor.shelterId ?? actor.orgId;
      items = items.filter((request) => request.shelterOrgId === scope);
    } else if (actor.role !== "PLATFORM_ADMIN") {
      throw new ApiError({
        code: "FORBIDDEN",
        message: "You cannot view shelter requests.",
        status: 403,
      });
    }
    if (query.status) {
      items = items.filter((request) => request.status === query.status);
    }
    items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    // Private shelter notes stay hidden from collection-centre staff.
    if (actor.role === "CENTRE_STAFF") {
      items = items.map((request) => {
        const { notes: _privateNotes, ...visible } = request;
        return visible;
      });
    }
    return pageOf(items, query);
  }

  createRequest(input: ShelterRequestInput): ShelterRequest {
    const actor = this.requireRole("SHELTER_STAFF");
    this.assertApprovedOrg(
      actor,
      actor.shelterId ?? actor.orgId,
      "Shelter staff",
    );
    const now = new Date().toISOString();
    const request: ShelterRequest = {
      requestId: this.nextId("req"),
      shelterOrgId: actor.shelterId ?? SHELTER_ID,
      shelterName: actor.shelterName ?? SHELTER_NAME,
      itemType: input.itemType,
      quantity: input.quantity,
      urgency: input.urgency,
      status: "SUBMITTED",
      ...(input.neededBy ? { neededBy: input.neededBy } : {}),
      ...(input.deliveryArea ? { deliveryArea: input.deliveryArea } : {}),
      ...(input.notes ? { notes: input.notes } : {}),
      allocatedQuantity: 0,
      fulfilledQuantity: 0,
      allocations: [],
      createdAt: now,
      updatedAt: now,
    };
    this.state.requests.unshift(request);
    this.audit({
      entityType: "REQUEST",
      entityId: request.requestId,
      action: "REQUEST_CREATED",
      orgScope: actor.shelterName ?? "Shelter",
    });
    return this.withAllocations(request);
  }

  private findRequest(requestId: string): ShelterRequest {
    const request = this.state.requests.find(
      (item) => item.requestId === requestId,
    );
    if (!request) {
      throw new ApiError({
        code: "NOT_FOUND",
        message: "Request not found.",
        status: 404,
      });
    }
    return request;
  }

  getRequest(requestId: string): ShelterRequest {
    const actor = this.requireActor();
    const request = this.findRequest(requestId);
    if (
      actor.role === "SHELTER_STAFF" &&
      request.shelterOrgId !== (actor.shelterId ?? SHELTER_ID)
    ) {
      throw new ApiError({
        code: "NOT_FOUND",
        message: "Request not found.",
        status: 404,
      });
    }
    if (actor.role === "DONOR" || actor.role === "VOLUNTEER") {
      throw new ApiError({
        code: "FORBIDDEN",
        message: "You cannot view this request.",
        status: 403,
      });
    }
    if (actor.role === "NGO_ADMIN") {
      const scope = actor.shelterId ?? actor.orgId;
      if (request.shelterOrgId !== scope) {
        throw new ApiError({
          code: "NOT_FOUND",
          message: "Request not found.",
          status: 404,
        });
      }
    }
    const result = this.withAllocations(request);
    if (actor.role === "CENTRE_STAFF") {
      const { notes: _privateNotes, ...visible } = result;
      return visible;
    }
    return result;
  }

  approveRequest(requestId: string): ShelterRequest {
    const actor = this.requireRole("CENTRE_STAFF", "PLATFORM_ADMIN");
    if (actor.role === "CENTRE_STAFF") {
      this.assertApprovedOrg(actor, actor.orgId, "Centre staff");
    }
    const request = this.findRequest(requestId);
    if (!["SUBMITTED", "UNDER_REVIEW"].includes(request.status)) {
      throw new ApiError({
        code: "CONFLICT",
        message: "Only submitted requests can be approved.",
        status: 409,
      });
    }
    request.status = "APPROVED";
    request.updatedAt = new Date().toISOString();
    this.audit({
      entityType: "REQUEST",
      entityId: requestId,
      action: "REQUEST_APPROVED",
      orgScope: actor.centreName ?? "Platform",
    });
    return this.withAllocations(request);
  }

  createAllocation(
    requestId: string,
    input: AllocationCreateInput,
  ): Allocation {
    const actor = this.requireRole("CENTRE_STAFF", "PLATFORM_ADMIN");
    if (actor.role === "CENTRE_STAFF") {
      this.assertApprovedOrg(actor, actor.orgId, "Centre staff");
      this.assertCentreScope(actor, input.centreId);
    }
    const parsedInput = AllocationCreateSchema.safeParse(input);
    if (!parsedInput.success) {
      throw new ApiError({
        code: "VALIDATION_ERROR",
        message:
          parsedInput.error.issues[0]?.message ?? "The allocation is invalid.",
        status: 400,
        details: validationDetails(parsedInput.error),
      });
    }
    const request = this.findRequest(requestId);
    const balances = this.state.inventory;
    const issues = validateAllocation(
      {
        ...request,
        allocations: this.state.allocations.filter(
          (a) => a.requestId === requestId,
        ),
      },
      input,
      balances,
    );
    if (issues.length > 0) {
      throw new ApiError({
        code: "INSUFFICIENT_STOCK",
        message: issues[0]?.message ?? "The allocation is not valid.",
        status: 409,
        details: issues,
      });
    }
    const balance = balances.find(
      (row) =>
        row.centreId === input.centreId &&
        row.itemType === input.itemType &&
        row.condition === input.condition,
    );
    if (!balance || balance.availableQty < input.quantity) {
      throw new ApiError({
        code: "INSUFFICIENT_STOCK",
        message: "Available quantity is too low.",
        status: 409,
      });
    }
    const now = new Date().toISOString();
    balance.availableQty -= input.quantity;
    balance.reservedQty += input.quantity;
    balance.updatedAt = now;

    const allocationId = this.nextId("alloc");
    const taskId = this.nextId("task");
    const allocation: Allocation = {
      allocationId,
      requestId,
      centreId: balance.centreId,
      centreName: balance.centreName,
      itemType: input.itemType,
      condition: input.condition,
      quantity: input.quantity,
      status: "RESERVED",
      taskId,
      createdAt: now,
      updatedAt: now,
    };
    this.state.allocations.push(allocation);

    this.state.tasks.unshift({
      taskId,
      allocationId,
      requestId,
      centreId: balance.centreId,
      centreName: balance.centreName,
      centreAddress: CENTRE_ADDRESS,
      itemType: input.itemType,
      quantity: input.quantity,
      condition: input.condition,
      status: "OPEN",
      deliveryArea: request.deliveryArea ?? "Demo delivery area",
      expectedQuantity: input.quantity,
      createdAt: now,
      updatedAt: now,
      events: [
        {
          eventId: this.nextId("tev"),
          type: "OPEN",
          description: "Delivery task created from a stock reservation.",
          createdAt: now,
        },
      ],
    });

    request.allocatedQuantity += input.quantity;
    request.status =
      remainingToAllocate(request) === 0
        ? "FULLY_ALLOCATED"
        : "PARTIALLY_ALLOCATED";
    request.updatedAt = now;

    this.state.ledger.unshift({
      entryId: this.nextId("led"),
      centreId: balance.centreId,
      itemType: input.itemType,
      condition: input.condition,
      entryType: "RESERVATION",
      quantity: input.quantity,
      referenceId: allocationId,
      note: `Reserved for request ${requestId}`,
      createdAt: now,
    });
    this.audit({
      entityType: "ALLOCATION",
      entityId: allocationId,
      action: "ALLOCATION_CREATED",
      reason: `Request ${requestId}${actor.centreName ? "" : " (platform admin)"}`,
    });
    return allocation;
  }

  cancelAllocation(
    requestId: string,
    allocationId: string,
    input: AllocationCancellationInput,
  ): Allocation {
    const actor = this.requireRole("CENTRE_STAFF", "PLATFORM_ADMIN");
    const parsedInput = AllocationCancellationSchema.safeParse(input);
    if (!parsedInput.success) {
      throw new ApiError({
        code: "VALIDATION_ERROR",
        message:
          parsedInput.error.issues[0]?.message ??
          "Add a reason for cancelling the allocation.",
        status: 400,
        details: validationDetails(parsedInput.error),
      });
    }
    const request = this.findRequest(requestId);
    const allocation = this.state.allocations.find(
      (item) =>
        item.requestId === requestId && item.allocationId === allocationId,
    );
    if (!allocation) {
      throw new ApiError({
        code: "NOT_FOUND",
        message: "Allocation not found.",
        status: 404,
      });
    }
    if (actor.role === "CENTRE_STAFF") {
      this.assertApprovedOrg(actor, actor.orgId, "Centre staff");
      this.assertCentreScope(actor, allocation.centreId);
      if (allocation.centreId !== actor.centreId) {
        throw new ApiError({
          code: "NOT_FOUND",
          message: "Allocation not found.",
          status: 404,
        });
      }
    }
    const task = allocation.taskId
      ? this.state.tasks.find((item) => item.taskId === allocation.taskId)
      : undefined;
    const issues = validateAllocationCancellation(allocation, task);
    if (issues.length > 0) {
      throw new ApiError({
        code: "CONFLICT",
        message:
          issues[0]?.message ?? "This allocation cannot be cancelled now.",
        status: 409,
        details: issues,
      });
    }
    const now = new Date().toISOString();
    const balance = this.state.inventory.find(
      (row) =>
        row.centreId === allocation.centreId &&
        row.itemType === allocation.itemType &&
        row.condition === allocation.condition,
    );
    if (balance) {
      if (balance.reservedQty < allocation.quantity) {
        throw new ApiError({
          code: "CONFLICT",
          message: "Reserved stock does not match this allocation.",
          status: 409,
        });
      }
      balance.reservedQty -= allocation.quantity;
      balance.availableQty += allocation.quantity;
      balance.updatedAt = now;
    }
    allocation.status = "RELEASED";
    allocation.updatedAt = now;
    if (task) {
      task.status = "CANCELLED";
      task.updatedAt = now;
      this.pushTaskEvent(
        task,
        "CANCELLED",
        `Allocation cancelled before pickup: ${parsedInput.data.reason}`,
        now,
      );
    }
    request.allocatedQuantity = Math.max(
      0,
      request.allocatedQuantity - allocation.quantity,
    );
    this.recalculateRequestStatus(request);
    request.updatedAt = now;
    this.state.ledger.unshift({
      entryId: this.nextId("led"),
      centreId: allocation.centreId,
      itemType: allocation.itemType,
      condition: allocation.condition,
      entryType: "RELEASE",
      quantity: allocation.quantity,
      referenceId: allocation.allocationId,
      note: `Reservation released before pickup: ${parsedInput.data.reason}`,
      createdAt: now,
    });
    this.audit({
      entityType: "ALLOCATION",
      entityId: allocation.allocationId,
      action: "ALLOCATION_CANCELLED",
      reason: parsedInput.data.reason,
      orgScope: actor.centreName ?? "Platform",
    });
    return allocation;
  }

  cancelTask(taskId: string, input: TaskCancellationInput): DeliveryTask {
    const parsedInput = TaskCancellationSchema.safeParse(input);
    if (!parsedInput.success) {
      throw new ApiError({
        code: "VALIDATION_ERROR",
        message:
          parsedInput.error.issues[0]?.message ??
          "Add a reason for cancelling the task.",
        status: 400,
        details: validationDetails(parsedInput.error),
      });
    }
    const task = this.findTask(taskId);
    const allocation = this.state.allocations.find(
      (item) => item.allocationId === task.allocationId,
    );
    if (!allocation) {
      throw new ApiError({
        code: "NOT_FOUND",
        message: "Allocation not found for this task.",
        status: 404,
      });
    }
    this.cancelAllocation(task.requestId, allocation.allocationId, {
      reason: parsedInput.data.reason,
    });
    return this.findTask(taskId);
  }

  listTasks(query: TaskQuery): Paginated<DeliveryTask> {
    const actor = this.requireActor();
    let items: DeliveryTask[];
    if (query.scope === "open") {
      if (!["VOLUNTEER", "PLATFORM_ADMIN"].includes(actor.role)) {
        throw new ApiError({
          code: "FORBIDDEN",
          message: "Only volunteers can see open tasks.",
          status: 403,
        });
      }
      items = this.state.tasks
        .filter((task) => task.status === "OPEN" && !task.volunteerId)
        // Open tasks never show private shelter details.
        .map((task) => {
          const { shelterName: _privateShelter, ...visible } = task;
          return visible;
        });
    } else if (query.scope === "assigned") {
      if (!["VOLUNTEER", "PLATFORM_ADMIN"].includes(actor.role)) {
        throw new ApiError({
          code: "FORBIDDEN",
          message: "Only volunteers can see assigned tasks.",
          status: 403,
        });
      }
      items = this.state.tasks.filter(
        (task) =>
          task.volunteerId === actor.userId &&
          [
            "CLAIMED",
            "PICKED_UP",
            "IN_TRANSIT",
            "AWAITING_RECEIPT_CONFIRMATION",
            "COMPLETED",
            "FAILED",
            "RETURNED",
          ].includes(task.status),
      );
    } else {
      if (!["SHELTER_STAFF", "PLATFORM_ADMIN"].includes(actor.role)) {
        throw new ApiError({
          code: "FORBIDDEN",
          message: "Only shelter staff can confirm delivery receipts.",
          status: 403,
        });
      }
      const shelterRequests = new Set(
        this.state.requests
          .filter(
            (request) =>
              actor.role === "PLATFORM_ADMIN" ||
              request.shelterOrgId === (actor.shelterId ?? SHELTER_ID),
          )
          .map((request) => request.requestId),
      );
      items = this.state.tasks.filter(
        (task) =>
          shelterRequests.has(task.requestId) &&
          task.status === "AWAITING_RECEIPT_CONFIRMATION",
      );
    }
    items = [...items].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return pageOf(items, query);
  }

  getTask(taskId: string): DeliveryTask {
    const actor = this.requireActor();
    const task = this.state.tasks.find((item) => item.taskId === taskId);
    if (!task) {
      throw new ApiError({
        code: "NOT_FOUND",
        message: "Task not found.",
        status: 404,
      });
    }
    if (actor.role === "VOLUNTEER") {
      if (task.status === "OPEN" && !task.volunteerId) {
        const { shelterName: _privateShelter, ...visible } = task;
        return visible;
      }
      if (task.volunteerId !== actor.userId) {
        throw new ApiError({
          code: "NOT_FOUND",
          message: "Task not found.",
          status: 404,
        });
      }
      return task;
    }
    if (actor.role === "SHELTER_STAFF") {
      const request = this.state.requests.find(
        (item) => item.requestId === task.requestId,
      );
      if (
        !request ||
        request.shelterOrgId !== (actor.shelterId ?? SHELTER_ID)
      ) {
        throw new ApiError({
          code: "NOT_FOUND",
          message: "Task not found.",
          status: 404,
        });
      }
      return task;
    }
    if (actor.role === "PLATFORM_ADMIN") return task;
    throw new ApiError({
      code: "FORBIDDEN",
      message: "You cannot view this task.",
      status: 403,
    });
  }

  private findTask(taskId: string): DeliveryTask {
    const task = this.state.tasks.find((item) => item.taskId === taskId);
    if (!task) {
      throw new ApiError({
        code: "NOT_FOUND",
        message: "Task not found.",
        status: 404,
      });
    }
    return task;
  }

  private pushTaskEvent(
    task: DeliveryTask,
    type: TaskEvent["type"],
    description: string,
    at: string,
  ): void {
    task.events.push({
      eventId: this.nextId("tev"),
      type,
      description,
      createdAt: at,
    });
  }

  claimTask(taskId: string): DeliveryTask {
    const actor = this.requireRole("VOLUNTEER");
    if (actor.active === false) {
      throw new ApiError({
        code: "FORBIDDEN",
        message: "Your volunteer account is not active.",
        status: 403,
      });
    }
    const task = this.findTask(taskId);
    if (task.status !== "OPEN" || task.volunteerId) {
      throw new ApiError({
        code: "CONFLICT",
        message: "TASK_ALREADY_CLAIMED: this task is no longer open.",
        status: 409,
      });
    }
    const request = this.state.requests.find(
      (item) => item.requestId === task.requestId,
    );
    const now = new Date().toISOString();
    task.status = "CLAIMED";
    task.volunteerId = actor.userId;
    task.volunteerName = actor.name;
    task.shelterName = request?.shelterName ?? SHELTER_NAME;
    task.centreAddress = CENTRE_ADDRESS;
    task.updatedAt = now;
    this.pushTaskEvent(task, "CLAIMED", `${actor.name} claimed the task.`, now);
    this.audit({
      entityType: "TASK",
      entityId: taskId,
      action: "TASK_CLAIMED",
      orgScope: "Volunteer",
    });
    return task;
  }

  updateTaskStatus(taskId: string, input: TaskStatusUpdateInput): DeliveryTask {
    const actor = this.requireRole("VOLUNTEER");
    const task = this.findTask(taskId);
    if (task.volunteerId !== actor.userId) {
      throw new ApiError({
        code: "FORBIDDEN",
        message: "Only the assigned volunteer can update this task.",
        status: 403,
      });
    }
    const issues = validateTaskStatusUpdate(input);
    if (issues.length > 0) {
      throw new ApiError({
        code: "VALIDATION_ERROR",
        message: issues[0]?.message ?? "The task update is not valid.",
        status: 400,
        details: issues,
      });
    }
    if (!isVolunteerStatusUpdateAllowed(task.status, input.status)) {
      throw new ApiError({
        code: "CONFLICT",
        message: `A task in status ${task.status} cannot move to ${input.status}.`,
        status: 409,
      });
    }
    const now = new Date().toISOString();
    task.status = input.status;
    task.updatedAt = now;
    const allocation = this.state.allocations.find(
      (item) => item.allocationId === task.allocationId,
    );
    if (
      allocation &&
      (input.status === "IN_TRANSIT" ||
        input.status === "AWAITING_RECEIPT_CONFIRMATION")
    ) {
      allocation.status = "IN_TRANSIT";
      allocation.updatedAt = now;
    }
    const descriptions: Record<TaskStatusUpdateInput["status"], string> = {
      PICKED_UP: "Pickup confirmed at the collection centre.",
      IN_TRANSIT:
        "Delivery started. The shelter must confirm receipt to complete the delivery.",
      AWAITING_RECEIPT_CONFIRMATION:
        "Handover confirmed at the shelter. Waiting for the shelter to confirm receipt.",
      FAILED:
        "The volunteer reported that the delivery failed. Stock stays reserved until the centre resolves the exception.",
      RETURNED:
        "Items were physically returned to the collection centre. They stay reserved and do not become available until centre staff verify the physical return.",
    };
    this.pushTaskEvent(
      task,
      input.status,
      input.notes
        ? `${descriptions[input.status]} Note: ${input.notes}`
        : descriptions[input.status],
      now,
    );
    this.audit({
      entityType: "TASK",
      entityId: taskId,
      action: `TASK_${input.status}`,
      ...(input.notes ? { reason: input.notes } : {}),
    });
    return task;
  }

  confirmReceipt(taskId: string, input: TaskReceiptInput): DeliveryTask {
    const actor = this.requireRole("SHELTER_STAFF", "PLATFORM_ADMIN");
    const task = this.findTask(taskId);
    const request = this.state.requests.find(
      (item) => item.requestId === task.requestId,
    );
    if (actor.role === "SHELTER_STAFF") {
      this.assertApprovedOrg(
        actor,
        actor.shelterId ?? actor.orgId,
        "Shelter staff",
      );
      if (
        !request ||
        request.shelterOrgId !== (actor.shelterId ?? SHELTER_ID)
      ) {
        throw new ApiError({
          code: "NOT_FOUND",
          message: "Task not found.",
          status: 404,
        });
      }
    }
    if (task.status !== "AWAITING_RECEIPT_CONFIRMATION") {
      throw new ApiError({
        code: "CONFLICT",
        message:
          "Only deliveries that are awaiting receipt confirmation can be completed.",
        status: 409,
      });
    }
    const issues = validateTaskReceipt(task, input);
    if (issues.length > 0) {
      throw new ApiError({
        code: "VALIDATION_ERROR",
        message: issues[0]?.message ?? "The receipt is not valid.",
        status: 400,
        details: issues,
      });
    }
    const now = new Date().toISOString();
    const expected = task.expectedQuantity;
    const usable = input.receivedQuantity - input.damagedQuantity;
    const short = input.missingQuantity > 0 || input.damagedQuantity > 0;
    task.status = "COMPLETED";
    task.receivedQuantity = input.receivedQuantity;
    task.missingQuantity = input.missingQuantity;
    task.damagedQuantity = input.damagedQuantity;
    task.updatedAt = now;

    const balance = this.state.inventory.find(
      (row) =>
        row.centreId === task.centreId &&
        row.itemType === task.itemType &&
        row.condition === task.condition,
    );
    if (balance) {
      // Only the physically handed-over quantity leaves the reservation.
      // Missing items stay reserved and never become available stock without
      // a physical return and centre verification. Damaged items are recorded
      // on the task and never enter available stock.
      balance.reservedQty = Math.max(
        0,
        balance.reservedQty - input.receivedQuantity,
      );
      balance.deliveredQty += input.receivedQuantity;
      balance.updatedAt = now;
    }
    if (input.receivedQuantity > 0) {
      this.state.ledger.unshift({
        entryId: this.nextId("led"),
        centreId: task.centreId,
        itemType: task.itemType,
        condition: task.condition,
        entryType: "DELIVERY",
        quantity: input.receivedQuantity,
        referenceId: task.allocationId,
        note: short
          ? `Shelter confirmed receipt of ${input.receivedQuantity} of ${expected} item(s). Missing: ${input.missingQuantity}; damaged: ${input.damagedQuantity}. Missing and damaged items are not available stock.`
          : "Shelter confirmed receipt",
        createdAt: now,
      });
    }
    const allocation = this.state.allocations.find(
      (item) => item.allocationId === task.allocationId,
    );
    if (allocation) {
      allocation.status = "DELIVERED";
      allocation.updatedAt = now;
    }
    if (request) {
      request.fulfilledQuantity += usable;
      const allDelivered = this.state.allocations
        .filter((item) => item.requestId === request.requestId)
        .every((item) => item.status === "DELIVERED");
      if (
        allDelivered &&
        request.fulfilledQuantity >= request.allocatedQuantity
      ) {
        request.status = "FULFILLED";
      }
      request.updatedAt = now;
    }
    this.pushTaskEvent(
      task,
      short ? "SHORT_RECEIPT" : "RECEIPT_CONFIRMED",
      short
        ? `Shelter confirmed receipt of ${input.receivedQuantity} of ${expected} item(s). Missing: ${input.missingQuantity}. Damaged: ${input.damagedQuantity}. Missing and damaged items are not available stock.`
        : `Shelter confirmed receipt of ${input.receivedQuantity} item(s). Delivery complete.`,
      now,
    );
    this.audit({
      entityType: "TASK",
      entityId: taskId,
      action: short ? "TASK_SHORT_RECEIPT_CONFIRMED" : "TASK_RECEIPT_CONFIRMED",
      orgScope: actor.shelterName ?? request?.shelterName ?? "Platform",
      ...(input.notes ? { reason: input.notes } : {}),
    });
    return task;
  }

  verifyTaskReturn(
    taskId: string,
    input: ReturnVerificationInput,
  ): DeliveryTask {
    const actor = this.requireRole("CENTRE_STAFF", "PLATFORM_ADMIN");
    const task = this.findTask(taskId);
    if (actor.role === "CENTRE_STAFF") {
      this.assertApprovedOrg(actor, actor.orgId, "Centre staff");
      this.assertCentreScope(actor, task.centreId);
      if (task.centreId !== actor.centreId) {
        throw new ApiError({
          code: "NOT_FOUND",
          message: "Task not found.",
          status: 404,
        });
      }
    }
    const issues = validateReturnVerification(task, input);
    if (issues.length > 0) {
      throw new ApiError({
        code: "VALIDATION_ERROR",
        message: issues[0]?.message ?? "The return verification is invalid.",
        status: 400,
        details: issues,
      });
    }
    const expected = task.expectedQuantity;
    const now = new Date().toISOString();
    const balance = this.state.inventory.find(
      (row) =>
        row.centreId === task.centreId &&
        row.itemType === task.itemType &&
        row.condition === task.condition,
    );
    if (!balance || balance.reservedQty < expected) {
      throw new ApiError({
        code: "CONFLICT",
        message: "Reserved stock does not cover this return.",
        status: 409,
      });
    }
    balance.reservedQty -= expected;
    balance.availableQty += input.usableQuantity;
    balance.updatedAt = now;
    if (input.usableQuantity > 0) {
      this.state.ledger.unshift({
        entryId: this.nextId("led"),
        centreId: task.centreId,
        itemType: task.itemType,
        condition: task.condition,
        entryType: "RETURN",
        quantity: input.usableQuantity,
        referenceId: task.allocationId,
        note: `Verified usable return for task ${taskId}`,
        createdAt: now,
      });
    }
    if (input.damagedQuantity > 0) {
      this.state.ledger.unshift({
        entryId: this.nextId("led"),
        centreId: task.centreId,
        itemType: task.itemType,
        condition: task.condition,
        entryType: "WRITE_OFF",
        quantity: input.damagedQuantity,
        referenceId: task.allocationId,
        note: `Damaged returned goods; not usable stock. ${input.notes ?? ""}`.trim(),
        createdAt: now,
      });
    }
    if (input.missingQuantity > 0) {
      this.state.ledger.unshift({
        entryId: this.nextId("led"),
        centreId: task.centreId,
        itemType: task.itemType,
        condition: task.condition,
        entryType: "WRITE_OFF",
        quantity: input.missingQuantity,
        referenceId: task.allocationId,
        note: `Missing returned goods written off after audit. ${input.notes ?? ""}`.trim(),
        createdAt: now,
      });
    }
    task.returnVerifiedAt = now;
    task.returnUsableQuantity = input.usableQuantity;
    task.returnDamagedQuantity = input.damagedQuantity;
    task.returnMissingQuantity = input.missingQuantity;
    task.updatedAt = now;
    this.pushTaskEvent(
      task,
      "RETURN_VERIFIED",
      `Centre verified returned goods: ${input.usableQuantity} usable, ${input.damagedQuantity} damaged, ${input.missingQuantity} missing.`,
      now,
    );
    const allocation = this.state.allocations.find(
      (item) => item.allocationId === task.allocationId,
    );
    if (allocation) {
      allocation.status = "RELEASED";
      allocation.updatedAt = now;
    }
    const request = this.state.requests.find(
      (item) => item.requestId === task.requestId,
    );
    if (request) {
      request.allocatedQuantity = Math.max(
        0,
        request.allocatedQuantity - (allocation?.quantity ?? expected),
      );
      this.recalculateRequestStatus(request);
      request.updatedAt = now;
    }
    this.audit({
      entityType: "TASK",
      entityId: taskId,
      action: "TASK_RETURN_VERIFIED",
      ...(input.notes ? { reason: input.notes } : {}),
      orgScope: actor.centreName ?? task.centreName,
    });
    return task;
  }

  listAuditEvents(query: AuditQuery = {}): Paginated<AuditEvent> {
    this.requireRole("PLATFORM_ADMIN");
    let items = [...this.state.auditEvents];
    if (query.entityType) {
      items = items.filter((event) => event.entityType === query.entityType);
    }
    if (query.action) {
      const term = query.action.toLowerCase();
      items = items.filter((event) =>
        event.action.toLowerCase().includes(term),
      );
    }
    items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return pageOf(items, query);
  }

  listOrganisations(): Paginated<Organisation> {
    this.requireRole("PLATFORM_ADMIN");
    return pageOf(
      [...this.state.organisations].sort((a, b) =>
        b.createdAt.localeCompare(a.createdAt),
      ),
    );
  }

  reviewOrganisation(
    orgId: string,
    input: OrganisationReviewInput,
  ): Organisation {
    this.requireRole("PLATFORM_ADMIN");
    const organisation = this.state.organisations.find(
      (org) => org.orgId === orgId,
    );
    if (!organisation) {
      throw new ApiError({
        code: "NOT_FOUND",
        message: "Organisation not found.",
        status: 404,
      });
    }
    if (organisation.approvalStatus !== "PENDING") {
      throw new ApiError({
        code: "CONFLICT",
        message: "This organisation has already been reviewed.",
        status: 409,
      });
    }
    organisation.approvalStatus =
      input.decision === "APPROVE" ? "APPROVED" : "REJECTED";
    organisation.reviewReason = input.reason;
    organisation.updatedAt = new Date().toISOString();
    this.audit({
      entityType: "ORGANISATION",
      entityId: orgId,
      action: input.decision === "APPROVE" ? "ORG_APPROVED" : "ORG_REJECTED",
      reason: input.reason,
      orgScope: "Platform",
    });
    return organisation;
  }

  createOrganisation(input: OrganisationCreateInput): Organisation {
    // Public registration can submit an organisation for review. It never
    // creates a membership or approves the organisation automatically.
    const actor = this.actor;
    const now = new Date().toISOString();
    const organisation: Organisation = {
      orgId: this.nextId("org"),
      name: input.name,
      type: input.type,
      city: input.city,
      contactEmail: input.contactEmail,
      ...(input.description ? { description: input.description } : {}),
      approvalStatus: "PENDING",
      createdAt: now,
      updatedAt: now,
    };
    this.state.organisations.unshift(organisation);
    if (actor) {
      this.audit({
        entityType: "ORGANISATION",
        entityId: organisation.orgId,
        action: "ORG_SUBMITTED",
      });
    }
    return organisation;
  }

  listUsers(): Paginated<UserSummary> {
    this.requireRole("PLATFORM_ADMIN");
    return pageOf(this.state.users);
  }

  private assertMembershipFitsOrg(
    org: Organisation,
    role: MembershipAssignInput["role"],
    centreId?: string,
    shelterId?: string,
  ): void {
    const expectedRole =
      org.type === "COLLECTION_CENTRE"
        ? "CENTRE_STAFF"
        : org.type === "SHELTER"
          ? "SHELTER_STAFF"
          : "NGO_ADMIN";
    if (role !== expectedRole) {
      throw new ApiError({
        code: "VALIDATION_ERROR",
        message: `This organisation requires the ${expectedRole} role.`,
        status: 400,
        details: [
          {
            field: "role",
            message: `This organisation requires the ${expectedRole} role.`,
          },
        ],
      });
    }
    if (
      role === "CENTRE_STAFF" &&
      org.orgId === "org-demo-chennai" &&
      centreId !== CENTRE_ID
    ) {
      throw new ApiError({
        code: "VALIDATION_ERROR",
        message: "Centre assignment must match the approved centre.",
        status: 400,
        details: [
          {
            field: "centreId",
            message: "Centre assignment must match the approved centre.",
          },
        ],
      });
    }
    if (role === "SHELTER_STAFF" && shelterId !== org.orgId) {
      throw new ApiError({
        code: "VALIDATION_ERROR",
        message: "Shelter assignment must match the approved shelter.",
        status: 400,
        details: [
          {
            field: "shelterId",
            message: "Shelter assignment must match the approved shelter.",
          },
        ],
      });
    }
  }

  listMemberships(orgId: string): MembershipRecord[] {
    this.requireRole("PLATFORM_ADMIN");
    const org = this.state.organisations.find((item) => item.orgId === orgId);
    if (!org) {
      throw new ApiError({
        code: "NOT_FOUND",
        message: "Organisation not found.",
        status: 404,
      });
    }
    return this.state.memberships.filter(
      (membership) => membership.orgId === orgId,
    );
  }

  assignMembership(
    orgId: string,
    input: MembershipAssignInput,
  ): MembershipRecord {
    this.requireRole("PLATFORM_ADMIN");
    const parsed = MembershipAssignSchema.safeParse(input);
    if (!parsed.success) {
      throw new ApiError({
        code: "VALIDATION_ERROR",
        message:
          parsed.error.issues[0]?.message ?? "The membership is invalid.",
        status: 400,
        details: validationDetails(parsed.error),
      });
    }
    const org = this.state.organisations.find((item) => item.orgId === orgId);
    if (!org) {
      throw new ApiError({
        code: "NOT_FOUND",
        message: "Organisation not found.",
        status: 404,
      });
    }
    if (org.approvalStatus !== "APPROVED") {
      throw new ApiError({
        code: "FORBIDDEN",
        message: "Organisation must be approved before staff are assigned.",
        status: 403,
      });
    }
    this.assertMembershipFitsOrg(
      org,
      parsed.data.role,
      parsed.data.centreId,
      parsed.data.shelterId,
    );
    const normalisedEmail = parsed.data.email.toLowerCase();
    const user = this.state.users.find(
      (item) => item.email.toLowerCase() === normalisedEmail,
    );
    if (!user) {
      throw new ApiError({
        code: "NOT_FOUND",
        message: "No user account matches that email.",
        status: 404,
      });
    }
    const existing = this.state.memberships.find(
      (item) => item.orgId === orgId && item.userId === user.userId,
    );
    if (existing && existing.status === "ACTIVE") {
      throw new ApiError({
        code: "CONFLICT",
        message: "Membership is already active. Update it instead.",
        status: 409,
      });
    }
    const now = new Date().toISOString();
    const membership: MembershipRecord = existing ?? {
      userId: user.userId,
      email: user.email,
      name: user.name,
      orgId: org.orgId,
      orgName: org.name,
      role: parsed.data.role,
      status: "ACTIVE",
      createdAt: now,
      updatedAt: now,
    };
    membership.role = parsed.data.role;
    membership.status = "ACTIVE";
    membership.updatedAt = now;
    delete membership.centreId;
    delete membership.shelterId;
    if (parsed.data.centreId) membership.centreId = parsed.data.centreId;
    if (parsed.data.shelterId) membership.shelterId = parsed.data.shelterId;
    if (!existing) this.state.memberships.push(membership);
    this.audit({
      entityType: "MEMBERSHIP",
      entityId: `${orgId}:${user.userId}`,
      action: "MEMBERSHIP_ASSIGNED",
      reason: parsed.data.reason,
      orgScope: org.name,
    });
    return membership;
  }

  activateMembership(
    orgId: string,
    userId: string,
    input: MembershipActivationInput,
  ): MembershipRecord {
    this.requireRole("PLATFORM_ADMIN");
    const parsed = MembershipActivationSchema.safeParse(input);
    if (!parsed.success) {
      throw new ApiError({
        code: "VALIDATION_ERROR",
        message:
          parsed.error.issues[0]?.message ??
          "Add a reason for activating the membership.",
        status: 400,
        details: validationDetails(parsed.error),
      });
    }
    const org = this.state.organisations.find((item) => item.orgId === orgId);
    if (!org) {
      throw new ApiError({
        code: "NOT_FOUND",
        message: "Organisation not found.",
        status: 404,
      });
    }
    if (org.approvalStatus !== "APPROVED") {
      throw new ApiError({
        code: "FORBIDDEN",
        message: "Organisation must be approved before staff are activated.",
        status: 403,
      });
    }
    const membership = this.state.memberships.find(
      (item) => item.orgId === orgId && item.userId === userId,
    );
    if (!membership) {
      throw new ApiError({
        code: "NOT_FOUND",
        message: "Membership not found.",
        status: 404,
      });
    }
    if (membership.status === "ACTIVE") {
      throw new ApiError({
        code: "CONFLICT",
        message: "Membership is already active.",
        status: 409,
      });
    }
    if (membership.status === "REVOKED") {
      throw new ApiError({
        code: "CONFLICT",
        message: "Revoked membership must be reassigned.",
        status: 409,
      });
    }
    this.assertMembershipFitsOrg(
      org,
      membership.role as MembershipAssignInput["role"],
      membership.centreId,
      membership.shelterId,
    );
    const now = new Date().toISOString();
    membership.status = "ACTIVE";
    membership.updatedAt = now;
    this.audit({
      entityType: "MEMBERSHIP",
      entityId: `${orgId}:${userId}`,
      action: "MEMBERSHIP_ACTIVATED",
      reason: parsed.data.reason,
      orgScope: org.name,
    });
    return membership;
  }

  updateMembership(
    orgId: string,
    userId: string,
    input: MembershipUpdateInput,
  ): MembershipRecord {
    this.requireRole("PLATFORM_ADMIN");
    const parsed = MembershipUpdateSchema.safeParse(input);
    if (!parsed.success) {
      throw new ApiError({
        code: "VALIDATION_ERROR",
        message:
          parsed.error.issues[0]?.message ??
          "The membership update is invalid.",
        status: 400,
        details: validationDetails(parsed.error),
      });
    }
    const org = this.state.organisations.find((item) => item.orgId === orgId);
    if (!org) {
      throw new ApiError({
        code: "NOT_FOUND",
        message: "Organisation not found.",
        status: 404,
      });
    }
    const membership = this.state.memberships.find(
      (item) => item.orgId === orgId && item.userId === userId,
    );
    if (!membership) {
      throw new ApiError({
        code: "NOT_FOUND",
        message: "Membership not found.",
        status: 404,
      });
    }
    if (membership.status === "REVOKED") {
      throw new ApiError({
        code: "CONFLICT",
        message: "Revoked memberships cannot be updated.",
        status: 409,
      });
    }
    if (membership.status === "INVITED") {
      throw new ApiError({
        code: "CONFLICT",
        message: "Assign this invited membership before updating it.",
        status: 409,
      });
    }
    this.assertMembershipFitsOrg(
      org,
      parsed.data.role,
      parsed.data.centreId,
      parsed.data.shelterId,
    );
    const now = new Date().toISOString();
    membership.role = parsed.data.role;
    delete membership.centreId;
    delete membership.shelterId;
    if (parsed.data.centreId) membership.centreId = parsed.data.centreId;
    if (parsed.data.shelterId) membership.shelterId = parsed.data.shelterId;
    membership.updatedAt = now;
    this.audit({
      entityType: "MEMBERSHIP",
      entityId: `${orgId}:${userId}`,
      action: "MEMBERSHIP_UPDATED",
      reason: parsed.data.reason,
      orgScope: org.name,
    });
    return membership;
  }

  revokeMembership(
    orgId: string,
    userId: string,
    input: MembershipRevokeInput,
  ): MembershipRecord {
    this.requireRole("PLATFORM_ADMIN");
    const parsed = MembershipRevokeSchema.safeParse(input);
    if (!parsed.success) {
      throw new ApiError({
        code: "VALIDATION_ERROR",
        message:
          parsed.error.issues[0]?.message ??
          "Add a reason for revoking the membership.",
        status: 400,
        details: validationDetails(parsed.error),
      });
    }
    const org = this.state.organisations.find((item) => item.orgId === orgId);
    if (!org) {
      throw new ApiError({
        code: "NOT_FOUND",
        message: "Organisation not found.",
        status: 404,
      });
    }
    const membership = this.state.memberships.find(
      (item) => item.orgId === orgId && item.userId === userId,
    );
    if (!membership) {
      throw new ApiError({
        code: "NOT_FOUND",
        message: "Membership not found.",
        status: 404,
      });
    }
    if (membership.status === "REVOKED") {
      throw new ApiError({
        code: "CONFLICT",
        message: "Membership is already revoked.",
        status: 409,
      });
    }
    const now = new Date().toISOString();
    membership.status = "REVOKED";
    delete membership.centreId;
    delete membership.shelterId;
    membership.updatedAt = now;
    this.audit({
      entityType: "MEMBERSHIP",
      entityId: `${orgId}:${userId}`,
      action: "MEMBERSHIP_REVOKED",
      reason: parsed.data.reason,
      orgScope: org.name,
    });
    return membership;
  }

  submitContact(input: ContactMessageInput): void {
    // The proposal for POST /v1/contact has no backend yet. Demo mode keeps the
    // message in memory only and never sends it anywhere.
    if (
      !this.once(
        `contact:${input.email}:${input.subject}:${input.message.slice(0, 24)}`,
      )
    ) {
      return;
    }
    this.contactMessages.push(input);
    void notImplementedMessage("submitContactMessage");
  }

  approvedCentres(): { centreId: string; name: string }[] {
    // The demo mock models a single collection centre. Pending or approved
    // organisation records do not create extra centres automatically.
    const demoCentre = this.state.organisations.find(
      (org) =>
        org.orgId === "org-demo-chennai" && org.approvalStatus === "APPROVED",
    );
    return [{ centreId: CENTRE_ID, name: demoCentre?.name ?? CENTRE_NAME }];
  }

  resetForTests(): void {
    this.state = seedState();
    this.actor = null;
    this.contactMessages = [];
    this.idempotency.clear();
    this.sequence = 2000;
  }
  getContactCount(): number {
    return this.contactMessages.length;
  }
}

export const mockStore = new MockStore();

export const DEMO_CENTRE = { centreId: CENTRE_ID, name: CENTRE_NAME };
