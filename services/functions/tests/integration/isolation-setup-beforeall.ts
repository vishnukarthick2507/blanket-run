import { beforeAll } from "vitest";
import {
  DynamoDBClient,
  ScanCommand,
  DeleteItemCommand,
} from "@aws-sdk/client-dynamodb";

const ENDPOINT = process.env.DYNAMODB_ENDPOINT ?? "http://localhost:8000";
const AWS_REGION = process.env.AWS_REGION ?? "ap-south-1";
const TABLE_NAME = process.env.TABLE_NAME ?? "BlanketRun";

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

/**
 * Scans and deletes all items from the DynamoDB table.
 * Gracefully handles the case where the table does not exist yet.
 */
async function cleanupAll() {
  const client = createClient();
  try {
    let lastKey: Record<string, any> | undefined = undefined;
    let count = 0;
    do {
      const result: any = await client.send(
        new ScanCommand({
          TableName: TABLE_NAME,
          ExclusiveStartKey: lastKey,
          ProjectionExpression: "PK, SK",
        }),
      );

      if (result.Items?.length === 0) break;

      for (const item of result.Items ?? []) {
        await client.send(
          new DeleteItemCommand({
            TableName: TABLE_NAME,
            Key: { PK: item.PK, SK: item.SK },
          }),
        );
        count++;
      }

      lastKey = result.LastEvaluatedKey;
    } while (lastKey);

    if (count > 0) {
      console.log(`[isolation-beforeall] Cleaned up ${count} records`);
    }
  } catch (err: any) {
    // Table may not exist yet (e.g. first run); ignore and continue.
    console.log(
      `[isolation-beforeall] Table ${TABLE_NAME} not found or scan skipped: ${err.message}`,
    );
  }
}

// Run before all tests in each test file
beforeAll(async () => {
  await cleanupAll();
});
