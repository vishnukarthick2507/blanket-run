import { PutCommand, QueryCommand, UpdateCommand } from "@aws-sdk/lib-dynamodb";
import type { DynamoDBDocumentClient } from "@aws-sdk/lib-dynamodb";

export type OutboxStatus = "PENDING" | "SENT" | "FAILED";

export interface OutboxRecord {
  outboxId: string;
  recipientKeys: string[];
  type: string;
  title: string;
  message: string;
  entityType?: string;
  entityId?: string;
  actorUserId?: string;
  status: OutboxStatus;
  attempts: number;
  lastError?: string;
  createdAt: string;
  updatedAt: string;
}

export function outboxItem(
  table: string,
  record: OutboxRecord,
): Record<string, any> {
  return {
    PK: "OUTBOX#NOTIFICATION",
    SK: `${record.createdAt}#${record.outboxId}`,
    entityType: "OUTBOX",
    ...record,
  };
}

export function outboxPutItem(table: string, record: OutboxRecord) {
  return {
    Put: {
      TableName: table,
      Item: outboxItem(table, record),
      ConditionExpression:
        "attribute_not_exists(PK) AND attribute_not_exists(SK)",
    },
  };
}

export class OutboxRepository {
  static readonly MAX_ATTEMPTS = 5;

  constructor(
    private client: DynamoDBDocumentClient,
    private tableName: string,
  ) {}

  async put(record: OutboxRecord): Promise<void> {
    await this.client.send(
      new PutCommand({
        TableName: this.tableName,
        Item: outboxItem(this.tableName, record),
        ConditionExpression:
          "attribute_not_exists(PK) AND attribute_not_exists(SK)",
      }),
    );
  }

  async listPending(limit = 50): Promise<OutboxRecord[]> {
    const pending: OutboxRecord[] = [];
    let exclusiveStartKey: Record<string, any> | undefined;
    do {
      const res = await this.client.send(
        new QueryCommand({
          TableName: this.tableName,
          KeyConditionExpression: "PK = :pk",
          FilterExpression: "#s = :pending",
          ExpressionAttributeNames: { "#s": "status" },
          ExpressionAttributeValues: {
            ":pk": "OUTBOX#NOTIFICATION",
            ":pending": "PENDING",
          },
          ScanIndexForward: true,
          ...(exclusiveStartKey
            ? { ExclusiveStartKey: exclusiveStartKey }
            : {}),
        }),
      );
      pending.push(...((res.Items as OutboxRecord[] | undefined) ?? []));
      exclusiveStartKey = res.LastEvaluatedKey;
    } while (exclusiveStartKey && pending.length < limit);
    return pending.slice(0, limit);
  }

  async markSent(record: OutboxRecord): Promise<void> {
    await this.client.send(
      new UpdateCommand({
        TableName: this.tableName,
        Key: {
          PK: "OUTBOX#NOTIFICATION",
          SK: `${record.createdAt}#${record.outboxId}`,
        },
        UpdateExpression:
          "SET #s = :s, attempts = :a, updatedAt = :u REMOVE lastError",
        ExpressionAttributeNames: { "#s": "status" },
        ExpressionAttributeValues: {
          ":s": "SENT",
          ":a": record.attempts + 1,
          ":u": new Date().toISOString(),
        },
      }),
    );
  }

  async markFailed(record: OutboxRecord, error: unknown): Promise<void> {
    const attempts = record.attempts + 1;
    const status: OutboxStatus =
      attempts >= OutboxRepository.MAX_ATTEMPTS ? "FAILED" : "PENDING";
    await this.client.send(
      new UpdateCommand({
        TableName: this.tableName,
        Key: {
          PK: "OUTBOX#NOTIFICATION",
          SK: `${record.createdAt}#${record.outboxId}`,
        },
        UpdateExpression:
          "SET #s = :s, attempts = :a, lastError = :e, updatedAt = :u",
        ExpressionAttributeNames: { "#s": "status" },
        ExpressionAttributeValues: {
          ":s": status,
          ":a": attempts,
          ":e": error instanceof Error ? error.message : String(error),
          ":u": new Date().toISOString(),
        },
      }),
    );
  }

  /** Best-effort delivery of pending records. A failure marks the record for a
   * later retry and never reverses or repeats the committed stock movement. */
  async deliverPending(
    deliver: (record: OutboxRecord) => Promise<unknown>,
    limit = 50,
  ): Promise<{ sent: number; failed: number }> {
    const pending = await this.listPending(limit);
    let sent = 0;
    let failed = 0;
    for (const record of pending) {
      try {
        await deliver(record);
        await this.markSent(record);
        sent++;
      } catch (err) {
        await this.markFailed(record, err);
        failed++;
      }
    }
    return { sent, failed };
  }
}
