import {
  GetCommand,
  PutCommand,
  QueryCommand,
  UpdateCommand,
} from "@aws-sdk/lib-dynamodb";
import type { DynamoDBDocumentClient } from "@aws-sdk/lib-dynamodb";

export type AllocationStatus =
  "RESERVED" | "IN_TRANSIT" | "DELIVERED" | "RELEASED";

export interface Allocation {
  allocationId: string;
  requestId: string;
  centreId: string;
  itemType: string;
  condition: string;
  quantity: number;
  status: AllocationStatus;
  taskId?: string;
  createdAt: string;
  updatedAt: string;
  version: number;
}

export class AllocationRepository {
  constructor(
    private client: DynamoDBDocumentClient,
    private tableName: string,
  ) {}

  async get(
    requestId: string,
    allocationId: string,
  ): Promise<Allocation | null> {
    const res = await this.client.send(
      new GetCommand({
        TableName: this.tableName,
        Key: { PK: `REQUEST#${requestId}`, SK: `ALLOCATION#${allocationId}` },
      }),
    );
    return (res.Item as Allocation | undefined) ?? null;
  }

  async create(alloc: Allocation): Promise<void> {
    await this.client.send(
      new PutCommand({
        TableName: this.tableName,
        Item: {
          PK: `REQUEST#${alloc.requestId}`,
          SK: `ALLOCATION#${alloc.allocationId}`,
          entityType: "ALLOCATION",
          ...alloc,
        },
        ConditionExpression:
          "attribute_not_exists(PK) OR attribute_not_exists(SK)",
      }),
    );
  }

  async updateStatus(
    requestId: string,
    allocationId: string,
    status: AllocationStatus,
    version: number,
  ): Promise<void> {
    const now = new Date().toISOString();
    await this.client.send(
      new UpdateCommand({
        TableName: this.tableName,
        Key: { PK: `REQUEST#${requestId}`, SK: `ALLOCATION#${allocationId}` },
        UpdateExpression: "SET #s = :s, updatedAt = :u, version = :nv",
        ConditionExpression: "version = :v",
        ExpressionAttributeNames: { "#s": "status" },
        ExpressionAttributeValues: {
          ":s": status,
          ":u": now,
          ":v": version,
          ":nv": version + 1,
        },
      }),
    );
  }

  async findByTask(taskId: string): Promise<Allocation | null> {
    // Not indexed; scan avoided by storing allocationId on task. Callers pass requestId.
    return null;
  }
}
