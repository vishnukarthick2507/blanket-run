import { describe, expect, it, beforeAll } from "vitest";
import { DynamoDBClient, DescribeTableCommand } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient } from "@aws-sdk/lib-dynamodb";

import { DynamoDBDonationRepository } from "../../src/donation-repository.js";
import { InventoryRepository } from "../../src/repositories/inventory.js";
import { RequestRepository } from "../../src/repositories/requests.js";
import { TaskRepository } from "../../src/repositories/tasks.js";
import { AuditRepository } from "../../src/repositories/audit.js";
import { IdempotencyRepository } from "../../src/repositories/idempotency.js";
import { MembershipRepository } from "../../src/repositories/memberships.js";
import { OrganisationRepository } from "../../src/repositories/organisations.js";
import { UserRepository } from "../../src/repositories/users.js";
import { AllocationRepository } from "../../src/repositories/allocations.js";

const ENDPOINT = process.env.DYNAMODB_ENDPOINT ?? "http://localhost:8000";
const TABLE_NAME = process.env.TABLE_NAME ?? "BlanketRun";
const AWS_REGION = process.env.AWS_REGION ?? "ap-south-1";

function createClient(): DynamoDBDocumentClient {
  return DynamoDBDocumentClient.from(
    new DynamoDBClient({
      region: AWS_REGION,
      endpoint: ENDPOINT,
      credentials: {
        accessKeyId: process.env.AWS_ACCESS_KEY_ID ?? "test",
        secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY ?? "test",
      },
    }),
    { marshallOptions: { removeUndefinedValues: true } },
  );
}

function randomId(prefix = "test"): string {
  return `${prefix}-${Math.random().toString(36).slice(2, 9)}`;
}

describe("Repository Integration Tests - Real DynamoDB Local", () => {
  describe("DynamoDBDonationRepository", () => {
    it("creates a donation pledge without inventory changes", async () => {
      const client = createClient();
      const repo = new DynamoDBDonationRepository(client, TABLE_NAME);
      const donationId = randomId("donation");

      await expect(
        repo.create({
          donationId,
          donorUserId: "donor-1",
          itemType: "BLANKET",
          quantity: 100,
          condition: "NEW",
          status: "PENDING_VERIFICATION",
          version: 1,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        } as any),
      ).resolves.not.toThrow();
    });

    it("retrieves a donation by key", async () => {
      const client = createClient();
      const repo = new DynamoDBDonationRepository(client, TABLE_NAME);
      const donationId = randomId("donation");

      await repo.create({
        donationId,
        donorUserId: "donor-1",
        itemType: "BLANKET",
        quantity: 50,
        condition: "NEW",
        status: "PENDING_VERIFICATION",
        version: 1,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      } as any);

      const result = await repo.get(donationId);
      expect(result).toBeDefined();
      expect(result?.donationId).toBe(donationId);
    });

    it("lists events for a donation", async () => {
      const client = createClient();
      const repo = new DynamoDBDonationRepository(client, TABLE_NAME);
      const donationId = randomId("donation");

      const events = await repo.listEvents(donationId);
      expect(Array.isArray(events)).toBe(true);
    });
  });

  describe("InventoryRepository", () => {
    it("creates and retrieves stock balance", async () => {
      const client = createClient();
      const repo = new InventoryRepository(client, TABLE_NAME);
      const centreId = randomId("centre");

      await repo.ensureBalance(centreId, "BLANKET", "GOOD");

      const balance = await repo.getBalance(centreId, "BLANKET", "GOOD");
      expect(balance).toBeDefined();
      expect(balance?.availableQty).toBe(0);
      expect(balance?.reservedQty).toBe(0);
      expect(balance?.deliveredQty).toBe(0);
    });

    it("lists centre inventory", async () => {
      const client = createClient();
      const repo = new InventoryRepository(client, TABLE_NAME);

      const balances = await repo.listBalances("centre-1");
      expect(Array.isArray(balances)).toBe(true);
    });

    it("lists ledger entries", async () => {
      const client = createClient();
      const repo = new InventoryRepository(client, TABLE_NAME);

      const ledger = await repo.listLedger("centre-1");
      expect(Array.isArray(ledger)).toBe(true);
    });

    it("adjusts available quantity", async () => {
      const client = createClient();
      const repo = new InventoryRepository(client, TABLE_NAME);
      const centreId = randomId("centre");

      await repo.ensureBalance(centreId, "BLANKET", "GOOD");
      const bal = await repo.getBalance(centreId, "BLANKET", "GOOD");
      expect(bal).toBeDefined();

      await repo.adjustAvailable(centreId, "BLANKET", "GOOD", 10, bal!.version);

      const updated = await repo.getBalance(centreId, "BLANKET", "GOOD");
      expect(updated?.availableQty).toBe(10);
    });

    it("adjusts reserved quantity", async () => {
      const client = createClient();
      const repo = new InventoryRepository(client, TABLE_NAME);
      const centreId = randomId("centre");

      await repo.ensureBalance(centreId, "BLANKET", "GOOD");
      const bal = await repo.getBalance(centreId, "BLANKET", "GOOD");
      expect(bal).toBeDefined();

      await repo.adjustReserved(centreId, "BLANKET", "GOOD", 5, bal!.version);

      const updated = await repo.getBalance(centreId, "BLANKET", "GOOD");
      expect(updated?.reservedQty).toBe(5);
    });

    it("moves reserved to delivered", async () => {
      const client = createClient();
      const repo = new InventoryRepository(client, TABLE_NAME);
      const centreId = randomId("centre");

      await repo.ensureBalance(centreId, "BLANKET", "GOOD");
      const bal = await repo.getBalance(centreId, "BLANKET", "GOOD");
      expect(bal).toBeDefined();

      // First add reserved stock
      await repo.adjustReserved(centreId, "BLANKET", "GOOD", 10, bal!.version);

      const bal2 = await repo.getBalance(centreId, "BLANKET", "GOOD");
      await repo.moveReservedToDelivered(
        centreId,
        "BLANKET",
        "GOOD",
        5,
        bal2!.version,
      );

      const updated = await repo.getBalance(centreId, "BLANKET", "GOOD");
      expect(updated?.reservedQty).toBe(5);
      expect(updated?.deliveredQty).toBe(5);
    });

    it("appends ledger entry", async () => {
      const client = createClient();
      const repo = new InventoryRepository(client, TABLE_NAME);
      const centreId = randomId("centre");

      await repo.appendLedger({
        centreId,
        itemType: "BLANKET",
        condition: "GOOD",
        entryId: randomId("entry"),
        type: "RECEIPT",
        quantityDelta: 10,
        reference: "test-ref",
        note: "test note",
        actorUserId: "user-1",
        createdAt: new Date().toISOString(),
      });

      const ledger = await repo.listLedger(centreId);
      expect(ledger.length).toBeGreaterThan(0);
    });
  });

  describe("RequestRepository", () => {
    it("creates a shelter request", async () => {
      const client = createClient();
      const repo = new RequestRepository(client, TABLE_NAME);
      const requestId = randomId("req");

      await expect(
        repo.create({
          requestId,
          shelterOrgId: "org-1",
          itemType: "BLANKET",
          quantity: 50,
          urgency: "HIGH",
          status: "SUBMITTED",
          allocatedQuantity: 0,
          fulfilledQuantity: 0,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          version: 1,
        } as any),
      ).resolves.not.toThrow();
    });

    it("retrieves a request by key", async () => {
      const client = createClient();
      const repo = new RequestRepository(client, TABLE_NAME);
      const requestId = randomId("req");

      await repo.create({
        requestId,
        shelterOrgId: "org-1",
        itemType: "BLANKET",
        quantity: 50,
        urgency: "HIGH",
        status: "SUBMITTED",
        allocatedQuantity: 0,
        fulfilledQuantity: 0,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        version: 1,
      } as any);

      const result = await repo.get(requestId);
      expect(result).toBeDefined();
      expect(result?.requestId).toBe(requestId);
    });

    it("lists requests by shelter org", async () => {
      const client = createClient();
      const repo = new RequestRepository(client, TABLE_NAME);

      const items = await repo.listByShelter("org-1");
      expect(Array.isArray(items)).toBe(true);
    });

    it("lists requests by status", async () => {
      const client = createClient();
      const repo = new RequestRepository(client, TABLE_NAME);

      const items = await repo.listByStatus("SUBMITTED");
      expect(Array.isArray(items)).toBe(true);
    });

    it("updates request status", async () => {
      const client = createClient();
      const repo = new RequestRepository(client, TABLE_NAME);
      const requestId = randomId("req");

      await repo.create({
        requestId,
        shelterOrgId: "org-1",
        itemType: "BLANKET",
        quantity: 50,
        urgency: "HIGH",
        status: "SUBMITTED",
        allocatedQuantity: 0,
        fulfilledQuantity: 0,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        version: 1,
      } as any);

      await repo.updateStatus(requestId, "APPROVED", 0, 0, 1);

      const result = await repo.get(requestId);
      expect(result?.status).toBe("APPROVED");
    });
  });

  describe("TaskRepository", () => {
    it("creates a delivery task", async () => {
      const client = createClient();
      const repo = new TaskRepository(client, TABLE_NAME);
      const taskId = randomId("task");

      await expect(
        repo.create({
          taskId,
          allocationId: randomId("alloc"),
          requestId: randomId("req"),
          centreId: "centre-1",
          shelterOrgId: "org-1",
          itemType: "BLANKET",
          expectedQuantity: 50,
          status: "OPEN",
          volunteerUserId: undefined,
          volunteerName: undefined,
          receivedQuantity: undefined,
          missingQuantity: undefined,
          damagedQuantity: undefined,
          returnVerifiedAt: undefined,
          returnUsableQuantity: undefined,
          returnDamagedQuantity: undefined,
          returnMissingQuantity: undefined,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          version: 1,
        } as any),
      ).resolves.not.toThrow();
    });

    it("retrieves a task by key", async () => {
      const client = createClient();
      const repo = new TaskRepository(client, TABLE_NAME);
      const taskId = randomId("task");

      await repo.create({
        taskId,
        allocationId: randomId("alloc"),
        requestId: randomId("req"),
        centreId: "centre-1",
        shelterOrgId: "org-1",
        itemType: "BLANKET",
        expectedQuantity: 50,
        status: "OPEN",
        volunteerUserId: undefined,
        volunteerName: undefined,
        receivedQuantity: undefined,
        missingQuantity: undefined,
        damagedQuantity: undefined,
        returnVerifiedAt: undefined,
        returnUsableQuantity: undefined,
        returnDamagedQuantity: undefined,
        returnMissingQuantity: undefined,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        version: 1,
      } as any);

      const result = await repo.get(taskId);
      expect(result).toBeDefined();
      expect(result?.taskId).toBe(taskId);
    });

    it("lists open tasks", async () => {
      const client = createClient();
      const repo = new TaskRepository(client, TABLE_NAME);

      const items = await repo.listOpen();
      expect(Array.isArray(items)).toBe(true);
    });

    it("lists assigned tasks", async () => {
      const client = createClient();
      const repo = new TaskRepository(client, TABLE_NAME);

      const items = await repo.listAssigned("user-1");
      expect(Array.isArray(items)).toBe(true);
    });

    it("updates task status", async () => {
      const client = createClient();
      const repo = new TaskRepository(client, TABLE_NAME);
      const taskId = randomId("task");

      await repo.create({
        taskId,
        allocationId: randomId("alloc"),
        requestId: randomId("req"),
        centreId: "centre-1",
        shelterOrgId: "org-1",
        itemType: "BLANKET",
        expectedQuantity: 50,
        status: "OPEN",
        volunteerUserId: undefined,
        volunteerName: undefined,
        receivedQuantity: undefined,
        missingQuantity: undefined,
        damagedQuantity: undefined,
        returnVerifiedAt: undefined,
        returnUsableQuantity: undefined,
        returnDamagedQuantity: undefined,
        returnMissingQuantity: undefined,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        version: 1,
      } as any);

      await repo.updateStatus(taskId, "CLAIMED", 1, {
        volunteerUserId: "user-1",
        volunteerName: "Test User",
      });

      const result = await repo.get(taskId);
      expect(result?.status).toBe("CLAIMED");
    });
  });

  describe("AuditRepository", () => {
    it("appends an audit event", async () => {
      const client = createClient();
      const repo = new AuditRepository(client, TABLE_NAME);

      await expect(
        repo.append({
          eventId: randomId("event"),
          entityType: "DONATION",
          entityId: randomId("donation"),
          actorUserId: "user-1",
          action: "DONATION_SUBMITTED",
          outcome: "SUCCESS",
          createdAt: new Date().toISOString(),
        } as any),
      ).resolves.not.toThrow();
    });

    it("lists audit events by entity", async () => {
      const client = createClient();
      const repo = new AuditRepository(client, TABLE_NAME);

      const events = await repo.listByEntity("DONATION", randomId("donation"));
      expect(Array.isArray(events)).toBe(true);
    });

    it("lists all audit events via GSI3", async () => {
      const client = createClient();
      const repo = new AuditRepository(client, TABLE_NAME);

      const events = await repo.listAll();
      expect(Array.isArray(events)).toBe(true);
    });
  });

  describe("IdempotencyRepository", () => {
    it("stores and retrieves an idempotency record", async () => {
      const client = createClient();
      const repo = new IdempotencyRepository(client, TABLE_NAME);

      const key = randomId("key");
      const record = {
        scope: "donation:availability",
        key,
        requestHash: randomId("donation"),
        resultRef: randomId("donation"),
        createdAt: new Date().toISOString(),
        expiresAt: Math.floor(Date.now() / 1000) + 86400,
      };

      await repo.put(record);
      const result = await repo.get("donation:availability", key);
      expect(result).toBeDefined();
      expect(result?.key).toBe(key);
    });

    it("prevents duplicate idempotency records", async () => {
      const client = createClient();
      const repo = new IdempotencyRepository(client, TABLE_NAME);

      const key = randomId("key");
      const record = {
        scope: "donation:availability",
        key,
        requestHash: randomId("donation"),
        resultRef: randomId("donation"),
        createdAt: new Date().toISOString(),
        expiresAt: Math.floor(Date.now() / 1000) + 86400,
      };

      await repo.put(record);
      await expect(repo.put(record)).rejects.toThrow();
    });
  });

  describe("MembershipRepository", () => {
    it("creates and retrieves a membership", async () => {
      const client = createClient();
      const repo = new MembershipRepository(client, TABLE_NAME);
      const userId = randomId("user");

      await repo.put({
        userId,
        orgId: "org-1",
        role: "SHELTER_STAFF",
        status: "ACTIVE",
        centreId: undefined,
        shelterId: undefined,
        reason: undefined,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        version: 1,
      } as any);

      const result = await repo.get(userId, "org-1");
      expect(result).toBeDefined();
      expect(result?.userId).toBe(userId);
    });

    it("lists memberships by org", async () => {
      const client = createClient();
      const repo = new MembershipRepository(client, TABLE_NAME);

      const items = await repo.listByOrg("org-1");
      expect(Array.isArray(items)).toBe(true);
    });
  });

  describe("OrganisationRepository", () => {
    it("creates and retrieves an organisation", async () => {
      const client = createClient();
      const repo = new OrganisationRepository(client, TABLE_NAME);
      const orgId = randomId("org");

      await repo.create({
        orgId,
        name: "Test Organisation",
        type: "COLLECTION_CENTRE",
        city: "Test City",
        contactEmail: "test@example.com",
        description: "Test description",
        approvalStatus: "PENDING",
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        version: 1,
      } as any);

      const result = await repo.get(orgId);
      expect(result).toBeDefined();
      expect(result?.orgId).toBe(orgId);
    });

    it("lists organisations by status", async () => {
      const client = createClient();
      const repo = new OrganisationRepository(client, TABLE_NAME);

      const items = await repo.listByStatus("PENDING");
      expect(Array.isArray(items)).toBe(true);
    });

    it("lists all organisations via GSI3", async () => {
      const client = createClient();
      const repo = new OrganisationRepository(client, TABLE_NAME);

      const items = await repo.listAll();
      expect(Array.isArray(items)).toBe(true);
    });

    it("updates organisation status", async () => {
      const client = createClient();
      const repo = new OrganisationRepository(client, TABLE_NAME);
      const orgId = randomId("org");

      await repo.create({
        orgId,
        name: "Test Organisation",
        type: "COLLECTION_CENTRE",
        city: "Test City",
        contactEmail: "test@example.com",
        description: "Test description",
        approvalStatus: "PENDING",
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        version: 1,
      } as any);

      await repo.updateStatus(orgId, "APPROVED", 1);

      const result = await repo.get(orgId);
      expect(result?.approvalStatus).toBe("APPROVED");
    });
  });

  describe("UserRepository", () => {
    it("upserts and retrieves a user profile", async () => {
      const client = createClient();
      const repo = new UserRepository(client, TABLE_NAME);
      const userId = randomId("user");

      await repo.upsert({
        userId,
        email: "test@example.com",
        name: "Test User",
        role: "DONOR",
        status: "ACTIVE",
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        version: 1,
      } as any);

      const result = await repo.get(userId);
      expect(result).toBeDefined();
      expect(result?.userId).toBe(userId);
    });

    it("updates user status", async () => {
      const client = createClient();
      const repo = new UserRepository(client, TABLE_NAME);
      const userId = randomId("user");

      await repo.upsert({
        userId,
        email: "test@example.com",
        name: "Test User",
        role: "DONOR",
        status: "ACTIVE",
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        version: 1,
      } as any);

      await repo.setStatus(userId, "SUSPENDED", 1);

      const result = await repo.get(userId);
      expect(result?.status).toBe("SUSPENDED");
    });
  });

  describe("AllocationRepository", () => {
    it("creates and retrieves an allocation", async () => {
      const client = createClient();
      const repo = new AllocationRepository(client, TABLE_NAME);
      const requestId = randomId("req");
      const allocationId = randomId("alloc");

      await repo.create({
        allocationId,
        requestId,
        centreId: "centre-1",
        itemType: "BLANKET",
        condition: "GOOD",
        quantity: 50,
        status: "RESERVED",
        taskId: undefined,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        version: 1,
      } as any);

      const result = await repo.get(requestId, allocationId);
      expect(result).toBeDefined();
      expect(result?.allocationId).toBe(allocationId);
    });

    it("updates allocation status", async () => {
      const client = createClient();
      const repo = new AllocationRepository(client, TABLE_NAME);
      const requestId = randomId("req");
      const allocationId = randomId("alloc");

      await repo.create({
        allocationId,
        requestId,
        centreId: "centre-1",
        itemType: "BLANKET",
        condition: "GOOD",
        quantity: 50,
        status: "RESERVED",
        taskId: undefined,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        version: 1,
      } as any);

      await repo.updateStatus(requestId, allocationId, "DELIVERED", 1);

      const result = await repo.get(requestId, allocationId);
      expect(result?.status).toBe("DELIVERED");
    });
  });
});
