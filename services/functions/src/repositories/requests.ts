import {
  GetCommand,
  PutCommand,
  QueryCommand,
  UpdateCommand,
} from "@aws-sdk/lib-dynamodb";
import type { DynamoDBDocumentClient } from "@aws-sdk/lib-dynamodb";

export type RequestStatus =
  | "SUBMITTED"
  | "UNDER_REVIEW"
  | "APPROVED"
  | "REJECTED"
  | "PARTIALLY_ALLOCATED"
  | "FULLY_ALLOCATED"
  | "FULFILLED"
  | "CANCELLED";

export interface ShelterRequest {
  requestId: string;
  shelterOrgId: string;
  itemType: string;
  quantity: number;
  urgency: string;
  neededBy?: string;
  deliveryArea?: string;
  notes?: string;
  status: RequestStatus;
  allocatedQuantity: number;
  fulfilledQuantity: number;
  createdAt: string;
  updatedAt: string;
  version: number;
}

export class RequestRepository {
  constructor(
    private client: DynamoDBDocumentClient,
    private tableName: string,
  ) {}

  async get(requestId: string): Promise<ShelterRequest | null> {
    const res = await this.client.send(
      new GetCommand({
        TableName: this.tableName,
        Key: { PK: `REQUEST#${requestId}`, SK: "META" },
      }),
    );
    return (res.Item as ShelterRequest | undefined) ?? null;
  }

  async create(req: ShelterRequest): Promise<void> {
    await this.client.send(
      new PutCommand({
        TableName: this.tableName,
        Item: {
          PK: `REQUEST#${req.requestId}`,
          SK: "META",
          entityType: "REQUEST",
          GSI1PK: `REQUEST#STATUS#${req.status}`,
          GSI1SK: `${req.urgency}#${req.createdAt}#${req.requestId}`,
          GSI2PK: `ORG#${req.shelterOrgId}`,
          GSI2SK: `REQUEST#${req.createdAt}#${req.requestId}`,
          ...req,
        },
        ConditionExpression:
          "attribute_not_exists(PK) AND attribute_not_exists(SK)",
      }),
    );
  }

  async updateStatus(
    requestId: string,
    status: RequestStatus,
    allocatedQuantity: number,
    fulfilledQuantity: number,
    version: number,
  ): Promise<void> {
    const now = new Date().toISOString();
    await this.client.send(
      new UpdateCommand({
        TableName: this.tableName,
        Key: { PK: `REQUEST#${requestId}`, SK: "META" },
        UpdateExpression:
          "SET #s = :s, allocatedQuantity = :aq, fulfilledQuantity = :fq, updatedAt = :u, version = :nv, GSI1PK = :gpk",
        ConditionExpression: "version = :v",
        ExpressionAttributeNames: { "#s": "status" },
        ExpressionAttributeValues: {
          ":s": status,
          ":aq": allocatedQuantity,
          ":fq": fulfilledQuantity,
          ":u": now,
          ":v": version,
          ":nv": version + 1,
          ":gpk": `REQUEST#STATUS#${status}`,
        },
      }),
    );
  }

  async listByShelter(shelterOrgId: string): Promise<ShelterRequest[]> {
    const res = await this.client.send(
      new QueryCommand({
        TableName: this.tableName,
        IndexName: "GSI2",
        KeyConditionExpression: "GSI2PK = :pk AND begins_with(GSI2SK, :sk)",
        ExpressionAttributeValues: {
          ":pk": `ORG#${shelterOrgId}`,
          ":sk": "REQUEST#",
        },
      }),
    );
    return (res.Items as ShelterRequest[] | undefined) ?? [];
  }

  async listByStatus(status: RequestStatus): Promise<ShelterRequest[]> {
    const res = await this.client.send(
      new QueryCommand({
        TableName: this.tableName,
        IndexName: "GSI1",
        KeyConditionExpression: "GSI1PK = :pk",
        ExpressionAttributeValues: { ":pk": `REQUEST#STATUS#${status}` },
      }),
    );
    return (res.Items as ShelterRequest[] | undefined) ?? [];
  }

  async listAllocations(requestId: string): Promise<any[]> {
    const res = await this.client.send(
      new QueryCommand({
        TableName: this.tableName,
        KeyConditionExpression: "PK = :pk AND begins_with(SK, :sk)",
        ExpressionAttributeValues: {
          ":pk": `REQUEST#${requestId}`,
          ":sk": "ALLOCATION#",
        },
      }),
    );
    return res.Items ?? [];
  }
}
