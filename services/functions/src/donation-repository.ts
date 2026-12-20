import {
  GetCommand,
  PutCommand,
  QueryCommand,
  TransactWriteCommand,
  UpdateCommand,
} from "@aws-sdk/lib-dynamodb";
import type { DynamoDBDocumentClient } from "@aws-sdk/lib-dynamodb";

import type { Donation, DonationRepository } from "./donations.js";

export interface DonationEvent {
  donationId: string;
  eventId: string;
  type: string;
  actorUserId: string;
  createdAt: string;
  details?: Record<string, unknown>;
}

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

export interface LedgerEntry {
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
}

export class DynamoDBDonationRepository implements DonationRepository {
  constructor(
    private readonly client: DynamoDBDocumentClient,
    private readonly tableName: string,
  ) {
    if (!tableName.trim()) {
      throw new Error("DynamoDB table name is required.");
    }
  }

  async create(donation: Donation): Promise<void> {
    await this.client.send(
      new PutCommand({
        TableName: this.tableName,
        Item: {
          PK: `DONATION#${donation.donationId}`,
          SK: "META",
          entityType: "DONATION",
          GSI1PK: `DONATION#STATUS#${donation.status}`,
          GSI1SK: `${donation.createdAt}#${donation.donationId}`,
          GSI2PK: `USER#${donation.donorUserId}`,
          GSI2SK: `DONATION#${donation.createdAt}#${donation.donationId}`,
          GSI3PK: donation.centreId
            ? `CENTRE#${donation.centreId}#DONATION#${donation.status}`
            : undefined,
          GSI3SK: donation.centreId
            ? `${donation.createdAt}#${donation.donationId}`
            : undefined,
          ...donation,
        },
        ConditionExpression:
          "attribute_not_exists(PK) AND attribute_not_exists(SK)",
      }),
    );
  }

  async get(donationId: string): Promise<Donation | null> {
    const res = await this.client.send(
      new GetCommand({
        TableName: this.tableName,
        Key: { PK: `DONATION#${donationId}`, SK: "META" },
      }),
    );
    return (res.Item as Donation | undefined) ?? null;
  }

  async listByDonor(donorUserId: string): Promise<Donation[]> {
    const res = await this.client.send(
      new QueryCommand({
        TableName: this.tableName,
        IndexName: "GSI2",
        KeyConditionExpression: "GSI2PK = :pk AND begins_with(GSI2SK, :sk)",
        ExpressionAttributeValues: {
          ":pk": `USER#${donorUserId}`,
          ":sk": "DONATION#",
        },
      }),
    );
    return (res.Items as Donation[] | undefined) ?? [];
  }

  async listByCentreStatus(
    centreId: string,
    status: string,
  ): Promise<Donation[]> {
    const res = await this.client.send(
      new QueryCommand({
        TableName: this.tableName,
        IndexName: "GSI3",
        KeyConditionExpression: "GSI3PK = :pk",
        ExpressionAttributeValues: {
          ":pk": `CENTRE#${centreId}#DONATION#${status}`,
        },
      }),
    );
    return (res.Items as Donation[] | undefined) ?? [];
  }

  async listByStatus(status: string): Promise<Donation[]> {
    const res = await this.client.send(
      new QueryCommand({
        TableName: this.tableName,
        IndexName: "GSI1",
        KeyConditionExpression: "GSI1PK = :pk",
        ExpressionAttributeValues: { ":pk": `DONATION#STATUS#${status}` },
      }),
    );
    return (res.Items as Donation[] | undefined) ?? [];
  }

  async appendEvent(event: DonationEvent): Promise<void> {
    await this.client.send(
      new PutCommand({
        TableName: this.tableName,
        Item: {
          PK: `DONATION#${event.donationId}`,
          SK: `EVENT#${event.createdAt}#${event.eventId}`,
          entityType: "DONATION_EVENT",
          ...event,
        },
      }),
    );
  }

  async listEvents(donationId: string): Promise<DonationEvent[]> {
    const res = await this.client.send(
      new QueryCommand({
        TableName: this.tableName,
        KeyConditionExpression: "PK = :pk AND begins_with(SK, :sk)",
        ExpressionAttributeValues: {
          ":pk": `DONATION#${donationId}`,
          ":sk": "EVENT#",
        },
      }),
    );
    return (res.Items as DonationEvent[] | undefined) ?? [];
  }

  // Receive: PENDING_VERIFICATION -> RECEIVED
  async receive(
    donationId: string,
    receivedQuantity: number,
    expectedVersion: number,
    notes?: string,
  ): Promise<void> {
    const now = new Date().toISOString();
    await this.client.send(
      new UpdateCommand({
        TableName: this.tableName,
        Key: { PK: `DONATION#${donationId}`, SK: "META" },
        UpdateExpression:
          "SET receivedQuantity = :rq, #s = :s, updatedAt = :u, version = :nv, notes = :n",
        ConditionExpression: "version = :v AND #st = :expected",
        ExpressionAttributeNames: { "#st": "status", "#s": "status" },
        ExpressionAttributeValues: {
          ":rq": receivedQuantity,
          ":s": "RECEIVED",
          ":u": now,
          ":v": expectedVersion,
          ":nv": expectedVersion + 1,
          ":expected": "PENDING_VERIFICATION",
          ":n": notes ?? null,
        },
      }),
    );
  }

  // Verify: RECEIVED -> VERIFIED or REJECTED (no stock change)
  async verify(
    donationId: string,
    params: {
      receivedQuantity: number;
      verifiedQuantity: number;
      rejectedQuantity: number;
      condition: string;
      decision: "ACCEPT" | "REJECT";
      notes?: string;
    },
    expectedVersion: number,
  ): Promise<void> {
    const now = new Date().toISOString();
    const newStatus = params.decision === "ACCEPT" ? "VERIFIED" : "REJECTED";
    await this.client.send(
      new UpdateCommand({
        TableName: this.tableName,
        Key: { PK: `DONATION#${donationId}`, SK: "META" },
        UpdateExpression:
          "SET receivedQuantity = :rq, verifiedQuantity = :vq, rejectedQuantity = :rjq, verifiedCondition = :vc, decision = :d, #s = :s, updatedAt = :u, version = :nv, notes = :n",
        ConditionExpression: "version = :v AND #st = :expected",
        ExpressionAttributeNames: { "#st": "status", "#s": "status" },
        ExpressionAttributeValues: {
          ":rq": params.receivedQuantity,
          ":vq": params.verifiedQuantity,
          ":rjq": params.rejectedQuantity,
          ":vc": params.condition,
          ":d": params.decision,
          ":s": newStatus,
          ":u": now,
          ":v": expectedVersion,
          ":nv": expectedVersion + 1,
          ":expected": "RECEIVED",
          ":n": params.notes ?? null,
        },
      }),
    );
  }

  // Availability: VERIFIED -> AVAILABLE (stock posted by caller transaction)
  async markAvailable(
    donationId: string,
    expectedVersion: number,
  ): Promise<void> {
    const now = new Date().toISOString();
    await this.client.send(
      new UpdateCommand({
        TableName: this.tableName,
        Key: { PK: `DONATION#${donationId}`, SK: "META" },
        UpdateExpression: "SET #s = :s, updatedAt = :u, version = :nv",
        ConditionExpression: "version = :v AND #st = :expected",
        ExpressionAttributeNames: { "#st": "status", "#s": "status" },
        ExpressionAttributeValues: {
          ":s": "AVAILABLE",
          ":u": now,
          ":v": expectedVersion,
          ":nv": expectedVersion + 1,
          ":expected": "VERIFIED",
        },
      }),
    );
  }

  /**
   * Atomically transition a donation from VERIFIED to AVAILABLE, update
   * inventory balance, and write a ledger entry in a single DynamoDB
   * transaction. Either all three succeed or none do.
   *
   * The ledger entry uses a deterministic sort key based on the donation ID,
   * making it idempotent: a retry that reaches the transaction after it has
   * already committed will fail the ledger condition check, signaling that
   * the operation already completed.
   */
  async transactMakeAvailable(params: {
    donationId: string;
    expectedDonationVersion: number;
    centreId: string;
    itemType: string;
    condition: string;
    verifiedQty: number;
    balanceVersion: number;
    actorUserId: string;
  }): Promise<void> {
    const now = new Date().toISOString();
    const ledgerPk = `STOCK#${params.centreId}#${params.itemType}#${params.condition}`;
    const ledgerSk = `ENTRY#DONATION#${params.donationId}`;
    await this.client.send(
      new TransactWriteCommand({
        TransactItems: [
          {
            Update: {
              TableName: this.tableName,
              Key: { PK: `DONATION#${params.donationId}`, SK: "META" },
              UpdateExpression: "SET #s = :s, updatedAt = :u, version = :nv",
              ConditionExpression: "version = :v AND #st = :expected",
              ExpressionAttributeNames: { "#st": "status", "#s": "status" },
              ExpressionAttributeValues: {
                ":s": "AVAILABLE",
                ":u": now,
                ":v": params.expectedDonationVersion,
                ":nv": params.expectedDonationVersion + 1,
                ":expected": "VERIFIED",
              },
            },
          },
          {
            Update: {
              TableName: this.tableName,
              Key: {
                PK: `CENTRE#${params.centreId}`,
                SK: `STOCK#${params.itemType}#${params.condition}`,
              },
              UpdateExpression:
                "SET availableQty = availableQty + :d, updatedAt = :u, version = :nv",
              ConditionExpression: "version = :v AND availableQty >= :minQty",
              ExpressionAttributeValues: {
                ":d": params.verifiedQty,
                ":u": now,
                ":v": params.balanceVersion,
                ":nv": params.balanceVersion + 1,
                ":minQty": 0,
              },
            },
          },
          {
            Put: {
              TableName: this.tableName,
              Item: {
                PK: ledgerPk,
                SK: ledgerSk,
                entityType: "STOCK_LEDGER",
                GSI3PK: `CENTRE#${params.centreId}#LEDGER`,
                GSI3SK: `${now}#DONATION#${params.donationId}`,
                centreId: params.centreId,
                itemType: params.itemType,
                condition: params.condition,
                entryId: `DONATION#${params.donationId}`,
                type: "RECEIPT",
                quantityDelta: params.verifiedQty,
                reference: params.donationId,
                note: "Donation availability posted",
                actorUserId: params.actorUserId,
                createdAt: now,
              },
              ConditionExpression:
                "attribute_not_exists(PK) AND attribute_not_exists(SK)",
            },
          },
        ],
      }),
    );
  }
}
