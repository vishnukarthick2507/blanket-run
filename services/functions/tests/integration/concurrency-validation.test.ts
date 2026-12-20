import { describe, expect, it } from "vitest";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient } from "@aws-sdk/lib-dynamodb";
import { InventoryRepository } from "../../src/repositories/inventory.js";
import { DynamoDBDonationRepository } from "../../src/donation-repository.js";
import { IdempotencyRepository } from "../../src/repositories/idempotency.js";
import { AuditRepository } from "../../src/repositories/audit.js";
import { DonationService } from "../../src/services/donations.js";
import { createCentreStaffAuthorizer } from "./auth-fixtures.js";
import {
  generateTestId,
  generateDonationId,
  generateCentreId,
} from "./isolated-fixtures.js";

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

async function seedBalance(
  inventory: InventoryRepository,
  centreId: string,
  quantity: number,
) {
  await inventory.ensureBalance(centreId, "BLANKET", "GOOD");
  const created = await inventory.getBalance(centreId, "BLANKET", "GOOD");
  if (!created) throw new Error("Balance was not created.");
  if (quantity > 0) {
    await inventory.adjustAvailable(
      centreId,
      "BLANKET",
      "GOOD",
      quantity,
      created.version,
    );
  }
  const seeded = await inventory.getBalance(centreId, "BLANKET", "GOOD");
  if (!seeded) throw new Error("Balance was not seeded.");
  return seeded;
}

async function seedVerifiedDonation(
  client: DynamoDBDocumentClient,
  donationId: string,
  centreId: string,
  quantity: number,
) {
  const donations = new DynamoDBDonationRepository(client, TABLE_NAME);
  await donations.create({
    donationId,
    donorUserId: generateTestId("donor"),
    itemType: "BLANKET",
    quantity,
    condition: "NEW",
    centreId,
    status: "PENDING_VERIFICATION",
    version: 1,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  } as any);
  await donations.receive(donationId, quantity, 1, "Received");
  await donations.verify(
    donationId,
    {
      receivedQuantity: quantity,
      verifiedQuantity: quantity,
      rejectedQuantity: 0,
      condition: "GOOD",
      decision: "ACCEPT",
      notes: "Verified",
    } as any,
    2,
  );
  return donations;
}

describe("Concurrency Validation - Real DynamoDB Local", () => {
  describe("Concurrent Reservations", () => {
    it("two concurrent requests cannot oversubscribe available stock", async () => {
      const client = createClient();
      const inventory = new InventoryRepository(client, TABLE_NAME);
      const centreId = generateCentreId();
      const bal = await seedBalance(inventory, centreId, 100);
      expect(bal.availableQty).toBe(100);

      const results = await Promise.allSettled([
        inventory.adjustAvailable(
          centreId,
          "BLANKET",
          "GOOD",
          -60,
          bal.version,
        ),
        inventory.adjustAvailable(
          centreId,
          "BLANKET",
          "GOOD",
          -60,
          bal.version,
        ),
      ]);
      const success = results.filter((r) => r.status === "fulfilled");
      const failures = results.filter((r) => r.status === "rejected");
      expect(success.length).toBe(1);
      expect(failures.length).toBe(1);

      const finalBal = await inventory.getBalance(centreId, "BLANKET", "GOOD");
      expect(finalBal?.availableQty).toBe(40);
    });

    it("concurrent reservations never make stock negative", async () => {
      const client = createClient();
      const inventory = new InventoryRepository(client, TABLE_NAME);
      const centreId = generateCentreId();
      const bal = await seedBalance(inventory, centreId, 100);

      const results = await Promise.allSettled([
        inventory.adjustAvailable(
          centreId,
          "BLANKET",
          "GOOD",
          -200,
          bal.version,
        ),
        inventory.adjustAvailable(
          centreId,
          "BLANKET",
          "GOOD",
          -200,
          bal.version,
        ),
      ]);
      const failures = results.filter((r) => r.status === "rejected");
      expect(failures.length).toBe(2);

      const bal2 = await inventory.getBalance(centreId, "BLANKET", "GOOD");
      expect(bal2?.availableQty).toBe(100);
    });

    it("same-version concurrent requests allow only one winner", async () => {
      const client = createClient();
      const inventory = new InventoryRepository(client, TABLE_NAME);
      const centreId = generateCentreId();
      const bal = await seedBalance(inventory, centreId, 100);

      const results = await Promise.allSettled([
        inventory.adjustAvailable(
          centreId,
          "BLANKET",
          "GOOD",
          -40,
          bal.version,
        ),
        inventory.adjustAvailable(
          centreId,
          "BLANKET",
          "GOOD",
          -30,
          bal.version,
        ),
        inventory.adjustAvailable(
          centreId,
          "BLANKET",
          "GOOD",
          -30,
          bal.version,
        ),
      ]);
      const success = results.filter((r) => r.status === "fulfilled");
      const failures = results.filter((r) => r.status === "rejected");
      expect(success.length).toBe(1);
      expect(failures.length).toBe(2);

      const finalBal = await inventory.getBalance(centreId, "BLANKET", "GOOD");
      expect([60, 70]).toContain(finalBal?.availableQty);
    });
  });

  describe("Duplicate Verification Idempotency", () => {
    it("concurrent makeAvailable with the same idempotency key adds stock once", async () => {
      const client = createClient();
      const idempotency = new IdempotencyRepository(client, TABLE_NAME);
      const donationId = generateDonationId();
      const centreId = generateCentreId();
      const donations = await seedVerifiedDonation(
        client,
        donationId,
        centreId,
        85,
      );
      const inventoryRepo = new InventoryRepository(client, TABLE_NAME);
      const principal = {
        userId: generateTestId("centre-staff"),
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
        audit: new AuditRepository(client, TABLE_NAME),
        idempotency,
        authorizer,
      });
      const key = generateTestId("idem-same");
      const results = await Promise.allSettled([
        svc.makeAvailable(principal, donationId, key),
        svc.makeAvailable(principal, donationId, key),
      ]);

      // At least one request succeeds. A racing duplicate may receive a
      // conflict, but stock must be posted exactly once.
      expect(
        results.filter((r) => r.status === "fulfilled").length,
      ).toBeGreaterThanOrEqual(1);
      const bal = await inventoryRepo.getBalance(centreId, "BLANKET", "GOOD");
      expect(bal?.availableQty).toBe(85);
    });

    it("a different idempotency key cannot make the same donation available twice", async () => {
      const client = createClient();
      const idempotency = new IdempotencyRepository(client, TABLE_NAME);
      const donationId = generateDonationId();
      const centreId = generateCentreId();
      const donations = await seedVerifiedDonation(
        client,
        donationId,
        centreId,
        85,
      );
      const inventoryRepo = new InventoryRepository(client, TABLE_NAME);
      const principal = {
        userId: generateTestId("centre-staff"),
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
        audit: new AuditRepository(client, TABLE_NAME),
        idempotency,
        authorizer,
      });

      const results = await Promise.allSettled([
        svc.makeAvailable(principal, donationId, generateTestId("idem-1")),
        svc.makeAvailable(principal, donationId, generateTestId("idem-2")),
      ]);
      expect(results.filter((r) => r.status === "fulfilled").length).toBe(1);
      expect(results.filter((r) => r.status === "rejected").length).toBe(1);

      const bal = await inventoryRepo.getBalance(centreId, "BLANKET", "GOOD");
      expect(bal?.availableQty).toBe(85);
    });
  });

  describe("Conditional Write Conflicts", () => {
    it("conditional adjustment rejects when version has changed", async () => {
      const client = createClient();
      const inventory = new InventoryRepository(client, TABLE_NAME);
      const centreId = generateCentreId();
      const bal1 = await seedBalance(inventory, centreId, 0);

      await inventory.adjustAvailable(
        centreId,
        "BLANKET",
        "GOOD",
        50,
        bal1.version,
      );
      const bal2 = await inventory.getBalance(centreId, "BLANKET", "GOOD");
      expect(bal2?.availableQty).toBe(50);

      await expect(
        inventory.adjustAvailable(
          centreId,
          "BLANKET",
          "GOOD",
          25,
          bal1.version,
        ),
      ).rejects.toThrow();

      const bal3 = await inventory.getBalance(centreId, "BLANKET", "GOOD");
      expect(bal3?.availableQty).toBe(50);
    });

    it("conditional write preserves version integrity under concurrent access", async () => {
      const client = createClient();
      const inventory = new InventoryRepository(client, TABLE_NAME);
      const centreId = generateCentreId();
      const bal1 = await seedBalance(inventory, centreId, 0);

      const results = await Promise.allSettled([
        inventory.adjustAvailable(
          centreId,
          "BLANKET",
          "GOOD",
          50,
          bal1.version,
        ),
        inventory.adjustAvailable(
          centreId,
          "BLANKET",
          "GOOD",
          25,
          bal1.version,
        ),
      ]);
      expect(results.filter((r) => r.status === "fulfilled").length).toBe(1);
      expect(results.filter((r) => r.status === "rejected").length).toBe(1);

      const bal2 = await inventory.getBalance(centreId, "BLANKET", "GOOD");
      expect([25, 50]).toContain(bal2?.availableQty);
    });
  });

  describe("Atomic Transaction Safety", () => {
    it("failed adjustment leaves no partial writes", async () => {
      const client = createClient();
      const inventory = new InventoryRepository(client, TABLE_NAME);
      const centreId = generateCentreId();
      const bal = await seedBalance(inventory, centreId, 100);

      await expect(
        inventory.adjustAvailable(
          centreId,
          "BLANKET",
          "GOOD",
          -200,
          bal.version,
        ),
      ).rejects.toThrow();

      const bal2 = await inventory.getBalance(centreId, "BLANKET", "GOOD");
      expect(bal2?.availableQty).toBe(100);
    });

    it("same-version concurrent adjustments keep the ledger consistent", async () => {
      const client = createClient();
      const inventory = new InventoryRepository(client, TABLE_NAME);
      const centreId = generateCentreId();
      const bal = await seedBalance(inventory, centreId, 100);

      const results = await Promise.allSettled([
        inventory.adjustAvailable(
          centreId,
          "BLANKET",
          "GOOD",
          -30,
          bal.version,
        ),
        inventory.adjustAvailable(
          centreId,
          "BLANKET",
          "GOOD",
          -20,
          bal.version,
        ),
      ]);
      expect(results.filter((r) => r.status === "fulfilled").length).toBe(1);

      const bal2 = await inventory.getBalance(centreId, "BLANKET", "GOOD");
      expect(bal2?.availableQty).toBeGreaterThanOrEqual(70);
      expect(bal2?.availableQty).toBeLessThanOrEqual(80);
    });
  });
});
