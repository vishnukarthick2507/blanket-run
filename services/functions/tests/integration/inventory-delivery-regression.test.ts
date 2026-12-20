import { describe, expect, it, beforeEach, afterEach } from "vitest";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient } from "@aws-sdk/lib-dynamodb";
import { InventoryRepository } from "../../src/repositories/inventory.js";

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

describe("Inventory Delivery Regression - moveReservedToDelivered", () => {
  beforeEach(() => {
    // No setup needed - each test generates its own unique identifiers
  });

  it("delivering 5 from reserved 10 leaves reserved 5 and delivered 5", async () => {
    const testCentreId = randomId("centre");
    const testItemType = "BLANKET";
    const testCondition = "GOOD";

    const client = createClient();
    const inventory = new InventoryRepository(client, TABLE_NAME);

    // Ensure fresh balance (unique centreId means no existing record)
    await inventory.ensureBalance(testCentreId, testItemType, testCondition);
    const bal = await inventory.getBalance(
      testCentreId,
      testItemType,
      testCondition,
    );
    expect(bal?.availableQty).toBe(0);
    expect(bal?.reservedQty).toBe(0);
    expect(bal?.deliveredQty).toBe(0);

    // First: add 10 to reserved
    await inventory.adjustReserved(
      testCentreId,
      testItemType,
      testCondition,
      10,
      bal!.version,
    );
    // Fetch latest version after adjustReserved
    const bal2 = await inventory.getBalance(
      testCentreId,
      testItemType,
      testCondition,
    );
    // Now: deliver 5 from reserved using the latest version
    await inventory.moveReservedToDelivered(
      testCentreId,
      testItemType,
      testCondition,
      5,
      bal2!.version,
    );

    const bal3 = await inventory.getBalance(
      testCentreId,
      testItemType,
      testCondition,
    );
    // Expected: reserved 5, delivered 5
    expect(bal3?.reservedQty).toBe(5);
    expect(bal3?.deliveredQty).toBe(5);
  });

  it("delivering more than reserved fails conditionally", async () => {
    const testCentreId = randomId("centre");
    const testItemType = "BLANKET";
    const testCondition = "GOOD";

    const client = createClient();
    const inventory = new InventoryRepository(client, TABLE_NAME);

    await inventory.ensureBalance(testCentreId, testItemType, testCondition);
    const bal = await inventory.getBalance(
      testCentreId,
      testItemType,
      testCondition,
    );

    await inventory.adjustReserved(
      testCentreId,
      testItemType,
      testCondition,
      10,
      bal!.version,
    );
    // Fetch latest version after adjustReserved
    const bal2 = await inventory.getBalance(
      testCentreId,
      testItemType,
      testCondition,
    );

    // Attempt to deliver 15 when only 10 are reserved - should fail
    await expect(
      inventory.moveReservedToDelivered(
        testCentreId,
        testItemType,
        testCondition,
        15,
        bal2!.version,
      ),
    ).rejects.toThrow();

    // Reserved should still be 10, delivered should be 0
    const bal3 = await inventory.getBalance(
      testCentreId,
      testItemType,
      testCondition,
    );
    expect(bal3?.reservedQty).toBe(10);
    expect(bal3?.deliveredQty).toBe(0);
  });

  it("delivering all reserved sets reserved to 0 and delivered to full amount", async () => {
    const testCentreId = randomId("centre");
    const testItemType = "BLANKET";
    const testCondition = "GOOD";

    const client = createClient();
    const inventory = new InventoryRepository(client, TABLE_NAME);

    await inventory.ensureBalance(testCentreId, testItemType, testCondition);
    const bal = await inventory.getBalance(
      testCentreId,
      testItemType,
      testCondition,
    );

    await inventory.adjustReserved(
      testCentreId,
      testItemType,
      testCondition,
      10,
      bal!.version,
    );
    // Fetch latest version after adjustReserved
    const bal2 = await inventory.getBalance(
      testCentreId,
      testItemType,
      testCondition,
    );

    await inventory.moveReservedToDelivered(
      testCentreId,
      testItemType,
      testCondition,
      10,
      bal2!.version,
    );

    const bal3 = await inventory.getBalance(
      testCentreId,
      testItemType,
      testCondition,
    );
    expect(bal3?.reservedQty).toBe(0);
    expect(bal3?.deliveredQty).toBe(10);
  });

  it("idempotent deliver: delivering same amount twice does not over-deliver", async () => {
    const testCentreId = randomId("centre");
    const testItemType = "BLANKET";
    const testCondition = "GOOD";

    const client = createClient();
    const inventory = new InventoryRepository(client, TABLE_NAME);

    await inventory.ensureBalance(testCentreId, testItemType, testCondition);
    const bal = await inventory.getBalance(
      testCentreId,
      testItemType,
      testCondition,
    );

    await inventory.adjustReserved(
      testCentreId,
      testItemType,
      testCondition,
      10,
      bal!.version,
    );
    // Fetch latest version after adjustReserved
    const bal2 = await inventory.getBalance(
      testCentreId,
      testItemType,
      testCondition,
    );

    // First deliver 5
    await inventory.moveReservedToDelivered(
      testCentreId,
      testItemType,
      testCondition,
      5,
      bal2!.version,
    );
    const bal3 = await inventory.getBalance(
      testCentreId,
      testItemType,
      testCondition,
    );
    expect(bal3?.reservedQty).toBe(5);
    expect(bal3?.deliveredQty).toBe(5);

    // Second deliver 5 when 5 remain reserved - should succeed (not exceed reserved)
    await inventory.moveReservedToDelivered(
      testCentreId,
      testItemType,
      testCondition,
      5,
      bal3!.version,
    );
    // Reserved becomes 0, delivered increases by 5 to total 10
    const bal4 = await inventory.getBalance(
      testCentreId,
      testItemType,
      testCondition,
    );
    expect(bal4?.reservedQty).toBe(0);
    expect(bal4?.deliveredQty).toBe(10);
  });
});
