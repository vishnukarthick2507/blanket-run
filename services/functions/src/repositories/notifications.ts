import { PutCommand, QueryCommand, UpdateCommand } from "@aws-sdk/lib-dynamodb";
import type { DynamoDBDocumentClient } from "@aws-sdk/lib-dynamodb";

export interface NotificationRecord {
  notificationId: string;
  recipientKey: string;
  type: string;
  title: string;
  message: string;
  entityType?: string;
  entityId?: string;
  actorUserId?: string;
  read: boolean;
  snsPublished: boolean;
  createdAt: string;
}

export class NotificationRepository {
  constructor(
    private client: DynamoDBDocumentClient,
    private tableName: string,
  ) {}

  async put(record: NotificationRecord): Promise<void> {
    await this.client.send(
      new PutCommand({
        TableName: this.tableName,
        Item: {
          PK: `NOTIF#${record.recipientKey}`,
          SK: `${record.createdAt}#${record.notificationId}`,
          entityType: "NOTIFICATION",
          ...record,
        },
      }),
    );
  }

  async listByRecipient(
    recipientKey: string,
    limit = 50,
  ): Promise<NotificationRecord[]> {
    const res = await this.client.send(
      new QueryCommand({
        TableName: this.tableName,
        KeyConditionExpression: "PK = :pk",
        ExpressionAttributeValues: { ":pk": `NOTIF#${recipientKey}` },
        ScanIndexForward: false,
        Limit: limit,
      }),
    );
    return (res.Items as NotificationRecord[] | undefined) ?? [];
  }

  async markRead(recipientKey: string, sk: string): Promise<void> {
    await this.client.send(
      new UpdateCommand({
        TableName: this.tableName,
        Key: { PK: `NOTIF#${recipientKey}`, SK: sk },
        UpdateExpression: "SET #r = :t",
        ExpressionAttributeNames: { "#r": "read" },
        ExpressionAttributeValues: { ":t": true },
      }),
    );
  }
}
