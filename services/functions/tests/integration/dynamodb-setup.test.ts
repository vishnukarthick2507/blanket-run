import { describe, expect, it, beforeAll } from "vitest";
import { DynamoDBClient, DescribeTableCommand } from "@aws-sdk/client-dynamodb";

const ENDPOINT = process.env.DYNAMODB_ENDPOINT ?? "http://localhost:8000";
const TABLE_NAME = process.env.TABLE_NAME ?? "BlanketRun";
const AWS_REGION = process.env.AWS_REGION ?? "ap-south-1";

function createClient() {
  return new DynamoDBClient({
    region: AWS_REGION,
    endpoint: ENDPOINT,
    credentials: {
      accessKeyId: process.env.AWS_ACCESS_KEY_ID ?? "test",
      secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY ?? "test",
    },
  });
}

describe("DynamoDB Local Setup", () => {
  it("connects to DynamoDB Local endpoint", async () => {
    const client = createClient();
    const response = await client.send(
      new DescribeTableCommand({ TableName: TABLE_NAME }),
    );
    expect(response.Table).toBeDefined();
    expect(response.Table?.TableName).toBe(TABLE_NAME);
    expect(response.Table?.TableStatus).toBe("ACTIVE");
  });

  it("has correct partition and sort key schema", async () => {
    const client = createClient();
    const response = await client.send(
      new DescribeTableCommand({ TableName: TABLE_NAME }),
    );
    const keys = response.Table?.KeySchema ?? [];
    const pk = keys.find((k) => k.KeyType === "HASH");
    const sk = keys.find((k) => k.KeyType === "RANGE");
    expect(pk?.AttributeName).toBe("PK");
    expect(sk?.AttributeName).toBe("SK");
  });

  it("has GSI1 index", async () => {
    const client = createClient();
    const response = await client.send(
      new DescribeTableCommand({ TableName: TABLE_NAME }),
    );
    const gsis = response.Table?.GlobalSecondaryIndexes ?? [];
    const gsi1 = gsis.find((g) => g.IndexName === "GSI1");
    expect(gsi1).toBeDefined();
    expect(gsi1?.KeySchema?.[0]?.AttributeName).toBe("GSI1PK");
    expect(gsi1?.KeySchema?.[1]?.AttributeName).toBe("GSI1SK");
  });

  it("has GSI2 index", async () => {
    const client = createClient();
    const response = await client.send(
      new DescribeTableCommand({ TableName: TABLE_NAME }),
    );
    const gsis = response.Table?.GlobalSecondaryIndexes ?? [];
    const gsi2 = gsis.find((g) => g.IndexName === "GSI2");
    expect(gsi2).toBeDefined();
    expect(gsi2?.KeySchema?.[0]?.AttributeName).toBe("GSI2PK");
    expect(gsi2?.KeySchema?.[1]?.AttributeName).toBe("GSI2SK");
  });

  it("has GSI3 index", async () => {
    const client = createClient();
    const response = await client.send(
      new DescribeTableCommand({ TableName: TABLE_NAME }),
    );
    const gsis = response.Table?.GlobalSecondaryIndexes ?? [];
    const gsi3 = gsis.find((g) => g.IndexName === "GSI3");
    expect(gsi3).toBeDefined();
    expect(gsi3?.KeySchema?.[0]?.AttributeName).toBe("GSI3PK");
    expect(gsi3?.KeySchema?.[1]?.AttributeName).toBe("GSI3SK");
  });

  it("verifies GSI projections are ALL", async () => {
    const client = createClient();
    const response = await client.send(
      new DescribeTableCommand({ TableName: TABLE_NAME }),
    );
    const gsis = response.Table?.GlobalSecondaryIndexes ?? [];
    for (const gsi of gsis) {
      expect(gsi.Projection?.ProjectionType).toBe("ALL");
    }
  });

  it("confirms table uses on-demand billing (PAY_PER_REQUEST)", async () => {
    const client = createClient();
    const response = await client.send(
      new DescribeTableCommand({ TableName: TABLE_NAME }),
    );
    expect(response.Table?.BillingModeSummary?.BillingMode).toBe(
      "PAY_PER_REQUEST",
    );
  });
});
