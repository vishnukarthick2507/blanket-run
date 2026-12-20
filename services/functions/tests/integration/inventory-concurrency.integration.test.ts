import { describe, expect, it } from "vitest";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient } from "@aws-sdk/lib-dynamodb";

import { InventoryRepository } from "../../src/repositories/inventory.js";
import { DynamoDBDonationRepository } from "../../src/donation-repository.js";
import { IdempotencyRepository } from "../../src/repositories/idempotency.js";
import { AuditRepository } from "../../src/repositories/audit.js";
import { DonationService } from "../../src/services/donations.js";
import { createCentreStaffAuthorizer } from "./auth-fixtures.js";
import { generateDonationId, generateTestId } from "./isolated-fixtures.js";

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

async function seedBalance(inventory: InventoryRepository, quantity: number) {
  const centreId = generateTestId("centre");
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
  return { centreId, balance: seeded };
}

describe("Inventory Concurrency Integration Tests - Real DynamoDB Local", () => {
  it("two concurrent requests cannot oversubscribe available stock", async () => {
    const client = createClient();
    const inventory = new InventoryRepository(client, TABLE_NAME);
    const { centreId, balance } = await seedBalance(inventory, 100);

    const results = await Promise.allSettled([
      inventory.adjustAvailable(
        centreId,
        "BLANKET",
        "GOOD",
        -60,
        balance.version,
      ),
      inventory.adjustAvailable(
        centreId,
        "BLANKET",
        "GOOD",
        -60,
        balance.version,
      ),
    ]);
    expect(results.filter((r) => r.status === "fulfilled").length).toBe(1);
    expect(results.filter((r) => r.status === "rejected").length).toBe(1);
    const final = await inventory.getBalance(centreId, "BLANKET", "GOOD");
    expect(final?.availableQty).toBe(40);
  });

  it("concurrent reservations never make stock negative", async () => {
    const client = createClient();
    const inventory = new InventoryRepository(client, TABLE_NAME);
    const { centreId, balance } = await seedBalance(inventory, 100);

    const results = await Promise.allSettled([
      inventory.adjustAvailable(
        centreId,
        "BLANKET",
        "GOOD",
        -200,
        balance.version,
      ),
      inventory.adjustAvailable(
        centreId,
        "BLANKET",
        "GOOD",
        -200,
        balance.version,
      ),
    ]);
    expect(results.filter((r) => r.status === "rejected").length).toBe(2);
    const final = await inventory.getBalance(centreId, "BLANKET", "GOOD");
    expect(final?.availableQty).toBe(100);
  });

  it("idempotency record prevents duplicate mutations", async () => {
    const client = createClient();
    const idempotency = new IdempotencyRepository(client, TABLE_NAME);
    const key = generateTestId("key");
    const record = {
      scope: "donation:availability",
      key,
      requestHash: generateDonationId(),
      resultRef: generateDonationId(),
      createdAt: new Date().toISOString(),
      expiresAt: Math.floor(Date.now() / 1000) + 86400,
    };
    await idempotency.put(record);
    await expect(idempotency.put(record)).rejects.toThrow();
  });

  it("failed adjustment leaves no partial writes", async () => {
    const client = createClient();
    const inventory = new InventoryRepository(client, TABLE_NAME);
    const { centreId, balance } = await seedBalance(inventory, 100);

    await expect(
      inventory.adjustAvailable(
        centreId,
        "BLANKET",
        "GOOD",
        -200,
        balance.version,
      ),
    ).rejects.toThrow();
    const final = await inventory.getBalance(centreId, "BLANKET", "GOOD");
    expect(final?.availableQty).toBe(100);
  });

  it("conditional write preserves version integrity", async () => {
    const client = createClient();
    const inventory = new InventoryRepository(client, TABLE_NAME);
    const { centreId, balance } = await seedBalance(inventory, 0);

    await inventory.adjustAvailable(
      centreId,
      "BLANKET",
      "GOOD",
      50,
      balance.version,
    );
    await expect(
      inventory.adjustAvailable(
        centreId,
        "BLANKET",
        "GOOD",
        25,
        balance.version,
      ),
    ).rejects.toThrow();
    const final = await inventory.getBalance(centreId, "BLANKET", "GOOD");
    expect(final?.availableQty).toBe(50);
  });

  it("duplicate verification does not add stock twice", async () => {
    const client = createClient();
    const donations = new DynamoDBDonationRepository(client, TABLE_NAME);
    const inventoryRepo = new InventoryRepository(client, TABLE_NAME);
    const idempotency = new IdempotencyRepository(client, TABLE_NAME);
    const audit = new AuditRepository(client, TABLE_NAME);
    const donationId = generateDonationId();
    const centreId = generateTestId("centre");

    await donations.create({
      donationId,
      donorUserId: generateTestId("donor"),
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
      audit,
      idempotency,
      authorizer,
    });
    const key = generateTestId("idem-concurrent");
    await svc.makeAvailable(principal, donationId, key);
    await svc.makeAvailable(principal, donationId, key);

    const bal = await inventoryRepo.getBalance(centreId, "BLANKET", "GOOD");
    expect(bal?.availableQty).toBe(85);
  });
});
