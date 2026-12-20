import {
  GetCommand,
  PutCommand,
  QueryCommand,
  TransactWriteCommand,
  UpdateCommand,
} from "@aws-sdk/lib-dynamodb";
import type { DynamoDBDocumentClient } from "@aws-sdk/lib-dynamodb";

export interface StockBalance {
  centreId: string;
  itemType: string;
  condition: string;
  availableQty: number;
  reservedQty: number;
  deliveredQty: number;
  version: number;
  updatedAt: string;
}

export class InventoryRepository {
  constructor(
    private client: DynamoDBDocumentClient,
    private tableName: string,
  ) {}

  key(centreId: string, itemType: string, condition: string) {
    return { PK: `CENTRE#${centreId}`, SK: `STOCK#${itemType}#${condition}` };
  }

  async getBalance(
    centreId: string,
    itemType: string,
    condition: string,
  ): Promise<StockBalance | null> {
    const res = await this.client.send(
      new GetCommand({
        TableName: this.tableName,
        Key: this.key(centreId, itemType, condition),
      }),
    );
    return (res.Item as StockBalance | undefined) ?? null;
  }

  async listBalances(centreId: string): Promise<StockBalance[]> {
    const res = await this.client.send(
      new QueryCommand({
        TableName: this.tableName,
        KeyConditionExpression: "PK = :pk AND begins_with(SK, :sk)",
        ExpressionAttributeValues: {
          ":pk": `CENTRE#${centreId}`,
          ":sk": "STOCK#",
        },
      }),
    );
    return (res.Items as StockBalance[] | undefined) ?? [];
  }

  async ensureBalance(
    centreId: string,
    itemType: string,
    condition: string,
  ): Promise<StockBalance> {
    const existing = await this.getBalance(centreId, itemType, condition);
    if (existing) return existing;
    const now = new Date().toISOString();
    const bal: StockBalance = {
      centreId,
      itemType,
      condition,
      availableQty: 0,
      reservedQty: 0,
      deliveredQty: 0,
      version: 1,
      updatedAt: now,
    };
    try {
      await this.client.send(
        new PutCommand({
          TableName: this.tableName,
          Item: {
            ...this.key(centreId, itemType, condition),
            entityType: "STOCK_BALANCE",
            GSI3PK: `CENTRE#${centreId}#LEDGER`,
            ...bal,
          },
          ConditionExpression:
            "attribute_not_exists(PK) AND attribute_not_exists(SK)",
        }),
      );
    } catch (error) {
      // Another writer may have created the balance first. Return that one.
      const raced = await this.getBalance(centreId, itemType, condition);
      if (raced) return raced;
      throw error;
    }
    return (await this.getBalance(centreId, itemType, condition)) ?? bal;
  }

  // Atomically adjust both available and reserved quantities in a single
  // conditional write. Use this for allocation/cancellation flows so that
  // the two balances cannot diverge under concurrent updates.
  async adjustAvailableAndReserved(
    centreId: string,
    itemType: string,
    condition: string,
    availableDelta: number,
    reservedDelta: number,
    expectedVersion: number,
  ): Promise<void> {
    const now = new Date().toISOString();
    const minAvailable = availableDelta < 0 ? -availableDelta : 0;
    const minReserved = reservedDelta < 0 ? -reservedDelta : 0;
    await this.client.send(
      new UpdateCommand({
        TableName: this.tableName,
        Key: this.key(centreId, itemType, condition),
        UpdateExpression:
          "SET availableQty = availableQty + :ad, reservedQty = reservedQty + :rd, updatedAt = :u, version = :nv",
        ConditionExpression:
          "version = :v AND availableQty >= :minAvail AND reservedQty >= :minRes",
        ExpressionAttributeValues: {
          ":ad": availableDelta,
          ":rd": reservedDelta,
          ":u": now,
          ":v": expectedVersion,
          ":nv": expectedVersion + 1,
          ":minAvail": minAvailable,
          ":minRes": minReserved,
        },
      }),
    );
  }

  // Adjust available quantity by delta (positive or negative) with version check.
  async adjustAvailable(
    centreId: string,
    itemType: string,
    condition: string,
    delta: number,
    expectedVersion: number,
  ): Promise<void> {
    const now = new Date().toISOString();
    await this.client.send(
      new UpdateCommand({
        TableName: this.tableName,
        Key: this.key(centreId, itemType, condition),
        UpdateExpression:
          "SET availableQty = availableQty + :d, updatedAt = :u, version = :nv",
        ConditionExpression: "version = :v AND availableQty >= :minQty",
        ExpressionAttributeValues: {
          ":d": delta,
          ":u": now,
          ":v": expectedVersion,
          ":nv": expectedVersion + 1,
          ":minQty": delta > 0 ? 0 : -delta,
        },
      }),
    );
  }

  async adjustReserved(
    centreId: string,
    itemType: string,
    condition: string,
    delta: number,
    expectedVersion: number,
  ): Promise<void> {
    const now = new Date().toISOString();
    await this.client.send(
      new UpdateCommand({
        TableName: this.tableName,
        Key: this.key(centreId, itemType, condition),
        UpdateExpression:
          "SET reservedQty = reservedQty + :d, updatedAt = :u, version = :nv",
        ConditionExpression: "version = :v AND reservedQty >= :minQty",
        ExpressionAttributeValues: {
          ":d": delta,
          ":u": now,
          ":v": expectedVersion,
          ":nv": expectedVersion + 1,
          ":minQty": delta > 0 ? 0 : -delta,
        },
      }),
    );
  }

  async moveReservedToDelivered(
    centreId: string,
    itemType: string,
    condition: string,
    quantity: number,
    expectedVersion: number,
  ): Promise<void> {
    const now = new Date().toISOString();
    await this.client.send(
      new UpdateCommand({
        TableName: this.tableName,
        Key: this.key(centreId, itemType, condition),
        UpdateExpression:
          "SET reservedQty = reservedQty - :q, deliveredQty = deliveredQty + :q, updatedAt = :u, version = :nv",
        ConditionExpression: "version = :v AND reservedQty >= :q",
        ExpressionAttributeValues: {
          ":q": quantity,
          ":u": now,
          ":v": expectedVersion,
          ":nv": expectedVersion + 1,
        },
      }),
    );
  }

  async appendLedger(entry: {
    centreId: string;
    itemType: string;
    condition: string;
    entryId: string;
    type:
      | "RECEIPT"
      | "RESERVATION"
      | "RELEASE"
      | "DELIVERY"
      | "ADJUSTMENT"
      | "RETURN"
      | "WRITE_OFF";
    quantityDelta: number;
    reference: string;
    note?: string;
    actorUserId: string;
    createdAt: string;
  }): Promise<void> {
    await this.client.send(
      new PutCommand({
        TableName: this.tableName,
        Item: {
          PK: `STOCK#${entry.centreId}#${entry.itemType}#${entry.condition}`,
          SK: `ENTRY#${entry.createdAt}#${entry.entryId}`,
          entityType: "STOCK_LEDGER",
          GSI3PK: `CENTRE#${entry.centreId}#LEDGER`,
          GSI3SK: `${entry.createdAt}#${entry.entryId}`,
          ...entry,
        },
      }),
    );
  }

  async listLedger(centreId: string): Promise<any[]> {
    const res = await this.client.send(
      new QueryCommand({
        TableName: this.tableName,
        IndexName: "GSI3",
        KeyConditionExpression: "GSI3PK = :pk",
        ExpressionAttributeValues: { ":pk": `CENTRE#${centreId}#LEDGER` },
      }),
    );
    return res.Items ?? [];
  }
}
