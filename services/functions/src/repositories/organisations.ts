import {
  PutCommand,
  GetCommand,
  QueryCommand,
  UpdateCommand,
} from "@aws-sdk/lib-dynamodb";
import type { DynamoDBDocumentClient } from "@aws-sdk/lib-dynamodb";
import { createDocumentClient } from "./dynamodb-client.js";

export type OrgType = "COLLECTION_CENTRE" | "SHELTER" | "NGO";

export type OrgApprovalStatus = "PENDING" | "APPROVED" | "REJECTED";

export interface Organisation {
  orgId: string;
  name: string;
  type: OrgType;
  approvalStatus: OrgApprovalStatus;
  contactEmail: string;
  createdAt: string;
  updatedAt: string;
  version: number;
  description?: string;
  city?: string;
}

export class OrganisationRepository {
  constructor(
    private client: DynamoDBDocumentClient,
    private tableName: string,
  ) {}

  async get(orgId: string): Promise<Organisation | null> {
    const result = await this.client.send(
      new GetCommand({
        TableName: this.tableName,
        Key: {
          PK: `ORG#${orgId}`,
          SK: "PROFILE",
        },
      }),
    );
    if (!result.Item) return null;
    return {
      orgId: result.Item.orgId,
      name: result.Item.name,
      type: result.Item.type as OrgType,
      approvalStatus: result.Item.approvalStatus as OrgApprovalStatus,
      contactEmail: result.Item.contactEmail,
      createdAt: result.Item.createdAt,
      updatedAt: result.Item.updatedAt,
      version: result.Item.version,
    } as Organisation;
  }

  async listByStatus(status: OrgApprovalStatus): Promise<Organisation[]> {
    const result = await this.client.send(
      new QueryCommand({
        TableName: this.tableName,
        IndexName: "GSI1",
        KeyConditionExpression: "GSI1PK = :status",
        ExpressionAttributeValues: {
          ":status": `ORG#STATUS#${status}`,
        },
      }),
    );
    return (result.Items || []).map(
      (item: any) =>
        ({
          orgId: item.orgId,
          name: item.name,
          type: item.type as OrgType,
          approvalStatus: item.approvalStatus as OrgApprovalStatus,
          contactEmail: item.contactEmail,
          createdAt: item.createdAt,
          updatedAt: item.updatedAt,
          version: item.version,
        }) as Organisation,
    );
  }

  async create(org: Organisation): Promise<Organisation> {
    await this.client.send(
      new PutCommand({
        TableName: this.tableName,
        Item: {
          PK: `ORG#${org.orgId}`,
          SK: "PROFILE",
          entityType: "ORGANISATION",
          GSI1PK: `ORG#STATUS#${org.approvalStatus}`,
          GSI1SK: `${org.createdAt}#${org.orgId}`,
          GSI3PK: "ADMIN#ORGANISATIONS",
          GSI3SK: `${org.createdAt}#${org.orgId}`,
          ...org,
        },
        ConditionExpression:
          "attribute_not_exists(PK) AND attribute_not_exists(SK)",
      }),
    );
    const result = await this.get(org.orgId);
    if (!result) throw new Error("Failed to create organisation");
    return result;
  }

  async updateStatus(
    orgId: string,
    status: OrgApprovalStatus,
    version: number,
  ): Promise<void> {
    await this.client.send(
      new UpdateCommand({
        TableName: this.tableName,
        Key: {
          PK: `ORG#${orgId}`,
          SK: "PROFILE",
        },
        UpdateExpression:
          "SET approvalStatus = :status, version = version + :inc",
        ExpressionAttributeValues: {
          ":status": status,
          ":inc": 1,
        },
      }),
    );
  }

  async listAll(): Promise<Organisation[]> {
    const result = await this.client.send(
      new QueryCommand({
        TableName: this.tableName,
        IndexName: "GSI3",
        KeyConditionExpression: "GSI3PK = :pk",
        ExpressionAttributeValues: {
          ":pk": "ADMIN#ORGANISATIONS",
        },
      }),
    );
    return (result.Items || []).map(
      (item: any) =>
        ({
          orgId: item.orgId,
          name: item.name,
          type: item.type as OrgType,
          approvalStatus: item.approvalStatus as OrgApprovalStatus,
          contactEmail: item.contactEmail,
          createdAt: item.createdAt,
          updatedAt: item.updatedAt,
          version: item.version,
        }) as Organisation,
    );
  }
}
