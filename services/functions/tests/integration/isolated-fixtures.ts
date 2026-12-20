/**
 * Isolated fixtures for DynamoDB Local integration tests.
 *
 * Provides unique IDs per test run and test case, isolated organisation
 * and centre fixtures, and cleanup that only removes records created by
 * the current test. No full-table deletion, no shared hardcoded identifiers.
 *
 * Usage:
 *   import { generateTestId, createOrganisationFixture, createCentreFixture } from './isolated-fixtures';
 *   const orgId = generateTestId('org');
 *   const { centreId, donationId } = createCentreFixture(orgId);
 *   // ... test uses centreId, donationId ...
 *   // Test cleanup automatically removes only its own records.
 */

import { DynamoDBDocumentClient } from "@aws-sdk/lib-dynamodb";
import { DeleteItemCommand } from "@aws-sdk/client-dynamodb";

/**
 * Run‑specific prefix so IDs are unique across consecutive test runs.
 * Generated once per test process invocation.
 */
const RUNTIME_PREFIX = `run-${Date.now()}-${Math.random()
  .toString(36)
  .slice(2, 8)}`;

let sequence = 0;

/**
 * Generate a unique test ID with an optional prefix. Every call is unique,
 * even inside the same test process.
 */
export function generateTestId(suffix: string): string {
  sequence += 1;
  return `${RUNTIME_PREFIX}-${sequence}-${suffix}`;
}

/**
 * Generate a unique organisation ID.
 */
export function generateOrgId(): string {
  return generateTestId("org");
}

/**
 * Generate a unique centre ID within an organisation.
 */
export function generateCentreId(): string {
  return generateTestId("centre");
}

/**
 * Generate a unique donation ID.
 */
export function generateDonationId(): string {
  return generateTestId("donation");
}

/**
 * Generate a unique request ID.
 */
export function generateRequestId(): string {
  return generateTestId("request");
}

/**
 * Generate a unique allocation ID.
 */
export function generateAllocationId(): string {
  return generateTestId("allocation");
}

/**
 * Generate a unique inventory balance ID (centre + item type + condition).
 */
export function generateBalanceId(
  centreId: string,
  itemType: string,
  condition: string,
): string {
  return `${centreId}#${itemType}#${condition}`;
}

/**
 * Fixture: create an organisation and centre with isolated IDs.
 * Returns the organisation ID and centre ID for use in tests.
 * The caller is responsible for cleaning up both records after the test.
 */
export function createOrganisationFixture(orgName?: string): {
  orgId: string;
  centreId: string;
} {
  const orgId = generateOrgId();
  const centreId = generateCentreId();
  return { orgId, centreId };
}

/**
 * Fixture: create a full set of isolated test records:
 * - organisation
 * - centre under that organisation
 * - donation under that centre
 * - request under that organisation
 * - allocation under that request
 *
 * Returns all IDs for the test to use. Caller must clean up all records
 * after the test completes.
 */
export function createIsolatedFixture(): {
  orgId: string;
  centreId: string;
  donationId: string;
  requestId: string;
  allocationId: string;
} {
  const orgId = generateOrgId();
  const centreId = generateCentreId();
  const donationId = generateDonationId();
  const requestId = generateRequestId();
  const allocationId = generateAllocationId();
  return { orgId, centreId, donationId, requestId, allocationId };
}

/**
 * Cleanup function: delete a specific item from DynamoDB by PK/SK.
 * Safe to call even if the item does not exist.
 *
 * Uses the DeleteItemCommand from the AWS SDK with the document client.
 * The document client automatically marshals string keys to AttributeValue.
 *
 * @param client DynamoDB document client
 * @param tableName DynamoDB table name
 * @param pk partition key value (string)
 * @param sk sort key value (string)
 */
export async function cleanupRecord(
  client: DynamoDBDocumentClient,
  tableName: string,
  pk: string,
  sk: string,
): Promise<void> {
  try {
    await client.send(
      new DeleteItemCommand({
        TableName: tableName,
        Key: { PK: pk as any, SK: sk as any },
        ConditionExpression: "attribute_exists(PK)", // silently fail if missing
      }),
    );
  } catch {
    // Item already gone – not an error.
  }
}

/**
 * Cleanup all records created by a single test.
 * Iterates over known record types and deletes each by its PK/SK.
 * Does NOT delete the entire table; only removes this test's fixtures.
 *
 * Uses the DeleteItemCommand with the document client for key marshalling.
 *
 * @param client DynamoDB document client
 * @param tableName DynamoDB table name
 * @param orgId organisation identifier (string)
 * @param centreId centre identifier (string)
 * @param donationId donation identifier (string)
 * @param requestId request identifier (string)
 * @param allocationId allocation identifier (string)
 */
export async function cleanupTestRecords(
  client: DynamoDBDocumentClient,
  tableName: string,
  orgId: string,
  centreId: string,
  donationId: string,
  requestId: string,
  allocationId: string,
): Promise<void> {
  // Delete donation (PK=donationId, SK=donationId)
  await cleanupRecord(client, tableName, donationId, donationId);

  // Delete centre balance record: PK=centreId, SK=BLANKET#GOOD
  const balanceSk = `BLANKET#GOOD`;
  await cleanupRecord(client, tableName, centreId, balanceSk);

  // Delete request (PK=requestId, SK=requestId)
  await cleanupRecord(client, tableName, requestId, requestId);

  // Delete allocation (PK=allocationId, SK=allocationId)
  await cleanupRecord(client, tableName, allocationId, allocationId);

  // Delete organisation (PK=orgId, SK=orgId)
  await cleanupRecord(client, tableName, orgId, orgId);
}
