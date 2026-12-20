import type {
  DonationCondition,
  ItemType,
  VerifiedCondition,
} from "@blanket-run/shared";

export type Role =
  | "DONOR"
  | "NGO_ADMIN"
  | "CENTRE_STAFF"
  | "SHELTER_STAFF"
  | "VOLUNTEER"
  | "PLATFORM_ADMIN";

export type MembershipStatus = "ACTIVE" | "INVITED" | "SUSPENDED" | "REVOKED";

export interface Membership {
  orgId: string;
  orgName: string;
  role: Role;
  status: MembershipStatus;
  centreId?: string;
  shelterId?: string;
}

export interface MembershipRecord extends Membership {
  userId: string;
  email: string;
  name: string;
  createdAt: string;
  updatedAt: string;
}

export interface UserProfile {
  userId: string;
  name: string;
  email: string;
  phone?: string;
  memberships: Membership[];
}

export type OrganisationType = "COLLECTION_CENTRE" | "SHELTER" | "NGO";
export type OrganisationApprovalStatus = "PENDING" | "APPROVED" | "REJECTED";

export interface Organisation {
  orgId: string;
  name: string;
  type: OrganisationType;
  city: string;
  contactEmail: string;
  description?: string;
  approvalStatus: OrganisationApprovalStatus;
  createdAt: string;
  updatedAt: string;
  reviewReason?: string;
}

export type DonationStatus =
  | "PENDING_VERIFICATION"
  | "RECEIVED"
  | "VERIFIED"
  | "AVAILABLE"
  | "PARTIALLY_ALLOCATED"
  | "FULLY_ALLOCATED"
  | "DELIVERED"
  | "REJECTED"
  | "CANCELLED";

export interface Donation {
  donationId: string;
  donorUserId?: string;
  donorName?: string;
  itemType: ItemType;
  quantity: number;
  condition: DonationCondition;
  status: DonationStatus;
  receivedQuantity?: number;
  verifiedQuantity?: number;
  rejectedQuantity?: number;
  verifiedCondition?: VerifiedCondition;
  preferredCentreId?: string;
  centreId?: string;
  centreName?: string;
  notes?: string;
  staffNotes?: string;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface DonationEvent {
  eventId: string;
  donationId: string;
  type:
    | "SUBMITTED"
    | "RECEIVED"
    | "VERIFIED"
    | "AVAILABLE"
    | "REJECTED"
    | "ALLOCATED"
    | "DELIVERED"
    | "CANCELLED";
  description: string;
  actorRole?: Role;
  createdAt: string;
}

export interface EvidenceRecord {
  evidenceId: string;
  purpose: "DONATION_EVIDENCE" | "DELIVERY_EVIDENCE" | "RETURN_EVIDENCE";
  objectKey: string;
  resourceType: "DONATION" | "TASK";
  resourceId: string;
  uploadedBy: string;
  contentType: string;
  sizeBytes: number;
  status: "UPLOADED";
  createdAt: string;
}

export interface DonationDetail {
  donation: Donation;
  events: DonationEvent[];
  evidence?: EvidenceRecord[];
}

export interface InventoryBalance {
  centreId: string;
  centreName: string;
  itemType: ItemType;
  condition: VerifiedCondition;
  availableQty: number;
  reservedQty: number;
  deliveredQty: number;
  updatedAt: string;
}

export type LedgerEntryType =
  | "RECEIPT"
  | "RESERVATION"
  | "RELEASE"
  | "DELIVERY"
  | "ADJUSTMENT"
  | "RETURN"
  | "WRITE_OFF";

export interface LedgerEntry {
  entryId: string;
  centreId: string;
  itemType: ItemType;
  condition: VerifiedCondition;
  entryType: LedgerEntryType;
  quantity: number;
  referenceId?: string;
  note?: string;
  createdAt: string;
}

export type RequestUrgency = "LOW" | "NORMAL" | "HIGH" | "URGENT";

export type RequestStatus =
  | "SUBMITTED"
  | "UNDER_REVIEW"
  | "APPROVED"
  | "PARTIALLY_ALLOCATED"
  | "FULLY_ALLOCATED"
  | "FULFILLED"
  | "REJECTED"
  | "CANCELLED";

export type AllocationStatus =
  "RESERVED" | "IN_TRANSIT" | "DELIVERED" | "RELEASED";

export interface Allocation {
  allocationId: string;
  requestId: string;
  centreId: string;
  centreName: string;
  itemType: ItemType;
  condition: VerifiedCondition;
  quantity: number;
  status: AllocationStatus;
  taskId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface PendingAmendment {
  requestedQuantity: number;
  reason: string;
  requestedBy: string;
  requestedAt: string;
  status:
    | "PENDING_APPROVAL"
    | "APPROVED_RETURN"
    | "APPROVED_REASSIGN"
    | "APPROVED_PLAN"
    | "REJECTED_CONTINUE";
  resolvedBy?: string;
  resolvedAt?: string;
  decision?: string;
  resolutionNotes?: string;
}

export interface ShelterRequest {
  requestId: string;
  shelterOrgId: string;
  shelterName?: string;
  itemType: ItemType;
  quantity: number;
  urgency: RequestUrgency;
  status: RequestStatus;
  neededBy?: string;
  deliveryArea?: string;
  notes?: string;
  allocatedQuantity: number;
  fulfilledQuantity: number;
  pendingAmendment?: PendingAmendment | null;
  allocations: Allocation[];
  createdAt: string;
  updatedAt: string;
}

export interface NotificationRecord {
  notificationId: string;
  recipientKey: string;
  type: string;
  title: string;
  message: string;
  entityType?: string;
  entityId?: string;
  read: boolean;
  snsPublished: boolean;
  createdAt: string;
}

export interface InvitationRecord {
  userId: string;
  orgId: string;
  orgName: string;
  orgType?: OrganisationType;
  role: Role;
  status: "INVITED" | "ACTIVE" | "SUSPENDED" | "REVOKED";
  centreId?: string;
  shelterId?: string;
}

export type TaskStatus =
  | "OPEN"
  | "CLAIMED"
  | "PICKED_UP"
  | "IN_TRANSIT"
  | "AWAITING_RECEIPT_CONFIRMATION"
  | "COMPLETED"
  | "CANCELLED"
  | "FAILED"
  | "RETURNED";

export interface TaskEvent {
  eventId: string;
  type: TaskStatus | "RECEIPT_CONFIRMED" | "SHORT_RECEIPT" | "RETURN_VERIFIED";
  description: string;
  createdAt: string;
}

export interface DeliveryTask {
  taskId: string;
  allocationId: string;
  requestId: string;
  centreId: string;
  centreName: string;
  centreAddress?: string;
  itemType: ItemType;
  quantity: number;
  condition: VerifiedCondition;
  status: TaskStatus;
  volunteerId?: string;
  volunteerName?: string;
  deliveryArea?: string;
  /** Present only for tasks assigned to the caller or for platform admins. */
  shelterName?: string;
  expectedQuantity: number;
  receivedQuantity?: number;
  missingQuantity?: number;
  damagedQuantity?: number;
  returnVerifiedAt?: string;
  returnUsableQuantity?: number;
  returnDamagedQuantity?: number;
  returnMissingQuantity?: number;
  createdAt: string;
  updatedAt: string;
  events: TaskEvent[];
}

export interface AuditEvent {
  eventId: string;
  entityType: string;
  entityId: string;
  action: string;
  actorName: string;
  actorRole: Role;
  orgScope?: string;
  outcome: "SUCCESS" | "DENIED" | "FAILED";
  reason?: string;
  requestId: string;
  createdAt: string;
}

export interface UserSummary {
  userId: string;
  name: string;
  email: string;
  role: Role;
  organisationName?: string;
  status: "ACTIVE" | "INVITED" | "SUSPENDED";
  createdAt: string;
}

export interface Paginated<T> {
  items: T[];
  nextToken: string | null;
}

export interface PageQuery {
  nextToken?: string;
  pageSize?: number;
}

export type DonationListScope =
  "mine" | "pending" | "received" | "verified" | "all";

export interface DonationQuery extends PageQuery {
  scope?: DonationListScope;
  status?: DonationStatus;
}

export interface RequestQuery extends PageQuery {
  status?: RequestStatus;
}

export interface TaskQuery extends PageQuery {
  scope: "open" | "assigned" | "awaiting_receipt";
}

export interface AuditQuery extends PageQuery {
  entityType?: string;
  action?: string;
}
