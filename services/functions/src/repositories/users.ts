import {
  GetCommand,
  PutCommand,
  QueryCommand,
  UpdateCommand,
} from "@aws-sdk/lib-dynamodb";
import type { DynamoDBDocumentClient } from "@aws-sdk/lib-dynamodb";

export interface UserProfile {
  userId: string;
  email: string;
  name: string;
  role: string;
  status: "ACTIVE" | "INACTIVE" | "SUSPENDED";
  createdAt: string;
  updatedAt: string;
  version: number;
}

export class UserRepository {
  constructor(
    private client: DynamoDBDocumentClient,
    private tableName: string,
  ) {}

  async get(userId: string): Promise<UserProfile | null> {
    const res = await this.client.send(
      new GetCommand({
        TableName: this.tableName,
        Key: { PK: `USER#${userId}`, SK: "PROFILE" },
      }),
    );
    return (res.Item as UserProfile | undefined) ?? null;
  }

  async listAll(): Promise<UserProfile[]> {
    const res = await this.client.send(
      new QueryCommand({
        TableName: this.tableName,
        IndexName: "GSI3",
        KeyConditionExpression: "GSI3PK = :pk",
        ExpressionAttributeValues: { ":pk": "ADMIN#USERS" },
      }),
    );
    return (res.Items as UserProfile[] | undefined) ?? [];
  }

  async upsert(profile: UserProfile): Promise<void> {
    await this.client.send(
      new PutCommand({
        TableName: this.tableName,
        Item: {
          PK: `USER#${profile.userId}`,
          SK: "PROFILE",
          entityType: "USER",
          GSI3PK: "ADMIN#USERS",
          GSI3SK: `${profile.createdAt}#${profile.userId}`,
          ...profile,
        },
        ConditionExpression: "attribute_not_exists(PK) OR version = :v",
        ExpressionAttributeValues: { ":v": profile.version - 1 },
      }),
    );
  }

  async setStatus(
    userId: string,
    status: UserProfile["status"],
    version: number,
  ): Promise<void> {
    await this.client.send(
      new UpdateCommand({
        TableName: this.tableName,
        Key: { PK: `USER#${userId}`, SK: "PROFILE" },
        UpdateExpression: "SET #s = :s, updatedAt = :u, version = :nv",
        ConditionExpression: "version = :v",
        ExpressionAttributeNames: { "#s": "status" },
        ExpressionAttributeValues: {
          ":s": status,
          ":u": new Date().toISOString(),
          ":v": version,
          ":nv": version + 1,
        },
      }),
    );
  }
}
