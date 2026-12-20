import type {
  AllocationCancellationInput,
  AllocationCreateInput,
  DonationSubmission,
  MembershipActivationInput,
  MembershipAssignInput,
  MembershipRevokeInput,
  MembershipUpdateInput,
  OrganisationCreateInput,
  OrganisationMemberInviteInput,
  ReceiveDonationInput,
  ReturnVerificationInput,
  ShelterRequest,
  TaskCancellationInput,
  TaskReceiptInput,
  TaskStatusUpdateInput,
  VerifyDonationInput,
} from "@blanket-run/shared";
import {
  createIdempotencyKey,
  type ApiClient,
  type ApiEnvelope,
} from "@/lib/api/client";
import type {
  Allocation,
  AuditEvent,
  Donation,
  DonationDetail,
  DonationQuery,
  InventoryBalance,
  MembershipRecord,
  Organisation,
  Paginated,
  RequestQuery,
  ShelterRequest as ShelterRequestDto,
  TaskQuery,
  DeliveryTask,
  EvidenceRecord,
  InvitationRecord,
  NotificationRecord,
  UserProfile,
  UserSummary,
} from "@/lib/types";

/**
 * Documented endpoints from docs/API-CONTRACT.md only.
 * Every path here exists in the contract under /v1.
 */
export function createEndpoints(client: ApiClient) {
  return {
    me: () => client.requestData<UserProfile>("/v1/me"),

    updateMe: (input: { name?: string; phone?: string }) =>
      client.requestData<UserProfile>("/v1/me", {
        method: "PATCH",
        body: input,
      }),

    createOrganisation: (input: OrganisationCreateInput) =>
      client.requestData<Organisation>("/v1/organisations", {
        method: "POST",
        body: input,
        idempotencyKey: createIdempotencyKey(),
      }),

    getOrganisation: (orgId: string) =>
      client.requestData<Organisation>(
        `/v1/organisations/${encodeURIComponent(orgId)}`,
      ),

    addOrganisationMember: (
      orgId: string,
      input: OrganisationMemberInviteInput,
    ) =>
      client.requestData<unknown>(
        `/v1/admin/organisations/${encodeURIComponent(orgId)}/memberships`,
        { method: "POST", body: input, idempotencyKey: createIdempotencyKey() },
      ),

    listDonations: (query: DonationQuery & { centreId?: string } = {}) =>
      client.request<Donation[]>("/v1/donations", {
        query: {
          scope: query.scope,
          status: query.status,
          centreId: query.centreId,
          pageSize: query.pageSize,
          nextToken: query.nextToken,
        },
      }),

    createDonation: (input: DonationSubmission, idempotencyKey: string) =>
      client.requestData<Donation>("/v1/donations", {
        method: "POST",
        body: input,
        idempotencyKey,
      }),

    getDonation: (donationId: string) =>
      client.requestData<{
        donation: Donation;
        events?: DonationDetail["events"];
        evidence?: DonationDetail["evidence"];
      }>(`/v1/donations/${encodeURIComponent(donationId)}`),

    receiveDonation: (
      donationId: string,
      input: ReceiveDonationInput,
      idempotencyKey: string,
    ) =>
      client.requestData<Donation>(
        `/v1/donations/${encodeURIComponent(donationId)}/receive`,
        { method: "POST", body: input, idempotencyKey },
      ),

    verifyDonation: (
      donationId: string,
      input: VerifyDonationInput,
      idempotencyKey: string,
    ) =>
      client.requestData<Donation>(
        `/v1/donations/${encodeURIComponent(donationId)}/verify`,
        { method: "POST", body: input, idempotencyKey },
      ),

    makeDonationAvailable: (donationId: string, idempotencyKey: string) =>
      client.requestData<Donation>(
        `/v1/donations/${encodeURIComponent(donationId)}/availability`,
        { method: "POST", idempotencyKey },
      ),

    getInventory: (centreId: string) =>
      client.requestData<InventoryBalance[]>(
        `/v1/centres/${encodeURIComponent(centreId)}/inventory`,
      ),

    adjustInventory: (
      centreId: string,
      input: {
        itemType: "BLANKET" | "JACKET";
        condition: "GOOD" | "USABLE" | "DAMAGED";
        quantityDelta: number;
        reason: string;
      },
      idempotencyKey: string,
    ) =>
      client.requestData<unknown>(
        `/v1/centres/${encodeURIComponent(centreId)}/inventory/adjustments`,
        { method: "POST", body: input, idempotencyKey },
      ),

    listLedger: (
      centreId: string,
      query: { pageSize?: number; nextToken?: string } = {},
    ) =>
      client.request<Array<Record<string, any>>>(
        `/v1/centres/${encodeURIComponent(centreId)}/inventory/ledger`,
        { query: { pageSize: query.pageSize, nextToken: query.nextToken } },
      ),

    listRequests: (query: RequestQuery = {}) =>
      client.request<ShelterRequestDto[]>("/v1/requests", {
        query: {
          status: query.status,
          pageSize: query.pageSize,
          nextToken: query.nextToken,
        },
      }),

    createRequest: (input: ShelterRequest, idempotencyKey: string) =>
      client.requestData<ShelterRequestDto>("/v1/requests", {
        method: "POST",
        body: input,
        idempotencyKey,
      }),

    getRequest: (requestId: string) =>
      client.requestData<ShelterRequestDto>(
        `/v1/requests/${encodeURIComponent(requestId)}`,
      ),

    approveRequest: (requestId: string) =>
      client.requestData<ShelterRequestDto>(
        `/v1/requests/${encodeURIComponent(requestId)}/approve`,
        { method: "POST", idempotencyKey: createIdempotencyKey() },
      ),

    rejectRequest: (requestId: string, reason?: string) =>
      client.requestData<ShelterRequestDto>(
        `/v1/requests/${encodeURIComponent(requestId)}/reject`,
        {
          method: "POST",
          ...(reason ? { body: { reason } } : {}),
          idempotencyKey: createIdempotencyKey(),
        },
      ),

    amendRequest: (
      requestId: string,
      input: {
        quantity?: number;
        urgency?: "LOW" | "NORMAL" | "HIGH" | "URGENT";
        notes?: string;
        cancel?: boolean;
        reason?: string;
      },
    ) =>
      client.requestData<{
        request: ShelterRequestDto;
        amendmentStatus: "APPLIED" | "PENDING_APPROVAL";
      }>(`/v1/requests/${encodeURIComponent(requestId)}/amend`, {
        method: "POST",
        body: input,
        idempotencyKey: createIdempotencyKey(),
      }),

    resolveAmendment: (
      requestId: string,
      input: {
        decision:
          | "CONTINUE_ORIGINAL"
          | "RETURN_EXCESS"
          | "REASSIGN_EXCESS"
          | "APPROVE_AMENDMENT";
        notes?: string;
      },
    ) =>
      client.requestData<{
        request: ShelterRequestDto;
        decision: string;
      }>(`/v1/requests/${encodeURIComponent(requestId)}/amendments/resolve`, {
        method: "POST",
        body: input,
        idempotencyKey: createIdempotencyKey(),
      }),

    createAllocation: (
      requestId: string,
      input: AllocationCreateInput,
      idempotencyKey: string,
    ) =>
      client.requestData<Allocation>(
        `/v1/requests/${encodeURIComponent(requestId)}/allocations`,
        { method: "POST", body: input, idempotencyKey },
      ),

    cancelAllocation: (
      requestId: string,
      allocationId: string,
      input: AllocationCancellationInput,
      idempotencyKey: string,
    ) =>
      client.requestData<Allocation>(
        `/v1/requests/${encodeURIComponent(requestId)}/allocations/${encodeURIComponent(allocationId)}/cancel`,
        { method: "POST", body: input, idempotencyKey },
      ),

    cancelTask: (
      taskId: string,
      input: TaskCancellationInput,
      idempotencyKey: string,
    ) =>
      client.requestData<DeliveryTask>(
        `/v1/tasks/${encodeURIComponent(taskId)}/cancel`,
        { method: "POST", body: input, idempotencyKey },
      ),

    listTasks: (query: TaskQuery) =>
      client.request<DeliveryTask[]>("/v1/tasks", {
        query: {
          scope: query.scope,
          pageSize: query.pageSize,
          nextToken: query.nextToken,
        },
      }),

    claimTask: (taskId: string) =>
      client.requestData<DeliveryTask>(
        `/v1/tasks/${encodeURIComponent(taskId)}/claim`,
        {
          method: "POST",
        },
      ),

    updateTaskStatus: (taskId: string, input: TaskStatusUpdateInput) =>
      client.requestData<DeliveryTask>(
        `/v1/tasks/${encodeURIComponent(taskId)}/status`,
        {
          method: "POST",
          body: input,
        },
      ),

    confirmTaskReceipt: (
      taskId: string,
      input: TaskReceiptInput,
      idempotencyKey: string,
    ) =>
      client.requestData<DeliveryTask>(
        `/v1/tasks/${encodeURIComponent(taskId)}/receipt`,
        { method: "POST", body: input, idempotencyKey },
      ),

    verifyTaskReturn: (
      taskId: string,
      input: ReturnVerificationInput,
      idempotencyKey: string,
    ) =>
      client.requestData<DeliveryTask>(
        `/v1/tasks/${encodeURIComponent(taskId)}/return-verification`,
        { method: "POST", body: input, idempotencyKey },
      ),

    getTask: (taskId: string) =>
      client.requestData<DeliveryTask>(
        `/v1/tasks/${encodeURIComponent(taskId)}`,
      ),

    listOrganisationMemberships: (orgId: string) =>
      client.requestData<MembershipRecord[]>(
        `/v1/admin/organisations/${encodeURIComponent(orgId)}/memberships`,
      ),

    assignMembership: (
      orgId: string,
      input: MembershipAssignInput,
      idempotencyKey: string,
    ) =>
      client.requestData<MembershipRecord>(
        `/v1/admin/organisations/${encodeURIComponent(orgId)}/memberships`,
        { method: "POST", body: input, idempotencyKey },
      ),

    activateMembership: (
      orgId: string,
      userId: string,
      input: MembershipActivationInput,
      idempotencyKey: string,
    ) =>
      client.requestData<MembershipRecord>(
        `/v1/admin/organisations/${encodeURIComponent(orgId)}/memberships/${encodeURIComponent(userId)}/activate`,
        { method: "POST", body: input, idempotencyKey },
      ),

    updateMembership: (
      orgId: string,
      userId: string,
      input: MembershipUpdateInput,
      idempotencyKey: string,
    ) =>
      client.requestData<MembershipRecord>(
        `/v1/admin/organisations/${encodeURIComponent(orgId)}/memberships/${encodeURIComponent(userId)}`,
        { method: "PATCH", body: input, idempotencyKey },
      ),

    revokeMembership: (
      orgId: string,
      userId: string,
      input: MembershipRevokeInput,
      idempotencyKey: string,
    ) =>
      client.requestData<MembershipRecord>(
        `/v1/admin/organisations/${encodeURIComponent(orgId)}/memberships/${encodeURIComponent(userId)}/revoke`,
        { method: "POST", body: input, idempotencyKey },
      ),

    presignUpload: (input: {
      purpose: "DONATION_EVIDENCE" | "DELIVERY_EVIDENCE" | "RETURN_EVIDENCE";
      contentType:
        "image/jpeg" | "image/png" | "image/webp" | "application/pdf";
      sizeBytes: number;
      donationId?: string;
      taskId?: string;
    }) =>
      client.requestData<{
        uploadUrl: string;
        objectKey: string;
        expiresAt: string;
        requiredHeaders: Record<string, string>;
      }>("/v1/uploads/presign", { method: "POST", body: input }),

    listAuditEvents: (
      query: {
        entityType?: string;
        action?: string;
        pageSize?: number;
        nextToken?: string;
      } = {},
    ) =>
      client.request<AuditEvent[]>("/v1/admin/audit-events", {
        query: {
          entityType: query.entityType,
          action: query.action,
          pageSize: query.pageSize,
          nextToken: query.nextToken,
        },
      }),

    listOrganisations: () =>
      client.request<Organisation[]>("/v1/admin/organisations"),

    listPublicOrganisations: (query?: { type?: string; status?: string }) =>
      client.request<Organisation[]>("/v1/organisations", {
        ...(query ? { query } : {}),
      }),

    listMyInvitations: () =>
      client.requestData<InvitationRecord[]>("/v1/me/invitations"),

    acceptInvitation: (orgId: string) =>
      client.requestData<{ orgId: string; role: string; status: string }>(
        `/v1/me/invitations/${encodeURIComponent(orgId)}/accept`,
        { method: "POST", idempotencyKey: createIdempotencyKey() },
      ),

    listNotifications: () =>
      client.requestData<NotificationRecord[]>("/v1/notifications"),

    reviewOrganisation: (
      orgId: string,
      input: { decision: "APPROVE" | "REJECT"; reason: string },
    ) =>
      client.requestData<Organisation>(
        `/v1/admin/organisations/${encodeURIComponent(orgId)}/review`,
        { method: "POST", body: input, idempotencyKey: createIdempotencyKey() },
      ),

    listUsers: () => client.request<UserSummary[]>("/v1/admin/users"),

    confirmUpload: (input: {
      purpose: "DONATION_EVIDENCE" | "DELIVERY_EVIDENCE" | "RETURN_EVIDENCE";
      objectKey: string;
      contentType:
        "image/jpeg" | "image/png" | "image/webp" | "application/pdf";
      sizeBytes: number;
      donationId?: string;
      taskId?: string;
    }) =>
      client.requestData<EvidenceRecord>("/v1/uploads/confirm", {
        method: "POST",
        body: input,
      }),

    getEvidenceUrl: (evidenceId: string) =>
      client.requestData<{
        url: string;
        expiresAt: string;
      }>(`/v1/evidence/${encodeURIComponent(evidenceId)}/url`),
  };
}

export type ApiEndpoints = ReturnType<typeof createEndpoints>;

export function toPaginated<T>(envelope: ApiEnvelope<T[]>): Paginated<T> {
  return { items: envelope.data, nextToken: envelope.meta.nextToken ?? null };
}
