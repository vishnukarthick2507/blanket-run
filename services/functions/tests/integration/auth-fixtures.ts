import type { DynamoDBDocumentClient } from "@aws-sdk/lib-dynamodb";
import { MembershipRepository } from "../../src/repositories/memberships.js";
import { ResourceAuthorizer } from "../../src/lib/authorization.js";

/**
 * Create an ACTIVE CENTRE_STAFF membership in DynamoDB Local and return a
 * real ResourceAuthorizer bound to it. Uses unique test IDs only.
 */
export async function createCentreStaffAuthorizer(
  client: DynamoDBDocumentClient,
  tableName: string,
  userId: string,
  centreId: string,
): Promise<ResourceAuthorizer> {
  const memberships = new MembershipRepository(client, tableName);
  const now = new Date().toISOString();
  await memberships.put({
    userId,
    orgId: `org-${centreId}`,
    role: "CENTRE_STAFF",
    status: "ACTIVE",
    centreId,
    createdAt: now,
    updatedAt: now,
    version: 1,
  });
  return new ResourceAuthorizer(memberships);
}
