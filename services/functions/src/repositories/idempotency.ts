import { GetCommand, PutCommand, UpdateCommand } from "@aws-sdk/lib-dynamodb";
import type { DynamoDBDocumentClient } from "@aws-sdk/lib-dynamodb";

export interface IdempotencyRecord {
  scope: string;
  key: string;
  requestHash: string;
  resultRef?: string;
  createdAt: string;
  expiresAt: number;
  status?: "CLAIMED" | "COMPLETED";
}

export class IdempotencyRepository {
  constructor(
    private client: DynamoDBDocumentClient,
    private tableName: string,
  ) {}

  async get(scope: string, key: string): Promise<IdempotencyRecord | null> {
    const res = await this.client.send(
      new GetCommand({
        TableName: this.tableName,
        Key: { PK: `IDEMPOTENCY#${scope}#${key}`, SK: "RECORD" },
      }),
    );
    return (res.Item as IdempotencyRecord | undefined) ?? null;
  }

  async put(rec: IdempotencyRecord): Promise<void> {
    await this.client.send(
      new PutCommand({
        TableName: this.tableName,
        Item: {
          PK: `IDEMPOTENCY#${rec.scope}#${rec.key}`,
          SK: "RECORD",
          entityType: "IDEMPOTENCY",
          ...rec,
        },
        ConditionExpression:
          "attribute_not_exists(PK) AND attribute_not_exists(SK)",
      }),
    );
  }

  /**
   * Update the status of an existing idempotency record (e.g. CLAIMED →
   * COMPLETED). Uses UpdateCommand so it works even when a record already
   * exists. Does not fail if the record does not exist.
   */
  async complete(scope: string, key: string): Promise<void> {
    await this.client.send(
      new UpdateCommand({
        TableName: this.tableName,
        Key: { PK: `IDEMPOTENCY#${scope}#${key}`, SK: "RECORD" },
        UpdateExpression: "SET #status = :status",
        ExpressionAttributeNames: { "#status": "status" },
        ExpressionAttributeValues: { ":status": "COMPLETED" },
      }),
    );
  }
}
