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

async function cleanupAll() {
  const client = createClient();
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
    console.log(`[isolation-global-setup] Cleaned up ${count} records`);
  }
}

export default async function globalSetup() {
  await cleanupAll();
  console.log("[isolation-global-setup] Initial cleanup complete");
}

export async function teardown() {
  await cleanupAll();
  console.log("[isolation-global-setup] Teardown cleanup complete");
}
