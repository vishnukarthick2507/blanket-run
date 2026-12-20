import {
  GetCommand,
  PutCommand,
  QueryCommand,
  UpdateCommand,
} from "@aws-sdk/lib-dynamodb";
import type { DynamoDBDocumentClient } from "@aws-sdk/lib-dynamodb";
import type { TransactItem } from "./workflows.js";

export type RequestStatus =
  | "SUBMITTED"
  | "UNDER_REVIEW"
  | "APPROVED"
  | "REJECTED"
  | "PARTIALLY_ALLOCATED"
  | "FULLY_ALLOCATED"
  | "FULFILLED"
  | "CANCELLED";

export interface PendingAmendment {
  requestedQuantity: number;
  reason: string;
  requestedBy: string;
  requestedAt: string;
  status:
    | "PENDING_APPROVAL"
    | "APPROVED_RETURN"
    | "APPROVED_REASSIGN"
    | "APPROVED_PLAN"
    | "REJECTED_CONTINUE";
  resolvedBy?: string;
  resolvedAt?: string;
  decision?: string;
  resolutionNotes?: string;
}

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
  pendingAmendment?: PendingAmendment | null;
  createdAt: string;
  updatedAt: string;
  version: number;
}

export type RequestUpdate = Partial<
  Pick<
    ShelterRequest,
    | "quantity"
    | "urgency"
    | "neededBy"
    | "deliveryArea"
    | "notes"
    | "status"
    | "allocatedQuantity"
    | "fulfilledQuantity"
    | "pendingAmendment"
  >
>;

/** Builds the conditional Update item used both standalone and inside a
 * DynamoDB transaction so request version checks are always enforced. */
export function buildRequestUpdateItem(
  tableName: string,
  requestId: string,
  updates: RequestUpdate,
  version: number,
): TransactItem {
  const now = new Date().toISOString();
  const sets: string[] = ["updatedAt = :u", "version = :nv"];
  const values: Record<string, unknown> = {
    ":u": now,
    ":v": version,
    ":nv": version + 1,
  };
  const names: Record<string, string> = {};
  if (updates.quantity !== undefined) {
    sets.push("quantity = :q");
    values[":q"] = updates.quantity;
  }
  if (updates.urgency !== undefined) {
    sets.push("urgency = :urg");
    values[":urg"] = updates.urgency;
  }
  if (updates.neededBy !== undefined) {
    sets.push("neededBy = :nb");
    values[":nb"] = updates.neededBy;
  }
  if (updates.deliveryArea !== undefined) {
    sets.push("deliveryArea = :da");
    values[":da"] = updates.deliveryArea;
  }
  if (updates.notes !== undefined) {
    sets.push("notes = :n");
    values[":n"] = updates.notes;
  }
  if (updates.status !== undefined) {
    sets.push("#s = :s", "GSI1PK = :gpk");
    names["#s"] = "status";
    values[":s"] = updates.status;
    values[":gpk"] = `REQUEST#STATUS#${updates.status}`;
  }
  if (updates.allocatedQuantity !== undefined) {
    sets.push("allocatedQuantity = :aq");
    values[":aq"] = updates.allocatedQuantity;
  }
  if (updates.fulfilledQuantity !== undefined) {
    sets.push("fulfilledQuantity = :fq");
    values[":fq"] = updates.fulfilledQuantity;
  }
  if (updates.pendingAmendment !== undefined) {
    sets.push("pendingAmendment = :pa");
    values[":pa"] = updates.pendingAmendment;
  }
  return {
    Update: {
      TableName: tableName,
      Key: { PK: `REQUEST#${requestId}`, SK: "META" },
      UpdateExpression: `SET ${sets.join(", ")}`,
      ConditionExpression: "version = :v",
      ...(Object.keys(names).length > 0
        ? { ExpressionAttributeNames: names }
        : {}),
      ExpressionAttributeValues: values,
    },
  };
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

  async updateDetails(
    requestId: string,
    updates: RequestUpdate,
    version: number,
  ): Promise<void> {
    const item = buildRequestUpdateItem(
      this.tableName,
      requestId,
      updates,
      version,
    );
    await this.client.send(new UpdateCommand(item.Update as any));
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
