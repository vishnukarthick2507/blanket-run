import { describe, expect, it } from "vitest";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient } from "@aws-sdk/lib-dynamodb";

import { DynamoDBDonationRepository } from "../../src/donation-repository.js";
import { InventoryRepository } from "../../src/repositories/inventory.js";
import { AuditRepository } from "../../src/repositories/audit.js";
import { IdempotencyRepository } from "../../src/repositories/idempotency.js";
import { DonationService } from "../../src/services/donations.js";
import { createCentreStaffAuthorizer } from "./auth-fixtures.js";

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

describe("Inventory Transaction Integration Tests - Real DynamoDB Local", () => {
  describe("Donation Verification Workflow", () => {
    it("receive donation updates status from PENDING_VERIFICATION to RECEIVED", async () => {
      const client = createClient();
      const donations = new DynamoDBDonationRepository(client, TABLE_NAME);
      const donationId = randomId("donation");

      // Create donation
      await donations.create({
        donationId,
        donorUserId: "donor-1",
        itemType: "BLANKET",
        quantity: 100,
        condition: "NEW",
        status: "PENDING_VERIFICATION",
        version: 1,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      } as any);

      // Receive donation
      await donations.receive(donationId, 95, 1, "Received 95 of 100");
      const received = await donations.get(donationId);
      expect(received?.status).toBe("RECEIVED");
      expect(received?.receivedQuantity).toBe(95);
    });

    it("verify donation with ACCEPT transitions to VERIFIED", async () => {
      const client = createClient();
      const donations = new DynamoDBDonationRepository(client, TABLE_NAME);
      const donationId = randomId("donation");

      await donations.create({
        donationId,
        donorUserId: "donor-1",
        itemType: "BLANKET",
        quantity: 100,
        condition: "NEW",
        status: "PENDING_VERIFICATION",
        version: 1,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      } as any);

      await donations.receive(donationId, 95, 1, "Received");
      await donations.verify(
        donationId,
        {
          receivedQuantity: 95,
          verifiedQuantity: 85,
          rejectedQuantity: 10,
          condition: "GOOD",
          decision: "ACCEPT",
          notes: "Verified",
        } as any,
        2,
      );

      const verified = await donations.get(donationId);
      expect(verified?.status).toBe("VERIFIED");
      expect(verified?.verifiedQuantity).toBe(85);
      expect(verified?.rejectedQuantity).toBe(10);
    });

    it("verify donation with REJECT transitions to REJECTED", async () => {
      const client = createClient();
      const donations = new DynamoDBDonationRepository(client, TABLE_NAME);
      const donationId = randomId("donation");

      await donations.create({
        donationId,
        donorUserId: "donor-1",
        itemType: "BLANKET",
        quantity: 100,
        condition: "NEW",
        status: "PENDING_VERIFICATION",
        version: 1,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      } as any);

      await donations.receive(donationId, 95, 1, "Received");
      await donations.verify(
        donationId,
        {
          receivedQuantity: 95,
          verifiedQuantity: 0,
          rejectedQuantity: 95,
          condition: "DAMAGED",
          decision: "REJECT",
          notes: "All rejected",
        } as any,
        2,
      );

      const rejected = await donations.get(donationId);
      expect(rejected?.status).toBe("REJECTED");
    });

    it("make available posts stock after VERIFIED", async () => {
      const client = createClient();
      const donations = new DynamoDBDonationRepository(client, TABLE_NAME);
      const inventoryRepo = new InventoryRepository(client, TABLE_NAME);
      const audit = new AuditRepository(client, TABLE_NAME);
      const idempotency = new IdempotencyRepository(client, TABLE_NAME);
      const donationId = randomId("donation");
      const centreId = randomId("centre");

      await donations.create({
        donationId,
        donorUserId: "donor-1",
        itemType: "BLANKET",
        quantity: 100,
        condition: "NEW",
        centreId,
        status: "PENDING_VERIFICATION",
        version: 1,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      } as any);

      await donations.receive(donationId, 100, 1, "Received");
      await donations.verify(
        donationId,
        {
          receivedQuantity: 100,
          verifiedQuantity: 85,
          rejectedQuantity: 15,
          condition: "GOOD",
          decision: "ACCEPT",
          notes: "Verified",
        } as any,
        2,
      );

      const principal = {
        userId: randomId("centre-staff"),
        role: "CENTRE_STAFF",
        groups: [],
        tokenUse: "access" as const,
      };
      const authorizer = await createCentreStaffAuthorizer(
        client,
        TABLE_NAME,
        principal.userId,
        centreId,
      );
      const svc = new DonationService({
        donations,
        inventory: inventoryRepo,
        audit,
        idempotency,
        authorizer,
      });
      await svc.makeAvailable(principal, donationId, randomId("idem-avail"));

      const donation = await donations.get(donationId);
      expect(donation?.status).toBe("AVAILABLE");

      const bal = await inventoryRepo.getBalance(centreId, "BLANKET", "GOOD");
      expect(bal?.availableQty).toBe(85);
    });

    it("idempotent make available does not double stock", async () => {
      const client = createClient();
      const donations = new DynamoDBDonationRepository(client, TABLE_NAME);
      const inventoryRepo = new InventoryRepository(client, TABLE_NAME);
      const audit = new AuditRepository(client, TABLE_NAME);
      const idempotency = new IdempotencyRepository(client, TABLE_NAME);
      const donationId = randomId("donation");
      const centreId = randomId("centre");

      await donations.create({
        donationId,
        donorUserId: "donor-1",
        itemType: "BLANKET",
        quantity: 100,
        condition: "NEW",
        centreId,
        status: "PENDING_VERIFICATION",
        version: 1,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      } as any);

      await donations.receive(donationId, 100, 1, "Received");
      await donations.verify(
        donationId,
        {
          receivedQuantity: 100,
          verifiedQuantity: 85,
          rejectedQuantity: 15,
          condition: "GOOD",
          decision: "ACCEPT",
          notes: "Verified",
        } as any,
        2,
      );

      const principal = {
        userId: randomId("centre-staff"),
        role: "CENTRE_STAFF",
        groups: [],
        tokenUse: "access" as const,
      };
      const authorizer = await createCentreStaffAuthorizer(
        client,
        TABLE_NAME,
        principal.userId,
        centreId,
      );
      const svc = new DonationService({
        donations,
        inventory: inventoryRepo,
        audit,
        idempotency,
        authorizer,
      });

      const key = randomId("idem-avail");
      await svc.makeAvailable(principal, donationId, key);
      await svc.makeAvailable(principal, donationId, key);

      const bal = await inventoryRepo.getBalance(centreId, "BLANKET", "GOOD");
      expect(bal?.availableQty).toBe(85);
    });
  });

  describe("Inventory Invariants", () => {
    it("donation pledge does not create inventory", async () => {
      const client = createClient();
      const donations = new DynamoDBDonationRepository(client, TABLE_NAME);
      const inventoryRepo = new InventoryRepository(client, TABLE_NAME);
      const donationId = randomId("donation");
      const centreId = randomId("centre");

      await donations.create({
        donationId,
        donorUserId: "donor-1",
        itemType: "BLANKET",
        quantity: 100,
        condition: "NEW",
        centreId,
        status: "PENDING_VERIFICATION",
        version: 1,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      } as any);

      const bal = await inventoryRepo.getBalance(centreId, "BLANKET", "GOOD");
      expect(bal).toBeNull();
    });

    it("rejected donation does not affect stock", async () => {
      const client = createClient();
      const donations = new DynamoDBDonationRepository(client, TABLE_NAME);
      const inventoryRepo = new InventoryRepository(client, TABLE_NAME);
      const donationId = randomId("donation");
      const centreId = randomId("centre");

      await donations.create({
        donationId,
        donorUserId: "donor-1",
        itemType: "BLANKET",
        quantity: 100,
        condition: "NEW",
        centreId,
        status: "PENDING_VERIFICATION",
        version: 1,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      } as any);

      await donations.receive(donationId, 100, 1, "Received");
      await donations.verify(
        donationId,
        {
          receivedQuantity: 100,
          verifiedQuantity: 0,
          rejectedQuantity: 100,
          condition: "DAMAGED",
          decision: "REJECT",
          notes: "All rejected",
        } as any,
        2,
      );

      const bal = await inventoryRepo.getBalance(centreId, "BLANKET", "GOOD");
      expect(bal).toBeNull();
    });

    it("zero verified quantity does not add stock", async () => {
      const client = createClient();
      const donations = new DynamoDBDonationRepository(client, TABLE_NAME);
      const inventoryRepo = new InventoryRepository(client, TABLE_NAME);
      const idempotency = new IdempotencyRepository(client, TABLE_NAME);
      const donationId = randomId("donation");
      const centreId = randomId("centre");

      await donations.create({
        donationId,
        donorUserId: "donor-1",
        itemType: "BLANKET",
        quantity: 100,
        condition: "NEW",
        centreId,
        status: "PENDING_VERIFICATION",
        version: 1,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      } as any);

      await donations.receive(donationId, 100, 1, "Received");
      await donations.verify(
        donationId,
        {
          receivedQuantity: 100,
          verifiedQuantity: 0,
          rejectedQuantity: 100,
          condition: "GOOD",
          decision: "ACCEPT",
          notes: "Zero verified",
        } as any,
        2,
      );

      try {
        // makeAvailable should throw because verifiedQty <= 0
        const principal = {
          userId: randomId("centre-staff"),
          role: "CENTRE_STAFF",
          groups: [],
          tokenUse: "access" as const,
        };
        const authorizer = await createCentreStaffAuthorizer(
          client,
          TABLE_NAME,
          principal.userId,
          centreId,
        );
        const svc = new DonationService({
          donations,
          inventory: new InventoryRepository(client, TABLE_NAME),
          audit: new AuditRepository(client, TABLE_NAME),
          idempotency,
          authorizer,
        });
        await svc.makeAvailable(principal, donationId, randomId("idem-zero"));
      } catch {
        // Expected to throw because verifiedQty <= 0
      }

      const bal = await inventoryRepo.getBalance(centreId, "BLANKET", "GOOD");
      expect(bal).toBeNull();
    });

    it("stock quantities never become negative", async () => {
      const client = createClient();
      const inventoryRepo = new InventoryRepository(client, TABLE_NAME);
      const centreId = randomId("centre");

      await inventoryRepo.ensureBalance(centreId, "BLANKET", "GOOD");
      const bal = await inventoryRepo.getBalance(centreId, "BLANKET", "GOOD");
      expect(bal).toBeDefined();

      await expect(
        inventoryRepo.adjustAvailable(
          centreId,
          "BLANKET",
          "GOOD",
          -10,
          bal!.version,
        ),
      ).rejects.toThrow();
    });
  });
});
