import {
  GetCommand,
  PutCommand,
  QueryCommand,
  UpdateCommand,
} from "@aws-sdk/lib-dynamodb";
import type { DynamoDBDocumentClient } from "@aws-sdk/lib-dynamodb";

export type TaskStatus =
  | "OPEN"
  | "CLAIMED"
  | "PICKED_UP"
  | "IN_TRANSIT"
  | "AWAITING_RECEIPT_CONFIRMATION"
  | "COMPLETED"
  | "CANCELLED"
  | "FAILED"
  | "RETURNED";

export interface DeliveryTask {
  taskId: string;
  allocationId: string;
  requestId: string;
  centreId: string;
  shelterOrgId: string;
  itemType: string;
  expectedQuantity: number;
  status: TaskStatus;
  volunteerUserId?: string;
  volunteerName?: string;
  receivedQuantity?: number;
  missingQuantity?: number;
  damagedQuantity?: number;
  returnVerifiedAt?: string;
  returnUsableQuantity?: number;
  returnDamagedQuantity?: number;
  returnMissingQuantity?: number;
  createdAt: string;
  updatedAt: string;
  version: number;
}

export class TaskRepository {
  constructor(
    private client: DynamoDBDocumentClient,
    private tableName: string,
  ) {}

  async get(taskId: string): Promise<DeliveryTask | null> {
    const res = await this.client.send(
      new GetCommand({
        TableName: this.tableName,
        Key: { PK: `TASK#${taskId}`, SK: "META" },
      }),
    );
    return (res.Item as DeliveryTask | undefined) ?? null;
  }

  async create(task: DeliveryTask): Promise<void> {
    await this.client.send(
      new PutCommand({
        TableName: this.tableName,
        Item: {
          PK: `TASK#${task.taskId}`,
          SK: "META",
          entityType: "TASK",
          GSI1PK: `TASK#STATUS#${task.status}`,
          GSI1SK: `${task.createdAt}#${task.taskId}`,
          GSI2PK: task.volunteerUserId
            ? `VOLUNTEER#${task.volunteerUserId}`
            : `ORG#${task.shelterOrgId}`,
          GSI2SK: task.volunteerUserId
            ? `${task.createdAt}#${task.taskId}`
            : `TASK#${task.status}#${task.createdAt}#${task.taskId}`,
          ...task,
        },
        ConditionExpression:
          "attribute_not_exists(PK) AND attribute_not_exists(SK)",
      }),
    );
  }

  async updateStatus(
    taskId: string,
    status: TaskStatus,
    version: number,
    extra: Record<string, unknown> = {},
  ): Promise<void> {
    const now = new Date().toISOString();
    const sets = [
      "#s = :s",
      "updatedAt = :u",
      "version = :nv",
      "GSI1PK = :gpk",
    ];
    const values: Record<string, unknown> = {
      ":s": status,
      ":u": now,
      ":v": version,
      ":nv": version + 1,
      ":gpk": `TASK#STATUS#${status}`,
    };
    const names: Record<string, string> = { "#s": "status" };
    for (const [k, v] of Object.entries(extra)) {
      sets.push(`${k} = :${k}`);
      values[`:${k}`] = v;
    }
    await this.client.send(
      new UpdateCommand({
        TableName: this.tableName,
        Key: { PK: `TASK#${taskId}`, SK: "META" },
        UpdateExpression: `SET ${sets.join(", ")}`,
        ConditionExpression: "version = :v",
        ExpressionAttributeNames: names,
        ExpressionAttributeValues: values,
      }),
    );
  }

  async claim(
    taskId: string,
    volunteerUserId: string,
    volunteerName: string,
    version: number,
  ): Promise<void> {
    const now = new Date().toISOString();
    await this.client.send(
      new UpdateCommand({
        TableName: this.tableName,
        Key: { PK: `TASK#${taskId}`, SK: "META" },
        UpdateExpression:
          "SET #s = :s, volunteerUserId = :vu, volunteerName = :vn, updatedAt = :u, version = :nv, GSI1PK = :gpk, GSI2PK = :gpk2",
        ConditionExpression:
          "version = :v AND #s = :open AND attribute_not_exists(volunteerUserId)",
        ExpressionAttributeNames: { "#s": "status" },
        ExpressionAttributeValues: {
          ":s": "CLAIMED",
          ":vu": volunteerUserId,
          ":vn": volunteerName,
          ":u": now,
          ":v": version,
          ":nv": version + 1,
          ":open": "OPEN",
          ":gpk": "TASK#STATUS#CLAIMED",
          ":gpk2": `VOLUNTEER#${volunteerUserId}`,
        },
      }),
    );
  }

  async listOpen(): Promise<DeliveryTask[]> {
    const res = await this.client.send(
      new QueryCommand({
        TableName: this.tableName,
        IndexName: "GSI1",
        KeyConditionExpression: "GSI1PK = :pk",
        ExpressionAttributeValues: { ":pk": "TASK#STATUS#OPEN" },
      }),
    );
    return (res.Items as DeliveryTask[] | undefined) ?? [];
  }

  async listAssigned(volunteerUserId: string): Promise<DeliveryTask[]> {
    const res = await this.client.send(
      new QueryCommand({
        TableName: this.tableName,
        IndexName: "GSI2",
        KeyConditionExpression: "GSI2PK = :pk",
        ExpressionAttributeValues: { ":pk": `VOLUNTEER#${volunteerUserId}` },
      }),
    );
    return (res.Items as DeliveryTask[] | undefined) ?? [];
  }

  async listAwaitingReceipt(shelterOrgId: string): Promise<DeliveryTask[]> {
    const res = await this.client.send(
      new QueryCommand({
        TableName: this.tableName,
        IndexName: "GSI2",
        KeyConditionExpression: "GSI2PK = :pk AND begins_with(GSI2SK, :sk)",
        ExpressionAttributeValues: {
          ":pk": `ORG#${shelterOrgId}`,
          ":sk": "TASK#AWAITING_RECEIPT_CONFIRMATION#",
        },
      }),
    );
    return (res.Items as DeliveryTask[] | undefined) ?? [];
  }

  async listEvents(taskId: string): Promise<Array<Record<string, any>>> {
    const res = await this.client.send(
      new QueryCommand({
        TableName: this.tableName,
        KeyConditionExpression: "PK = :pk AND begins_with(SK, :sk)",
        ExpressionAttributeValues: {
          ":pk": `TASK#${taskId}`,
          ":sk": "EVENT#",
        },
      }),
    );
    return (res.Items as Array<Record<string, any>> | undefined) ?? [];
  }

  async appendEvent(
    taskId: string,
    type: string,
    actorUserId: string,
    createdAt: string,
    details?: Record<string, unknown>,
  ): Promise<void> {
    await this.client.send(
      new PutCommand({
        TableName: this.tableName,
        Item: {
          PK: `TASK#${taskId}`,
          SK: `EVENT#${createdAt}#${Math.random().toString(36).slice(2)}`,
          entityType: "TASK_EVENT",
          taskId,
          type,
          actorUserId,
          createdAt,
          details,
        },
      }),
    );
  }
}
