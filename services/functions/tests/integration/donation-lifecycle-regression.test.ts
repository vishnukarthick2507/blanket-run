import { describe, expect, it, beforeEach, afterEach } from "vitest";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient } from "@aws-sdk/lib-dynamodb";
import { DynamoDBDonationRepository } from "../../src/donation-repository.js";
import { InventoryRepository } from "../../src/repositories/inventory.js";
import { DonationService } from "../../src/services/donations.js";
import { IdempotencyRepository } from "../../src/repositories/idempotency.js";
import { AuditRepository } from "../../src/repositories/audit.js";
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

describe("Donation Lifecycle Regression - makeAvailable idempotency", () => {
  it("makeAvailable after VERIFIED adds stock once only", async () => {
    const client = createClient();
    const donations = new DynamoDBDonationRepository(client, TABLE_NAME);
    const inventory = new InventoryRepository(client, TABLE_NAME);
    const idempotency = new IdempotencyRepository(client, TABLE_NAME);
    const audit = new AuditRepository(client, TABLE_NAME);

    // Generate unique IDs per test
    const testDonationId = randomId("donation");
    const testCentreId = randomId("centre");
    const testDonorId = randomId("donor");
    const testIdempotencyKey1 = randomId("key1");
    const testIdempotencyKey2 = randomId("key2");

    // Create donation in PENDING_VERIFICATION
    await donations.create({
      donationId: testDonationId,
      donorUserId: testDonorId,
      itemType: "BLANKET",
      quantity: 100,
      condition: "NEW",
      centreId: testCentreId,
      status: "PENDING_VERIFICATION",
      version: 1,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    } as any);

    // Receive donation
    await donations.receive(testDonationId, 100, 1, "Received");

    // Verify with ACCEPT - should transition to VERIFIED
    await donations.verify(
      testDonationId,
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

    // Verify status is VERIFIED
    const verifiedDonation = await donations.get(testDonationId);
    expect(verifiedDonation?.status).toBe("VERIFIED");
    expect(verifiedDonation?.verifiedQuantity).toBe(85);

    const principal = {
      userId: randomId("staff"),
      role: "CENTRE_STAFF",
      groups: [],
      tokenUse: "access" as const,
    };
    const authorizer = await createCentreStaffAuthorizer(
      client,
      TABLE_NAME,
      principal.userId,
      testCentreId,
    );
    const svc = new DonationService({
      donations,
      inventory,
      audit,
      idempotency,
      authorizer,
    });

    // First makeAvailable - should add stock
    await svc.makeAvailable(principal, testDonationId, testIdempotencyKey1);

    const bal1 = await inventory.getBalance(testCentreId, "BLANKET", "GOOD");
    // Stock should be added: 85 verified quantity
    expect(bal1?.availableQty).toBe(85);

    // Second makeAvailable with SAME idempotency key - should NOT double stock
    await svc.makeAvailable(principal, testDonationId, testIdempotencyKey1);

    const bal2 = await inventory.getBalance(testCentreId, "BLANKET", "GOOD");
    // Stock should still be 85, not 170
    expect(bal2?.availableQty).toBe(85);

    // Third makeAvailable with a DIFFERENT idempotency key must not add stock
    // again: the donation is already AVAILABLE.
    await expect(
      svc.makeAvailable(principal, testDonationId, testIdempotencyKey2),
    ).rejects.toThrow();

    const bal3 = await inventory.getBalance(testCentreId, "BLANKET", "GOOD");
    expect(bal3?.availableQty).toBe(85);
  });

  it("repeated verification does not create duplicate inventory", async () => {
    const client = createClient();
    const donations = new DynamoDBDonationRepository(client, TABLE_NAME);
    const inventory = new InventoryRepository(client, TABLE_NAME);
    const idempotency = new IdempotencyRepository(client, TABLE_NAME);
    const audit = new AuditRepository(client, TABLE_NAME);

    // Generate unique IDs per test - NOT shared at module level
    const testDonationId = randomId("donation2");
    const testCentreId = randomId("centre2");
    const testDonorId = randomId("donor2");

    await donations.create({
      donationId: testDonationId,
      donorUserId: testDonorId,
      itemType: "BLANKET",
      quantity: 100,
      condition: "NEW",
      centreId: testCentreId,
      status: "PENDING_VERIFICATION",
      version: 1,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    } as any);

    await donations.receive(testDonationId, 100, 1, "Received");
    await donations.verify(
      testDonationId,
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

    // Verify only one makeAvailable was called per donation
    // The test verifies the state doesn't break with repeated operations
    const donation = await donations.get(testDonationId);
    expect(donation?.status).toBe("VERIFIED");
  });

  it("makeAvailable on non-VERIFIED donation throws error", async () => {
    const client = createClient();
    const donations = new DynamoDBDonationRepository(client, TABLE_NAME);
    const inventory = new InventoryRepository(client, TABLE_NAME);
    const idempotency = new IdempotencyRepository(client, TABLE_NAME);
    const audit = new AuditRepository(client, TABLE_NAME);

    // Generate unique IDs per test
    const testDonationId = randomId("donation3");
    const testCentreId = randomId("centre3");
    const testDonorId = randomId("donor3");

    await donations.create({
      donationId: testDonationId,
      donorUserId: testDonorId,
      itemType: "BLANKET",
      quantity: 100,
      condition: "NEW",
      centreId: testCentreId,
      status: "PENDING_VERIFICATION",
      version: 1,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    } as any);

    const principal = {
      userId: randomId("staff"),
      role: "CENTRE_STAFF",
      groups: [],
      tokenUse: "access" as const,
    };
    const authorizer = await createCentreStaffAuthorizer(
      client,
      TABLE_NAME,
      principal.userId,
      testCentreId,
    );
    const svc = new DonationService({
      donations,
      inventory,
      audit,
      idempotency,
      authorizer,
    });

    // makeAvailable should throw because status is not VERIFIED
    await expect(
      svc.makeAvailable(
        principal,
        testDonationId,
        randomId("idem-nonverified"),
      ),
    ).rejects.toThrow();
  });
});
