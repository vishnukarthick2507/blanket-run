#!/usr/bin/env node
/**
 * Secure, auditable first-platform-admin bootstrap script for STAGING ONLY.
 * Never touches production resources.
 *
 * Usage:
 *   node infra/scripts/bootstrap-platform-admin.mjs --email admin@example.com --name "Platform Admin" --password "<strong-password>"
 */
import { randomUUID } from "node:crypto";
import {
  AdminCreateUserCommand,
  AdminSetUserPasswordCommand,
  AdminUpdateUserAttributesCommand,
  CognitoIdentityProviderClient,
  ListUsersCommand,
} from "@aws-sdk/client-cognito-identity-provider";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, PutCommand } from "@aws-sdk/lib-dynamodb";
import { fromSSO } from "@aws-sdk/credential-provider-sso";

const REGION = "ap-south-1";
const STAGING_USER_POOL_ID = "ap-south-1_r2sxZ4hIg";
const STAGING_TABLE_NAME = "BlanketRun-staging";

function parseArgs(argv) {
  const args = {};
  for (let i = 2; i < argv.length; i += 2) {
    const key = argv[i]?.replace(/^--/, "");
    const val = argv[i + 1];
    if (key && val) args[key] = val;
  }
  return args;
}

async function main() {
  const args = parseArgs(process.argv);
  const email = args.email || process.env.BOOTSTRAP_ADMIN_EMAIL;
  const name =
    args.name || process.env.BOOTSTRAP_ADMIN_NAME || "Staging Platform Admin";
  const password = args.password || process.env.BOOTSTRAP_ADMIN_PASSWORD;
  const profile = args.profile || process.env.AWS_PROFILE || "blanket-run";

  if (!email || !password) {
    console.error(
      "Usage: --email <email> --password <password> [--name <name>] [--profile <profile>]",
    );
    process.exit(1);
  }

  const credentials = profile ? fromSSO({ profile }) : undefined;
  const cognito = new CognitoIdentityProviderClient({
    region: REGION,
    credentials,
  });
  const ddb = DynamoDBDocumentClient.from(
    new DynamoDBClient({ region: REGION, credentials }),
  );

  let sub;
  let cognitoUsername;
  const listed = await cognito.send(
    new ListUsersCommand({
      UserPoolId: STAGING_USER_POOL_ID,
      Filter: `email = "${email}"`,
      Limit: 1,
    }),
  );
  const existingUser = listed.Users?.[0];
  if (existingUser) {
    cognitoUsername = existingUser.Username;
    sub = existingUser.Attributes?.find((a) => a.Name === "sub")?.Value;
  } else {
    cognitoUsername = `platform_admin_${randomUUID().slice(0, 8)}`;
    const created = await cognito.send(
      new AdminCreateUserCommand({
        UserPoolId: STAGING_USER_POOL_ID,
        Username: cognitoUsername,
        MessageAction: "SUPPRESS",
        UserAttributes: [
          { Name: "email", Value: email },
          { Name: "email_verified", Value: "true" },
          { Name: "name", Value: name },
          { Name: "custom:role", Value: "PLATFORM_ADMIN" },
        ],
      }),
    );
    sub = created.User?.Attributes?.find((a) => a.Name === "sub")?.Value;
  }

  await cognito.send(
    new AdminSetUserPasswordCommand({
      UserPoolId: STAGING_USER_POOL_ID,
      Username: cognitoUsername,
      Password: password,
      Permanent: true,
    }),
  );

  await cognito.send(
    new AdminUpdateUserAttributesCommand({
      UserPoolId: STAGING_USER_POOL_ID,
      Username: cognitoUsername,
      UserAttributes: [
        { Name: "email_verified", Value: "true" },
        { Name: "name", Value: name },
        { Name: "custom:role", Value: "PLATFORM_ADMIN" },
      ],
    }),
  );

  const userId = sub || email;
  const now = new Date().toISOString();

  await ddb.send(
    new PutCommand({
      TableName: STAGING_TABLE_NAME,
      Item: {
        PK: `USER#${userId}`,
        SK: "PROFILE",
        entityType: "USER",
        GSI3PK: "ADMIN#USERS",
        GSI3SK: `${now}#${userId}`,
        userId,
        email,
        name,
        role: "PLATFORM_ADMIN",
        status: "ACTIVE",
        createdAt: now,
        updatedAt: now,
        version: 1,
      },
    }),
  );

  await ddb.send(
    new PutCommand({
      TableName: STAGING_TABLE_NAME,
      Item: {
        PK: `USER#${userId}`,
        SK: "ORG#PLATFORM",
        entityType: "MEMBERSHIP",
        GSI2PK: "ORG#PLATFORM",
        GSI2SK: `MEMBERSHIP#${now}#${userId}`,
        userId,
        orgId: "PLATFORM",
        role: "PLATFORM_ADMIN",
        status: "ACTIVE",
        reason: "Initial staging platform-admin bootstrap",
        createdAt: now,
        updatedAt: now,
        version: 1,
      },
    }),
  );

  await ddb.send(
    new PutCommand({
      TableName: STAGING_TABLE_NAME,
      Item: {
        PK: `AUDIT#MEMBERSHIP#PLATFORM:${userId}`,
        SK: `EVENT#${now}#${randomUUID()}`,
        GSI3PK: "AUDIT#ALL",
        GSI3SK: `${now}#${randomUUID()}`,
        eventId: randomUUID(),
        entityType: "MEMBERSHIP",
        entityId: `PLATFORM:${userId}`,
        actorUserId: "BOOTSTRAP_CLI",
        action: "PLATFORM_ADMIN_BOOTSTRAPPED",
        outcome: "SUCCESS",
        createdAt: now,
        details: { email, stage: "staging" },
      },
    }),
  );

  console.log(
    JSON.stringify({
      ok: true,
      stage: "staging",
      userId,
      email,
      role: "PLATFORM_ADMIN",
    }),
  );
}

main().catch((err) => {
  console.error("Bootstrap failed:", err);
  process.exit(1);
});
