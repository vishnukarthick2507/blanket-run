import type { ApiClient } from "@/lib/api/client";
import { ApiError } from "@/lib/api/client";
import { createEndpoints, toPaginated } from "@/lib/api/endpoints";
import {
  notImplementedMessage,
  type ProposedEndpointKey,
} from "@/lib/api/proposed-endpoints";
import type { DataProvider } from "@/lib/data/provider";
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

function proposed(key: ProposedEndpointKey): never {
  throw new ApiError({
    code: "NOT_IMPLEMENTED",
    message: notImplementedMessage(key),
    status: 501,
  });
}

/**
 * HTTP provider for the documented /v1 API contract.
 * Proposed endpoints (see proposed-endpoints.ts) are never called here; they
 * raise a clear NOT_IMPLEMENTED error so the UI can explain what is missing.
 */
export function createHttpProvider(client: ApiClient): DataProvider {
  const api = createEndpoints(client);

  return {
    source: "api",

    async getMe(): Promise<UserProfile> {
      return api.me();
    },
    async updateMe(input): Promise<UserProfile> {
      return api.updateMe(input);
    },

    async listDonations(
      query: DonationQuery = {},
    ): Promise<Paginated<Donation>> {
      const envelope = await api.listDonations(query);
      return toPaginated(envelope);
    },
    async createDonation(input, idempotencyKey): Promise<Donation> {
      return api.createDonation(input, idempotencyKey);
    },
    async getDonation(donationId: string): Promise<DonationDetail> {
      const response = await api.getDonation(donationId);
      const { events, ...donation } = response;
      return { donation, events: events ?? [] };
    },
    async receiveDonation(
      donationId,
      input,
      idempotencyKey,
    ): Promise<Donation> {
      return api.receiveDonation(donationId, input, idempotencyKey);
    },
    async verifyDonation(donationId, input, idempotencyKey): Promise<Donation> {
      return api.verifyDonation(donationId, input, idempotencyKey);
    },
    async makeDonationAvailable(donationId, idempotencyKey): Promise<Donation> {
      return api.makeDonationAvailable(donationId, idempotencyKey);
    },

    async getInventory(centreId: string): Promise<InventoryBalance[]> {
      return api.getInventory(centreId);
    },
    async adjustInventory(
      centreId,
      input,
      idempotencyKey,
    ): Promise<InventoryBalance[]> {
      void centreId;
      void input;
      void idempotencyKey;
      return proposed("adjustInventory");
    },
    async listLedger(
      centreId: string,
      query?: PageQuery,
    ): Promise<Paginated<LedgerEntry>> {
      void centreId;
      void query;
      return proposed("listLedger");
    },

    async listRequests(
      query?: RequestQuery,
    ): Promise<Paginated<ShelterRequest>> {
      const envelope = await api.listRequests(query);
      return toPaginated(envelope);
    },
    async createRequest(input, idempotencyKey): Promise<ShelterRequest> {
      return api.createRequest(input, idempotencyKey);
    },
    async getRequest(requestId: string): Promise<ShelterRequest> {
      return api.getRequest(requestId);
    },
    async approveRequest(requestId: string): Promise<ShelterRequest> {
      return api.approveRequest(requestId);
    },
    async createAllocation(
      requestId,
      input,
      idempotencyKey,
    ): Promise<Allocation> {
      return api.createAllocation(requestId, input, idempotencyKey);
    },
    async cancelAllocation(
      requestId,
      allocationId,
      input,
      idempotencyKey,
    ): Promise<Allocation> {
      return api.cancelAllocation(
        requestId,
        allocationId,
        input,
        idempotencyKey,
      );
    },
    async cancelTask(taskId, input, idempotencyKey): Promise<DeliveryTask> {
      return api.cancelTask(taskId, input, idempotencyKey);
    },

    async listTasks(query: TaskQuery): Promise<Paginated<DeliveryTask>> {
      if (query.scope === "awaiting_receipt") {
        return proposed("listTasksAwaitingReceipt");
      }
      const envelope = await api.listTasks(query);
      return toPaginated(envelope);
    },
    async getTask(taskId: string): Promise<DeliveryTask> {
      void taskId;
      return proposed("getTask");
    },
    async claimTask(taskId: string): Promise<DeliveryTask> {
      return api.claimTask(taskId);
    },
    async updateTaskStatus(taskId, input): Promise<DeliveryTask> {
      return api.updateTaskStatus(taskId, input);
    },
    async confirmReceipt(taskId, input, idempotencyKey): Promise<DeliveryTask> {
      return api.confirmTaskReceipt(taskId, input, idempotencyKey);
    },
    async verifyTaskReturn(
      taskId,
      input,
      idempotencyKey,
    ): Promise<DeliveryTask> {
      return api.verifyTaskReturn(taskId, input, idempotencyKey);
    },

    async listAuditEvents(query?: AuditQuery): Promise<Paginated<AuditEvent>> {
      const envelope = await api.listAuditEvents(query);
      return toPaginated(envelope);
    },

    async listOrganisations(): Promise<Paginated<Organisation>> {
      return proposed("listOrganisations");
    },
    async reviewOrganisation(): Promise<Organisation> {
      return proposed("reviewOrganisation");
    },
    async createOrganisation(input): Promise<Organisation> {
      return api.createOrganisation(input);
    },
    async listUsers(): Promise<Paginated<UserSummary>> {
      return proposed("listUsers");
    },
    async listMemberships(orgId: string): Promise<MembershipRecord[]> {
      return api.listOrganisationMemberships(orgId);
    },
    async assignMembership(
      orgId,
      input,
      idempotencyKey,
    ): Promise<MembershipRecord> {
      return api.assignMembership(orgId, input, idempotencyKey);
    },
    async activateMembership(
      orgId,
      userId,
      input,
      idempotencyKey,
    ): Promise<MembershipRecord> {
      return api.activateMembership(orgId, userId, input, idempotencyKey);
    },
    async updateMembership(
      orgId,
      userId,
      input,
      idempotencyKey,
    ): Promise<MembershipRecord> {
      return api.updateMembership(orgId, userId, input, idempotencyKey);
    },
    async revokeMembership(
      orgId,
      userId,
      input,
      idempotencyKey,
    ): Promise<MembershipRecord> {
      return api.revokeMembership(orgId, userId, input, idempotencyKey);
    },

    async submitContact(): Promise<void> {
      return proposed("submitContactMessage");
    },
  };
}
