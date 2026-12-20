import {
  GetCommand,
  PutCommand,
  QueryCommand,
  UpdateCommand,
} from "@aws-sdk/lib-dynamodb";
import type { DynamoDBDocumentClient } from "@aws-sdk/lib-dynamodb";

export type MembershipStatus = "ACTIVE" | "INVITED" | "SUSPENDED" | "REVOKED";

export interface Membership {
  userId: string;
  orgId: string;
  role: "PLATFORM_ADMIN" | "NGO_ADMIN" | "CENTRE_STAFF" | "SHELTER_STAFF";
  status: MembershipStatus;
  centreId?: string;
  shelterId?: string;
  reason?: string;
  createdAt: string;
  updatedAt: string;
  version: number;
}

export class MembershipRepository {
  constructor(
    private client: DynamoDBDocumentClient,
    private tableName: string,
  ) {}

  async get(userId: string, orgId: string): Promise<Membership | null> {
    const res = await this.client.send(
      new GetCommand({
        TableName: this.tableName,
        Key: { PK: `USER#${userId}`, SK: `ORG#${orgId}` },
      }),
    );
    return (res.Item as Membership | undefined) ?? null;
  }

  async listByUser(userId: string): Promise<Membership[]> {
    const res = await this.client.send(
      new QueryCommand({
        TableName: this.tableName,
        KeyConditionExpression: "PK = :pk AND begins_with(SK, :sk)",
        ExpressionAttributeValues: {
          ":pk": `USER#${userId}`,
          ":sk": "ORG#",
        },
      }),
    );
    return (res.Items as Membership[] | undefined) ?? [];
  }

  async listByOrg(orgId: string): Promise<Membership[]> {
    const res = await this.client.send(
      new QueryCommand({
        TableName: this.tableName,
        IndexName: "GSI2",
        KeyConditionExpression: "GSI2PK = :pk AND begins_with(GSI2SK, :sk)",
        ExpressionAttributeValues: {
          ":pk": `ORG#${orgId}`,
          ":sk": "MEMBERSHIP#",
        },
      }),
    );
    return (res.Items as Membership[] | undefined) ?? [];
  }

  async put(m: Membership): Promise<void> {
    await this.client.send(
      new PutCommand({
        TableName: this.tableName,
        Item: {
          PK: `USER#${m.userId}`,
          SK: `ORG#${m.orgId}`,
          entityType: "MEMBERSHIP",
          GSI2PK: `ORG#${m.orgId}`,
          GSI2SK: `MEMBERSHIP#${m.createdAt}#${m.userId}`,
          ...m,
        },
        ConditionExpression: "attribute_not_exists(PK) OR version = :v",
        ExpressionAttributeValues: { ":v": m.version - 1 },
      }),
    );
  }

  async updateStatus(
    userId: string,
    orgId: string,
    status: MembershipStatus,
    version: number,
    reason: string,
  ): Promise<void> {
    const now = new Date().toISOString();
    await this.client.send(
      new UpdateCommand({
        TableName: this.tableName,
        Key: { PK: `USER#${userId}`, SK: `ORG#${orgId}` },
        UpdateExpression:
          "SET #s = :s, updatedAt = :u, version = :nv, reason = :r",
        ConditionExpression: "version = :v",
        ExpressionAttributeNames: { "#s": "status" },
        ExpressionAttributeValues: {
          ":s": status,
          ":u": now,
          ":v": version,
          ":nv": version + 1,
          ":r": reason,
        },
      }),
    );
  }
}
