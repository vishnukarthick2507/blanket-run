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
  ShelterRequest as ShelterRequestInput,
  TaskCancellationInput,
  TaskReceiptInput,
  TaskStatusUpdateInput,
  VerifyDonationInput,
} from "@blanket-run/shared";
import { ApiError } from "@/lib/api/client";
import type { CentreOption, DataProvider } from "@/lib/data/provider";
import { mockStore } from "@/lib/data/mock/store";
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
  ShelterRequest,
  TaskQuery,
  UserProfile,
  UserSummary,
} from "@/lib/types";

/**
 * Development mock provider. All data is fictional demo data.
 * Idempotency keys are honoured: a replayed key returns the current record
 * instead of duplicating the write.
 */
export function createMockProvider(): DataProvider {
  const responses = new Map<string, string>();
  const returnedTaskResponses = new Map<string, DeliveryTask>();
  const replay = (key: string): boolean => responses.has(key);
  const remember = (key: string, id: string): void => {
    responses.set(key, id);
  };

  return {
    source: "mock",

    async getMe(): Promise<UserProfile> {
      return mockStore.getMe();
    },
    async updateMe(input): Promise<UserProfile> {
      return mockStore.updateMe(input);
    },

    async listDonations(query?: DonationQuery): Promise<Paginated<Donation>> {
      return mockStore.listDonations(query);
    },
    async createDonation(
      input: DonationSubmission,
      idempotencyKey: string,
    ): Promise<Donation> {
      const existingId = responses.get(idempotencyKey);
      if (existingId) {
        const existing = mockStore
          .listDonations({ pageSize: 100 })
          .items.find((item) => item.donationId === existingId);
        if (existing) return existing;
      }
      const created = mockStore.createDonation(input);
      remember(idempotencyKey, created.donationId);
      return created;
    },
    async getDonation(donationId: string): Promise<DonationDetail> {
      return mockStore.getDonation(donationId);
    },
    async receiveDonation(
      donationId: string,
      input: ReceiveDonationInput,
      idempotencyKey: string,
    ): Promise<Donation> {
      if (replay(idempotencyKey)) {
        return mockStore.getDonation(donationId).donation;
      }
      const updated = mockStore.receiveDonation(donationId, input);
      remember(idempotencyKey, donationId);
      return updated;
    },
    async verifyDonation(
      donationId: string,
      input: VerifyDonationInput,
      idempotencyKey: string,
    ): Promise<Donation> {
      if (replay(idempotencyKey)) {
        return mockStore.getDonation(donationId).donation;
      }
      const updated = mockStore.verifyDonation(donationId, input);
      remember(idempotencyKey, donationId);
      return updated;
    },
    async makeDonationAvailable(
      donationId: string,
      idempotencyKey: string,
    ): Promise<Donation> {
      if (replay(idempotencyKey)) {
        return mockStore.getDonation(donationId).donation;
      }
      const updated = mockStore.makeDonationAvailable(donationId);
      remember(idempotencyKey, donationId);
      return updated;
    },

    async getInventory(centreId: string): Promise<InventoryBalance[]> {
      return mockStore.getInventory(centreId);
    },
    async adjustInventory(
      centreId: string,
      input: InventoryAdjustmentInput,
      idempotencyKey: string,
    ): Promise<InventoryBalance[]> {
      if (replay(idempotencyKey)) return mockStore.getInventory(centreId);
      const updated = mockStore.adjustInventory(centreId, input);
      remember(idempotencyKey, centreId);
      return updated;
    },
    async listLedger(
      centreId: string,
      query?: PageQuery,
    ): Promise<Paginated<LedgerEntry>> {
      return mockStore.listLedger(centreId, query);
    },

    async listRequests(
      query?: RequestQuery,
    ): Promise<Paginated<ShelterRequest>> {
      return mockStore.listRequests(query);
    },
    async createRequest(
      input: ShelterRequestInput,
      idempotencyKey: string,
    ): Promise<ShelterRequest> {
      const existing = mockStore
        .listRequests({ pageSize: 100 })
        .items.find((item) => item.requestId === responses.get(idempotencyKey));
      if (existing) return existing;
      const created = mockStore.createRequest(input);
      remember(idempotencyKey, created.requestId);
      return created;
    },
    async getRequest(requestId: string): Promise<ShelterRequest> {
      return mockStore.getRequest(requestId);
    },
    async approveRequest(requestId: string): Promise<ShelterRequest> {
      return mockStore.approveRequest(requestId);
    },
    async rejectRequest(requestId: string): Promise<ShelterRequest> {
      return mockStore.getRequest(requestId);
    },
    async amendRequest(requestId: string) {
      return {
        request: mockStore.getRequest(requestId),
        amendmentStatus: "APPLIED" as const,
      };
    },
    async resolveAmendment(requestId: string, input: { decision: string }) {
      return {
        request: mockStore.getRequest(requestId),
        decision: input.decision,
      };
    },
    async createAllocation(
      requestId: string,
      input: AllocationCreateInput,
      idempotencyKey: string,
    ): Promise<Allocation> {
      const existing = mockStore
        .listRequests({ pageSize: 100 })
        .items.find((item) => item.requestId === requestId)
        ?.allocations.find(
          (allocation) =>
            allocation.allocationId === responses.get(idempotencyKey),
        );
      if (existing) return existing;
      const created = mockStore.createAllocation(requestId, input);
      remember(idempotencyKey, created.allocationId);
      return created;
    },
    async cancelAllocation(
      requestId: string,
      allocationId: string,
      input: AllocationCancellationInput,
      idempotencyKey: string,
    ): Promise<Allocation> {
      if (replay(idempotencyKey)) {
        const existing = mockStore
          .getRequest(requestId)
          .allocations.find((item) => item.allocationId === allocationId);
        if (existing) return existing;
      }
      const updated = mockStore.cancelAllocation(
        requestId,
        allocationId,
        input,
      );
      remember(idempotencyKey, `${requestId}:${allocationId}`);
      return updated;
    },
    async cancelTask(
      taskId: string,
      input: TaskCancellationInput,
      idempotencyKey: string,
    ): Promise<DeliveryTask> {
      const previous = returnedTaskResponses.get(idempotencyKey);
      if (previous) return previous;
      const updated = mockStore.cancelTask(taskId, input);
      returnedTaskResponses.set(idempotencyKey, updated);
      return updated;
    },

    async listTasks(query: TaskQuery): Promise<Paginated<DeliveryTask>> {
      return mockStore.listTasks(query);
    },
    async getTask(taskId: string): Promise<DeliveryTask> {
      return mockStore.getTask(taskId);
    },
    async claimTask(taskId: string): Promise<DeliveryTask> {
      return mockStore.claimTask(taskId);
    },
    async updateTaskStatus(
      taskId: string,
      input: TaskStatusUpdateInput,
    ): Promise<DeliveryTask> {
      return mockStore.updateTaskStatus(taskId, input);
    },
    async confirmReceipt(
      taskId: string,
      input: TaskReceiptInput,
      idempotencyKey: string,
    ): Promise<DeliveryTask> {
      if (replay(idempotencyKey)) return mockStore.getTask(taskId);
      const updated = mockStore.confirmReceipt(taskId, input);
      remember(idempotencyKey, taskId);
      return updated;
    },
    async verifyTaskReturn(
      taskId: string,
      input: ReturnVerificationInput,
      idempotencyKey: string,
    ): Promise<DeliveryTask> {
      const previous = returnedTaskResponses.get(idempotencyKey);
      if (previous) return previous;
      const updated = mockStore.verifyTaskReturn(taskId, input);
      returnedTaskResponses.set(idempotencyKey, updated);
      return updated;
    },

    async listAuditEvents(query?: AuditQuery): Promise<Paginated<AuditEvent>> {
      return mockStore.listAuditEvents(query);
    },

    async listOrganisations(): Promise<Paginated<Organisation>> {
      return mockStore.listOrganisations();
    },
    async listPublicOrganisations(): Promise<Paginated<Organisation>> {
      return mockStore.listOrganisations();
    },
    async listMyInvitations() {
      return [];
    },
    async acceptInvitation(orgId: string) {
      return { orgId, role: "DONOR", status: "ACTIVE" };
    },
    async listNotifications() {
      return [];
    },
    async reviewOrganisation(
      orgId: string,
      input: OrganisationReviewInput,
    ): Promise<Organisation> {
      return mockStore.reviewOrganisation(orgId, input);
    },
    async createOrganisation(
      input: OrganisationCreateInput,
    ): Promise<Organisation> {
      return mockStore.createOrganisation(input);
    },
    async listUsers(): Promise<Paginated<UserSummary>> {
      return mockStore.listUsers();
    },
    async listMemberships(orgId: string): Promise<MembershipRecord[]> {
      return mockStore.listMemberships(orgId);
    },
    async assignMembership(
      orgId: string,
      input: MembershipAssignInput,
      idempotencyKey: string,
    ): Promise<MembershipRecord> {
      const previousUserId = responses.get(idempotencyKey);
      if (previousUserId) {
        const existing = mockStore
          .listMemberships(orgId)
          .find((item) => item.userId === previousUserId);
        if (existing) return existing;
      }
      const assigned = mockStore.assignMembership(orgId, input);
      remember(idempotencyKey, assigned.userId);
      return assigned;
    },
    async activateMembership(
      orgId: string,
      userId: string,
      input: MembershipActivationInput,
      idempotencyKey: string,
    ): Promise<MembershipRecord> {
      const previousUserId = responses.get(idempotencyKey);
      if (previousUserId) {
        const existing = mockStore
          .listMemberships(orgId)
          .find((item) => item.userId === previousUserId);
        if (existing) return existing;
      }
      const activated = mockStore.activateMembership(orgId, userId, input);
      remember(idempotencyKey, userId);
      return activated;
    },
    async updateMembership(
      orgId: string,
      userId: string,
      input: MembershipUpdateInput,
      idempotencyKey: string,
    ): Promise<MembershipRecord> {
      const previousUserId = responses.get(idempotencyKey);
      if (previousUserId) {
        const existing = mockStore
          .listMemberships(orgId)
          .find((item) => item.userId === previousUserId);
        if (existing) return existing;
      }
      const updated = mockStore.updateMembership(orgId, userId, input);
      remember(idempotencyKey, userId);
      return updated;
    },
    async revokeMembership(
      orgId: string,
      userId: string,
      input: MembershipRevokeInput,
      idempotencyKey: string,
    ): Promise<MembershipRecord> {
      const previousUserId = responses.get(idempotencyKey);
      if (previousUserId) {
        const existing = mockStore
          .listMemberships(orgId)
          .find((item) => item.userId === previousUserId);
        if (existing) return existing;
      }
      const revoked = mockStore.revokeMembership(orgId, userId, input);
      remember(idempotencyKey, userId);
      return revoked;
    },

    async submitContact(input: ContactMessageInput): Promise<void> {
      mockStore.submitContact(input);
    },

    async presignUpload() {
      throw new ApiError({
        code: "NOT_IMPLEMENTED",
        message:
          "Evidence uploads need the real API. This preview uses demo data and does not upload files.",
        status: 501,
      });
    },
    async confirmUpload() {
      throw new ApiError({
        code: "NOT_IMPLEMENTED",
        message:
          "Evidence uploads need the real API. This preview uses demo data and does not upload files.",
        status: 501,
      });
    },
    async getEvidenceUrl(evidenceId: string) {
      void evidenceId;
      throw new ApiError({
        code: "NOT_IMPLEMENTED",
        message:
          "Evidence viewing needs the real API. This preview uses demo data.",
        status: 501,
      });
    },
  };
}

export const mockProvider = createMockProvider();

export function listDemoCentres(): CentreOption[] {
  return mockStore.approvedCentres();
}

export function isMockAuthError(error: unknown): boolean {
  return error instanceof ApiError;
}
