import type {
  AllocationCancellationInput,
  AllocationCreateInput,
  ContactMessageInput,
  DonationSubmission,
  InventoryAdjustmentInput,
  MembershipActivationInput,
  MembershipAssignInput,
  MembershipRevokeInput,
  MembershipUpdateInput,
  OrganisationCreateInput,
  OrganisationReviewInput,
  ReceiveDonationInput,
  ReturnVerificationInput,
  ShelterRequest,
  TaskCancellationInput,
  TaskReceiptInput,
  TaskStatusUpdateInput,
  VerifyDonationInput,
} from "@blanket-run/shared";
import type {
  Allocation,
  AuditEvent,
  AuditQuery,
  DeliveryTask,
  Donation,
  DonationDetail,
  DonationQuery,
  InventoryBalance,
  LedgerEntry,
  MembershipRecord,
  Organisation,
  PageQuery,
  Paginated,
  RequestQuery,
  ShelterRequest as ShelterRequestDto,
  TaskQuery,
  UserProfile,
  UserSummary,
} from "@/lib/types";

export type DataSource = "mock" | "api";

/**
 * Single data boundary for the frontend. Pages and components never call
 * fetch directly. The mock implementation and the HTTP implementation both
 * satisfy this interface, so a page never mixes real and demo data.
 */
export interface DataProvider {
  readonly source: DataSource;

  getMe(): Promise<UserProfile>;
  updateMe(input: { name?: string; phone?: string }): Promise<UserProfile>;

  listDonations(query?: DonationQuery): Promise<Paginated<Donation>>;
  createDonation(
    input: DonationSubmission,
    idempotencyKey: string,
  ): Promise<Donation>;
  getDonation(donationId: string): Promise<DonationDetail>;
  receiveDonation(
    donationId: string,
    input: ReceiveDonationInput,
    idempotencyKey: string,
  ): Promise<Donation>;
  verifyDonation(
    donationId: string,
    input: VerifyDonationInput,
    idempotencyKey: string,
  ): Promise<Donation>;
  makeDonationAvailable(
    donationId: string,
    idempotencyKey: string,
  ): Promise<Donation>;

  getInventory(centreId: string): Promise<InventoryBalance[]>;
  adjustInventory(
    centreId: string,
    input: InventoryAdjustmentInput,
    idempotencyKey: string,
  ): Promise<InventoryBalance[]>;
  listLedger(
    centreId: string,
    query?: PageQuery,
  ): Promise<Paginated<LedgerEntry>>;

  listRequests(query?: RequestQuery): Promise<Paginated<ShelterRequestDto>>;
  createRequest(
    input: ShelterRequest,
    idempotencyKey: string,
  ): Promise<ShelterRequestDto>;
  getRequest(requestId: string): Promise<ShelterRequestDto>;
  approveRequest(requestId: string): Promise<ShelterRequestDto>;
  rejectRequest(requestId: string, reason?: string): Promise<ShelterRequestDto>;
  amendRequest(
    requestId: string,
    input: {
      quantity?: number;
      urgency?: "LOW" | "NORMAL" | "HIGH" | "URGENT";
      notes?: string;
      cancel?: boolean;
      reason?: string;
    },
  ): Promise<{
    request: ShelterRequestDto;
    amendmentStatus: "APPLIED" | "PENDING_APPROVAL";
  }>;
  resolveAmendment(
    requestId: string,
    input: {
      decision:
        | "CONTINUE_ORIGINAL"
        | "RETURN_EXCESS"
        | "REASSIGN_EXCESS"
        | "APPROVE_AMENDMENT";
      notes?: string;
    },
  ): Promise<{
    request: ShelterRequestDto;
    decision: string;
  }>;
  createAllocation(
    requestId: string,
    input: AllocationCreateInput,
    idempotencyKey: string,
  ): Promise<Allocation>;
  cancelAllocation(
    requestId: string,
    allocationId: string,
    input: AllocationCancellationInput,
    idempotencyKey: string,
  ): Promise<Allocation>;
  cancelTask(
    taskId: string,
    input: TaskCancellationInput,
    idempotencyKey: string,
  ): Promise<DeliveryTask>;

  listTasks(query: TaskQuery): Promise<Paginated<DeliveryTask>>;
  getTask(taskId: string): Promise<DeliveryTask>;
  claimTask(taskId: string): Promise<DeliveryTask>;
  updateTaskStatus(
    taskId: string,
    input: TaskStatusUpdateInput,
  ): Promise<DeliveryTask>;
  confirmReceipt(
    taskId: string,
    input: TaskReceiptInput,
    idempotencyKey: string,
  ): Promise<DeliveryTask>;
  verifyTaskReturn(
    taskId: string,
    input: ReturnVerificationInput,
    idempotencyKey: string,
  ): Promise<DeliveryTask>;

  listAuditEvents(query?: AuditQuery): Promise<Paginated<AuditEvent>>;

  listOrganisations(): Promise<Paginated<Organisation>>;
  listPublicOrganisations(query?: {
    type?: string;
    status?: string;
  }): Promise<Paginated<Organisation>>;
  listMyInvitations(): Promise<import("@/lib/types").InvitationRecord[]>;
  acceptInvitation(
    orgId: string,
  ): Promise<{ orgId: string; role: string; status: string }>;
  listNotifications(): Promise<import("@/lib/types").NotificationRecord[]>;
  reviewOrganisation(
    orgId: string,
    input: OrganisationReviewInput,
  ): Promise<Organisation>;
  createOrganisation(input: OrganisationCreateInput): Promise<Organisation>;
  listUsers(): Promise<Paginated<UserSummary>>;
  listMemberships(orgId: string): Promise<MembershipRecord[]>;
  assignMembership(
    orgId: string,
    input: MembershipAssignInput,
    idempotencyKey: string,
  ): Promise<MembershipRecord>;
  activateMembership(
    orgId: string,
    userId: string,
    input: MembershipActivationInput,
    idempotencyKey: string,
  ): Promise<MembershipRecord>;
  updateMembership(
    orgId: string,
    userId: string,
    input: MembershipUpdateInput,
    idempotencyKey: string,
  ): Promise<MembershipRecord>;
  revokeMembership(
    orgId: string,
    userId: string,
    input: MembershipRevokeInput,
    idempotencyKey: string,
  ): Promise<MembershipRecord>;

  submitContact(input: ContactMessageInput): Promise<void>;

  presignUpload(input: {
    purpose: "DONATION_EVIDENCE" | "DELIVERY_EVIDENCE" | "RETURN_EVIDENCE";
    contentType: "image/jpeg" | "image/png" | "image/webp" | "application/pdf";
    sizeBytes: number;
    donationId?: string;
    taskId?: string;
  }): Promise<{
    uploadUrl: string;
    objectKey: string;
    expiresAt: string;
    requiredHeaders: Record<string, string>;
  }>;
  confirmUpload(input: {
    purpose: "DONATION_EVIDENCE" | "DELIVERY_EVIDENCE" | "RETURN_EVIDENCE";
    objectKey: string;
    contentType: "image/jpeg" | "image/png" | "image/webp" | "application/pdf";
    sizeBytes: number;
    donationId?: string;
    taskId?: string;
  }): Promise<import("@/lib/types").EvidenceRecord>;
  getEvidenceUrl(
    evidenceId: string,
  ): Promise<{ url: string; expiresAt: string }>;
}

export interface CentreOption {
  centreId: string;
  name: string;
}

export interface DemoCentreDirectory {
  listApprovedCentres(): Promise<CentreOption[]>;
}

export const DEFAULT_PAGE_SIZE = 20;
