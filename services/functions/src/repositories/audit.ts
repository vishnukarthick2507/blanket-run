import { PutCommand, QueryCommand } from "@aws-sdk/lib-dynamodb";
import type { DynamoDBDocumentClient } from "@aws-sdk/lib-dynamodb";

export interface AuditEvent {
  eventId: string;
  entityType: string;
  entityId: string;
  actorUserId: string;
  action: string;
  outcome: string;
  scope?: string;
  correlationId?: string;
  createdAt: string;
  details?: Record<string, unknown>;
}

export class AuditRepository {
  constructor(
    private client: DynamoDBDocumentClient,
    private tableName: string,
  ) {}

  async append(e: AuditEvent): Promise<void> {
    await this.client.send(
      new PutCommand({
        TableName: this.tableName,
        Item: {
          PK: `AUDIT#${e.entityType}#${e.entityId}`,
          SK: `EVENT#${e.createdAt}#${e.eventId}`,
          GSI3PK: "AUDIT#ALL",
          GSI3SK: `${e.createdAt}#${e.eventId}`,
          ...e,
        },
      }),
    );
  }

  async listByEntity(
    entityType: string,
    entityId: string,
  ): Promise<AuditEvent[]> {
    const res = await this.client.send(
      new QueryCommand({
        TableName: this.tableName,
        KeyConditionExpression: "PK = :pk",
        ExpressionAttributeValues: { ":pk": `AUDIT#${entityType}#${entityId}` },
      }),
    );
    return (res.Items as AuditEvent[] | undefined) ?? [];
  }

  async listAll(): Promise<AuditEvent[]> {
    const res = await this.client.send(
      new QueryCommand({
        TableName: this.tableName,
        IndexName: "GSI3",
        KeyConditionExpression: "GSI3PK = :pk",
        ExpressionAttributeValues: { ":pk": "AUDIT#ALL" },
      }),
    );
    return (res.Items as AuditEvent[] | undefined) ?? [];
  }
}
