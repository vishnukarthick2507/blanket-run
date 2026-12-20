import { GetCommand, PutCommand, QueryCommand } from "@aws-sdk/lib-dynamodb";
import type { DynamoDBDocumentClient } from "@aws-sdk/lib-dynamodb";

export type EvidencePurpose =
  "DONATION_EVIDENCE" | "DELIVERY_EVIDENCE" | "RETURN_EVIDENCE";

export interface EvidenceRecord {
  evidenceId: string;
  purpose: EvidencePurpose;
  objectKey: string;
  resourceType: "DONATION" | "TASK";
  resourceId: string;
  uploadedBy: string;
  contentType: string;
  sizeBytes: number;
  status: "UPLOADED";
  createdAt: string;
}

export class EvidenceRepository {
  constructor(
    private client: DynamoDBDocumentClient,
    private tableName: string,
  ) {}

  private resourceKey(resourceType: "DONATION" | "TASK", resourceId: string) {
    return {
      PK:
        resourceType === "DONATION"
          ? `DONATION#${resourceId}`
          : `TASK#${resourceId}`,
      SK: "",
    };
  }

  async create(record: EvidenceRecord): Promise<void> {
    const { PK } = this.resourceKey(record.resourceType, record.resourceId);
    await this.client.send(
      new PutCommand({
        TableName: this.tableName,
        Item: {
          PK,
          SK: `EVIDENCE#${record.createdAt}#${record.evidenceId}`,
          entityType: "EVIDENCE",
          GSI1PK: `EVIDENCE#${record.evidenceId}`,
          GSI1SK: "META",
          ...record,
        },
        ConditionExpression:
          "attribute_not_exists(PK) AND attribute_not_exists(SK)",
      }),
    );
  }

  async get(evidenceId: string): Promise<EvidenceRecord | null> {
    const res = await this.client.send(
      new QueryCommand({
        TableName: this.tableName,
        IndexName: "GSI1",
        KeyConditionExpression: "GSI1PK = :pk",
        ExpressionAttributeValues: { ":pk": `EVIDENCE#${evidenceId}` },
      }),
    );
    return (res.Items?.[0] as EvidenceRecord | undefined) ?? null;
  }

  async listForResource(
    resourceType: "DONATION" | "TASK",
    resourceId: string,
  ): Promise<EvidenceRecord[]> {
    const { PK } = this.resourceKey(resourceType, resourceId);
    const res = await this.client.send(
      new QueryCommand({
        TableName: this.tableName,
        KeyConditionExpression: "PK = :pk AND begins_with(SK, :sk)",
        ExpressionAttributeValues: {
          ":pk": PK,
          ":sk": "EVIDENCE#",
        },
      }),
    );
    return (res.Items as EvidenceRecord[] | undefined) ?? [];
  }
}
