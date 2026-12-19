import { describe, expect, it, vi } from "vitest";
import { createApiClient } from "@/lib/api/client";
import { createEndpoints } from "@/lib/api/endpoints";
import { resolveDataSource } from "@/lib/data";
import { createHttpProvider } from "@/lib/data/http-provider";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function setup(fetchImpl: ReturnType<typeof vi.fn>) {
  const client = createApiClient({
    baseUrl: "https://api.example.test/",
    getToken: () => "token-abc",
    fetchImpl: fetchImpl as unknown as typeof fetch,
  });
  return createHttpProvider(client);
}

describe("HTTP data provider", () => {
  it("uses the configured base URL, bearer token, envelope and pagination", async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse({
        data: [{ donationId: "d1", status: "PENDING_VERIFICATION" }],
        meta: { requestId: "req_1", nextToken: "next-1" },
      }),
    );
    const provider = setup(fetchImpl);
    expect(provider.source).toBe("api");

    const page = await provider.listDonations({ scope: "mine", pageSize: 20 });
    expect(page.items).toHaveLength(1);
    expect(page.nextToken).toBe("next-1");

    const [url, init] = fetchImpl.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(url).toBe(
      "https://api.example.test/v1/donations?scope=mine&pageSize=20",
    );
    expect((init.headers as Headers).get("Authorization")).toBe(
      "Bearer token-abc",
    );
  });

  it("sends idempotency keys and shared-schema payloads for mutations", async () => {
    const fetchImpl = vi.fn(async (input: unknown) => {
      const url = String(input);
      if (url.endsWith("/verify")) {
        return jsonResponse({
          data: { donationId: "d1", status: "AVAILABLE" },
          meta: {},
        });
      }
      if (url.endsWith("/receipt")) {
        return jsonResponse({
          data: { taskId: "t1", status: "COMPLETED" },
          meta: {},
        });
      }
      return jsonResponse({
        data: { donationId: "d1", status: "PENDING_VERIFICATION" },
        meta: {},
      });
    });
    const provider = setup(fetchImpl);

    const verifyInput = {
      receivedQuantity: 100,
      verifiedQuantity: 85,
      rejectedQuantity: 15,
      condition: "GOOD" as const,
      decision: "ACCEPT" as const,
      notes: "15 damaged",
    };
    await provider.verifyDonation("d1", verifyInput, "idem-verify");
    const [verifyUrl, verifyInit] = fetchImpl.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(verifyUrl).toBe("https://api.example.test/v1/donations/d1/verify");
    expect(verifyInit.method).toBe("POST");
    expect(JSON.parse(String(verifyInit.body))).toEqual(verifyInput);
    expect((verifyInit.headers as Headers).get("X-Idempotency-Key")).toBe(
      "idem-verify",
    );

    const receiptInput = {
      receivedQuantity: 10,
      missingQuantity: 2,
      damagedQuantity: 1,
      notes: "Short and damaged",
    };
    await provider.confirmReceipt("t1", receiptInput, "idem-receipt");
    const [receiptUrl, receiptInit] = fetchImpl.mock.calls[1] as unknown as [
      string,
      RequestInit,
    ];
    expect(receiptUrl).toBe("https://api.example.test/v1/tasks/t1/receipt");
    expect(JSON.parse(String(receiptInit.body))).toEqual(receiptInput);
    expect((receiptInit.headers as Headers).get("X-Idempotency-Key")).toBe(
      "idem-receipt",
    );

    await provider.createDonation(
      { itemType: "BLANKET", quantity: 100, condition: "NEW" },
      "idem-donation",
    );
    const [, donationInit] = fetchImpl.mock.calls[2] as unknown as [
      string,
      RequestInit,
    ];
    expect(JSON.parse(String(donationInit.body))).toEqual({
      itemType: "BLANKET",
      quantity: 100,
      condition: "NEW",
    });
    expect((donationInit.headers as Headers).get("X-Idempotency-Key")).toBe(
      "idem-donation",
    );
  });

  it("calls lifecycle and membership endpoints with shared payloads and idempotency keys", async () => {
    const fetchImpl = vi.fn(async (input: unknown) => {
      const url = String(input);
      if (url.includes("/memberships")) {
        return jsonResponse({
          data: {
            userId: "u1",
            orgId: "org-1",
            role: "SHELTER_STAFF",
            status: "ACTIVE",
          },
          meta: {},
        });
      }
      if (url.endsWith("/availability")) {
        return jsonResponse({
          data: { donationId: "d1", status: "AVAILABLE" },
          meta: {},
        });
      }
      if (url.endsWith("/cancel")) {
        return jsonResponse({
          data: { allocationId: "a1", status: "RELEASED" },
          meta: {},
        });
      }
      if (url.endsWith("/return-verification")) {
        return jsonResponse({
          data: { taskId: "t1", status: "RETURNED" },
          meta: {},
        });
      }
      return jsonResponse({
        data: { taskId: "t1", status: "CANCELLED" },
        meta: {},
      });
    });
    const provider = setup(fetchImpl);

    await provider.makeDonationAvailable("d1", "idem-availability");
    const [availabilityUrl, availabilityInit] = fetchImpl.mock
      .calls[0] as unknown as [string, RequestInit];
    expect(availabilityUrl).toBe(
      "https://api.example.test/v1/donations/d1/availability",
    );
    expect(availabilityInit.method).toBe("POST");
    expect((availabilityInit.headers as Headers).get("X-Idempotency-Key")).toBe(
      "idem-availability",
    );

    const cancelInput = { reason: "Shelter asked to pause delivery" };
    await provider.cancelAllocation("r1", "a1", cancelInput, "idem-cancel");
    const [cancelUrl, cancelInit] = fetchImpl.mock.calls[1] as unknown as [
      string,
      RequestInit,
    ];
    expect(cancelUrl).toBe(
      "https://api.example.test/v1/requests/r1/allocations/a1/cancel",
    );
    expect(JSON.parse(String(cancelInit.body))).toEqual(cancelInput);
    expect((cancelInit.headers as Headers).get("X-Idempotency-Key")).toBe(
      "idem-cancel",
    );

    const taskCancelInput = { reason: "Centre cancelled before pickup" };
    await provider.cancelTask("t1", taskCancelInput, "idem-task-cancel");
    const [taskCancelUrl, taskCancelInit] = fetchImpl.mock
      .calls[2] as unknown as [string, RequestInit];
    expect(taskCancelUrl).toBe("https://api.example.test/v1/tasks/t1/cancel");
    expect(JSON.parse(String(taskCancelInit.body))).toEqual(taskCancelInput);

    const returnInput = {
      receivedQuantity: 10,
      usableQuantity: 8,
      damagedQuantity: 2,
      missingQuantity: 2,
      notes: "Two damaged and two missing",
    };
    await provider.verifyTaskReturn("t1", returnInput, "idem-return");
    const [returnUrl, returnInit] = fetchImpl.mock.calls[3] as unknown as [
      string,
      RequestInit,
    ];
    expect(returnUrl).toBe(
      "https://api.example.test/v1/tasks/t1/return-verification",
    );
    expect(JSON.parse(String(returnInit.body))).toEqual(returnInput);
    expect((returnInit.headers as Headers).get("X-Idempotency-Key")).toBe(
      "idem-return",
    );

    await provider.listMemberships("org-1");
    const [listUrl, listInit] = fetchImpl.mock.calls[4] as unknown as [
      string,
      RequestInit,
    ];
    expect(listUrl).toBe(
      "https://api.example.test/v1/admin/organisations/org-1/memberships",
    );
    expect(listInit.method ?? "GET").toBe("GET");

    const assignInput = {
      email: "staff@example.test",
      role: "SHELTER_STAFF" as const,
      shelterId: "org-1",
      reason: "Approved shelter staff",
    };
    await provider.assignMembership("org-1", assignInput, "idem-assign");
    const [assignUrl, assignInit] = fetchImpl.mock.calls[5] as unknown as [
      string,
      RequestInit,
    ];
    expect(assignUrl).toBe(
      "https://api.example.test/v1/admin/organisations/org-1/memberships",
    );
    expect(assignInit.method).toBe("POST");
    expect(JSON.parse(String(assignInit.body))).toEqual(assignInput);

    await provider.activateMembership(
      "org-1",
      "u1",
      { reason: "Activate invited staff" },
      "idem-activate",
    );
    const [activateUrl, activateInit] = fetchImpl.mock.calls[6] as unknown as [
      string,
      RequestInit,
    ];
    expect(activateUrl).toBe(
      "https://api.example.test/v1/admin/organisations/org-1/memberships/u1/activate",
    );
    expect(activateInit.method).toBe("POST");

    const updateInput = {
      role: "SHELTER_STAFF" as const,
      shelterId: "org-1",
      reason: "Move to shelter team",
    };
    await provider.updateMembership("org-1", "u1", updateInput, "idem-update");
    const [updateUrl, updateInit] = fetchImpl.mock.calls[7] as unknown as [
      string,
      RequestInit,
    ];
    expect(updateUrl).toBe(
      "https://api.example.test/v1/admin/organisations/org-1/memberships/u1",
    );
    expect(updateInit.method).toBe("PATCH");
    expect(JSON.parse(String(updateInit.body))).toEqual(updateInput);

    const revokeInput = { reason: "Left the organisation" };
    await provider.revokeMembership("org-1", "u1", revokeInput, "idem-revoke");
    const [revokeUrl, revokeInit] = fetchImpl.mock.calls[8] as unknown as [
      string,
      RequestInit,
    ];
    expect(revokeUrl).toBe(
      "https://api.example.test/v1/admin/organisations/org-1/memberships/u1/revoke",
    );
    expect(JSON.parse(String(revokeInit.body))).toEqual(revokeInput);

    // Organisation member invite uses the shared schema payload consistently.
    const client = createApiClient({
      baseUrl: "https://api.example.test/",
      getToken: () => "token-abc",
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    const api = createEndpoints(client);
    await api.addOrganisationMember("org-1", {
      email: "staff@example.test",
      role: "CENTRE_STAFF",
    });
    const [inviteUrl, inviteInit] = fetchImpl.mock.calls[9] as unknown as [
      string,
      RequestInit,
    ];
    expect(inviteUrl).toBe(
      "https://api.example.test/v1/admin/organisations/org-1/memberships",
    );
    expect(JSON.parse(String(inviteInit.body))).toEqual({
      email: "staff@example.test",
      role: "CENTRE_STAFF",
    });
  });

  it("calls the implemented admin, inventory, task and evidence endpoints", async () => {
    const fetchImpl = vi.fn(async (input: unknown) => {
      const url = String(input);
      if (url.includes("/inventory/ledger")) {
        return jsonResponse({ data: [], meta: {} });
      }
      if (url.includes("/inventory/adjustments")) {
        return jsonResponse({ data: { centreId: "centre-1" }, meta: {} });
      }
      if (url.includes("/v1/admin/users")) {
        return jsonResponse({ data: [], meta: {} });
      }
      if (url.includes("/v1/admin/organisations")) {
        return jsonResponse({ data: [], meta: {} });
      }
      if (url.includes("/v1/tasks/")) {
        return jsonResponse({ data: { taskId: "task-1" }, meta: {} });
      }
      if (url.includes("/v1/tasks")) {
        return jsonResponse({ data: [], meta: {} });
      }
      if (url.includes("/v1/centres/")) {
        return jsonResponse({ data: [], meta: {} });
      }
      return jsonResponse({ data: [], meta: {} });
    });
    const provider = setup(fetchImpl);

    await expect(
      provider.adjustInventory(
        "centre-1",
        {
          itemType: "BLANKET",
          condition: "GOOD",
          quantityDelta: -1,
          reason: "Correction",
        },
        "idem-adjust",
      ),
    ).resolves.toEqual([]);
    await expect(provider.listLedger("centre-1")).resolves.toMatchObject({
      items: [],
    });
    await expect(provider.getTask("task-1")).resolves.toMatchObject({
      taskId: "task-1",
    });
    await expect(
      provider.listTasks({ scope: "awaiting_receipt", pageSize: 20 }),
    ).resolves.toMatchObject({ items: [] });
    await expect(provider.listOrganisations()).resolves.toMatchObject({
      items: [],
    });
    await expect(
      provider.reviewOrganisation("org-1", {
        decision: "APPROVE",
        reason: "Reviewed",
      }),
    ).resolves.toBeDefined();
    await expect(provider.listUsers()).resolves.toMatchObject({ items: [] });
  });

  it("returns without a request for the contact endpoint", async () => {
    const fetchImpl = vi.fn();
    const provider = setup(fetchImpl);
    await expect(
      provider.submitContact({
        name: "Demo Person",
        email: "person@example.test",
        subject: "Question",
        message: "This is a demo question for the team.",
      }),
    ).resolves.toBeUndefined();
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("surfaces API errors instead of falling back to mock data", async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse(
        {
          error: {
            code: "FORBIDDEN",
            message: "You cannot view this resource.",
            details: [],
          },
          meta: { requestId: "req_2" },
        },
        403,
      ),
    );
    const provider = setup(fetchImpl);
    await expect(provider.listDonations()).rejects.toMatchObject({
      code: "FORBIDDEN",
      status: 403,
      requestId: "req_2",
    });
  });

  it("returns an empty event list when donation details have no events", async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse({
        data: {
          donation: { donationId: "d1", status: "RECEIVED" },
          events: [],
        },
        meta: {},
      }),
    );
    const provider = setup(fetchImpl);
    const detail = await provider.getDonation("d1");
    expect(detail.donation.donationId).toBe("d1");
    expect(detail.events).toEqual([]);
  });
});

describe("data source selection", () => {
  it("selects api only when NEXT_PUBLIC_DATA_SOURCE is exactly api", () => {
    const previous = process.env.NEXT_PUBLIC_DATA_SOURCE;
    try {
      process.env.NEXT_PUBLIC_DATA_SOURCE = "api";
      expect(resolveDataSource()).toBe("api");
      process.env.NEXT_PUBLIC_DATA_SOURCE = "mock";
      expect(resolveDataSource()).toBe("mock");
      process.env.NEXT_PUBLIC_DATA_SOURCE = "something-else";
      expect(resolveDataSource()).toBe("mock");
      delete process.env.NEXT_PUBLIC_DATA_SOURCE;
      expect(resolveDataSource()).toBe("mock");
    } finally {
      if (previous === undefined) {
        delete process.env.NEXT_PUBLIC_DATA_SOURCE;
      } else {
        process.env.NEXT_PUBLIC_DATA_SOURCE = previous;
      }
    }
  });
});
