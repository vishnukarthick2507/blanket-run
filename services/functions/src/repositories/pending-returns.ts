import { GetCommand, QueryCommand } from "@aws-sdk/lib-dynamodb";
import type { DynamoDBDocumentClient } from "@aws-sdk/lib-dynamodb";

export type PendingReturnStatus = "PENDING_RETURN" | "VERIFIED";

export interface PendingReturn {
  returnId: string;
  requestId: string;
  taskId: string;
  allocationId: string;
  centreId: string;
  itemType: string;
  condition: string;
  quantity: number;
  status: PendingReturnStatus;
  reason: string;
  decision?: string;
  createdAt: string;
  updatedAt: string;
  version: number;
  verifiedAt?: string;
  verifiedBy?: string;
  usableQuantity?: number;
  damagedQuantity?: number;
  missingQuantity?: number;
  notes?: string;
}

export function pendingReturnItem(
  table: string,
  pendingReturn: PendingReturn,
): Record<string, any> {
  return {
    PK: `REQUEST#${pendingReturn.requestId}`,
    SK: `RETURN#${pendingReturn.returnId}`,
    entityType: "PENDING_RETURN",
    ...pendingReturn,
  };
}

export class PendingReturnRepository {
  constructor(
    private client: DynamoDBDocumentClient,
    private tableName: string,
  ) {}

  async get(
    requestId: string,
    returnId: string,
  ): Promise<PendingReturn | null> {
    const res = await this.client.send(
      new GetCommand({
        TableName: this.tableName,
        Key: { PK: `REQUEST#${requestId}`, SK: `RETURN#${returnId}` },
      }),
    );
    return (res.Item as PendingReturn | undefined) ?? null;
  }

  async listByRequest(requestId: string): Promise<PendingReturn[]> {
    const res = await this.client.send(
      new QueryCommand({
        TableName: this.tableName,
        KeyConditionExpression: "PK = :pk AND begins_with(SK, :sk)",
        ExpressionAttributeValues: {
          ":pk": `REQUEST#${requestId}`,
          ":sk": "RETURN#",
        },
      }),
    );
    return (res.Items as PendingReturn[] | undefined) ?? [];
  }
}
