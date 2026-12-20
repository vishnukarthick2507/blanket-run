import { after, describe, it } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";

import { App } from "aws-cdk-lib";
import { BlanketRunStagingStack } from "../lib/blanket-run-staging-stack.js";

const STAGING_ORIGIN = "https://staging-frontend.example.test";
const outdir = fs.mkdtempSync(
  path.join(os.tmpdir(), "blanket-run-cdk-staging-"),
);
const app = new App({ outdir });
new BlanketRunStagingStack(app, "BlanketRunStagingStack", {
  allowedOrigins: [STAGING_ORIGIN],
});
const assembly = app.synth();
const stackArtifact = assembly.stacks.find(
  (artifact) => artifact.id === "BlanketRunStagingStack",
);
if (!stackArtifact)
  throw new Error("BlanketRunStagingStack artifact not found.");
const templateText = fs.readFileSync(
  path.join(outdir, "BlanketRunStagingStack.template.json"),
  "utf8",
);
const template = JSON.parse(templateText) as {
  Resources: Record<string, any>;
};
const resources = template.Resources;

after(() => {
  fs.rmSync(outdir, { recursive: true, force: true });
});

function resourcesOfType(type: string): Array<[string, any]> {
  return Object.entries(resources).filter(
    ([, resource]) => resource.Type === type,
  );
}

function singleOfType(type: string): [string, any] {
  const matches = resourcesOfType(type);
  assert.equal(matches.length, 1, `Expected one resource of type ${type}`);
  return matches[0]!;
}

function findResourceBy(
  type: string,
  predicate: (resource: any) => boolean,
): [string, any] {
  const match = resourcesOfType(type).find(([, resource]) =>
    predicate(resource),
  );
  assert.ok(match, `Expected a ${type} resource matching the predicate`);
  return match;
}

const [apiFnId, apiFn] = findResourceBy(
  "AWS::Lambda::Function",
  (resource) => resource.Properties.FunctionName === "blanket-run-api-staging",
);
const [apiId, api] = singleOfType("AWS::ApiGatewayV2::Api");
const [tableId, table] = singleOfType("AWS::DynamoDB::Table");
const [poolId, pool] = singleOfType("AWS::Cognito::UserPool");
const [clientId, client] = singleOfType("AWS::Cognito::UserPoolClient");
const [bucketId, bucket] = singleOfType("AWS::S3::Bucket");
const [keyId] = singleOfType("AWS::KMS::Key");

describe("Staging API Gateway", () => {
  it("uses AWS_PROXY integration to the application API Lambda", () => {
    const [integrationId, integration] = singleOfType(
      "AWS::ApiGatewayV2::Integration",
    );
    assert.equal(integration.Properties.IntegrationType, "AWS_PROXY");
    assert.equal(integration.Properties.PayloadFormatVersion, "2.0");
    assert.deepEqual(integration.Properties.IntegrationUri, {
      "Fn::GetAtt": [apiFnId, "Arn"],
    });

    const routes = resourcesOfType("AWS::ApiGatewayV2::Route");
    const routeKeys = routes
      .map(([, route]) => route.Properties.RouteKey)
      .sort();
    assert.deepEqual(routeKeys, [
      "DELETE /{proxy+}",
      "GET /v1/health",
      "GET /{proxy+}",
      "OPTIONS /{proxy+}",
      "PATCH /{proxy+}",
      "POST /{proxy+}",
      "PUT /{proxy+}",
    ]);
    for (const [, route] of routes) {
      assert.deepEqual(route.Properties.Target, {
        "Fn::Join": ["", ["integrations/", { Ref: integrationId }]],
      });
    }
  });

  it("keeps GET /v1/health public", () => {
    const [, healthRoute] = findResourceBy(
      "AWS::ApiGatewayV2::Route",
      (resource) => resource.Properties.RouteKey === "GET /v1/health",
    );
    assert.equal(healthRoute.Properties.AuthorizationType, "NONE");
    assert.equal(healthRoute.Properties.AuthorizerId, undefined);
  });

  it("requires the Cognito JWT authorizer on all other API routes", () => {
    const proxyRoutes = resourcesOfType("AWS::ApiGatewayV2::Route").filter(
      ([, resource]) => resource.Properties.RouteKey.endsWith(" /{proxy+}"),
    );
    const protectedRoutes = proxyRoutes.filter(
      ([, resource]) => resource.Properties.RouteKey !== "OPTIONS /{proxy+}",
    );
    assert.equal(protectedRoutes.length, 5);
    assert.deepEqual(
      protectedRoutes.map(([, r]) => r.Properties.RouteKey).sort(),
      [
        "DELETE /{proxy+}",
        "GET /{proxy+}",
        "PATCH /{proxy+}",
        "POST /{proxy+}",
        "PUT /{proxy+}",
      ],
    );

    const [authorizerId, authorizer] = singleOfType(
      "AWS::ApiGatewayV2::Authorizer",
    );
    for (const [, proxyRoute] of protectedRoutes) {
      assert.equal(proxyRoute.Properties.AuthorizationType, "JWT");
      assert.ok(proxyRoute.Properties.AuthorizerId?.Ref);
      assert.equal(proxyRoute.Properties.AuthorizerId.Ref, authorizerId);
    }
    assert.equal(authorizer.Properties.AuthorizerType, "JWT");
    assert.deepEqual(authorizer.Properties.IdentitySource, [
      "$request.header.Authorization",
    ]);
    const issuer = JSON.stringify(
      authorizer.Properties.JwtConfiguration.Issuer,
    );
    assert.ok(
      issuer.includes(poolId),
      "Issuer must reference the staging pool",
    );
    assert.deepEqual(authorizer.Properties.JwtConfiguration.Audience, [
      { Ref: clientId },
    ]);
  });

  it("keeps OPTIONS preflight routes public for the Lambda CORS handler", () => {
    const [, optionsRoute] = findResourceBy(
      "AWS::ApiGatewayV2::Route",
      (resource) => resource.Properties.RouteKey === "OPTIONS /{proxy+}",
    );
    assert.equal(optionsRoute.Properties.AuthorizationType, "NONE");
    assert.equal(optionsRoute.Properties.AuthorizerId, undefined);
  });

  it("configures staging CORS from allowedOrigins", () => {
    assert.deepEqual(api.Properties.CorsConfiguration.AllowOrigins, [
      STAGING_ORIGIN,
    ]);
    assert.equal(api.Properties.CorsConfiguration.AllowCredentials, true);
    const headers = api.Properties.CorsConfiguration.AllowHeaders;
    assert.ok(headers.includes("Authorization"));
    assert.ok(headers.includes("X-Idempotency-Key"));
  });

  it("requires an explicit allowed origin", () => {
    const emptyApp = new App();
    assert.throws(
      () =>
        new BlanketRunStagingStack(emptyApp, "BlanketRunStagingStack", {
          allowedOrigins: [],
        }),
      /requires allowedOrigins/i,
    );
  });
});

describe("Staging application Lambda", () => {
  it("uses Node.js 22 and the backend handler entry point", () => {
    assert.equal(apiFn.Properties.Runtime, "nodejs22.x");
    assert.equal(apiFn.Properties.Handler, "index.handler");
    const asset = JSON.stringify(apiFn.Properties.Code);
    assert.ok(asset.includes("S3Key"));
  });

  it("points environment variables at staging resources only", () => {
    const vars = apiFn.Properties.Environment.Variables;
    assert.equal(vars.STAGE, "staging");
    assert.equal(vars.ALLOWED_ORIGINS, STAGING_ORIGIN);
    assert.deepEqual(vars.TABLE_NAME, { Ref: tableId });
    assert.deepEqual(vars.COGNITO_USER_POOL_ID, { Ref: poolId });
    assert.deepEqual(vars.COGNITO_CLIENT_ID, { Ref: clientId });
    assert.deepEqual(vars.EVIDENCE_BUCKET_NAME, { Ref: bucketId });
  });

  it("has least-privilege DynamoDB, S3 and KMS permissions", () => {
    const policies = resourcesOfType("AWS::IAM::Policy");
    const apiPolicy = policies.find(([, resource]) =>
      resource.Properties.PolicyDocument.Statement.some(
        (statement: any) => statement.Sid === "StagingTableItems",
      ),
    );
    assert.ok(apiPolicy, "Expected API IAM policy");
    const statements = apiPolicy[1].Properties.PolicyDocument.Statement;
    const bySid = new Map(statements.map((s: any) => [s.Sid, s]));

    const tableItems: any = bySid.get("StagingTableItems");
    assert.deepEqual([...tableItems.Action].sort(), [
      "dynamodb:GetItem",
      "dynamodb:PutItem",
      "dynamodb:TransactWriteItems",
      "dynamodb:UpdateItem",
    ]);
    const itemResources = JSON.stringify(tableItems.Resource);
    assert.ok(itemResources.includes(tableId));
    assert.equal(itemResources.includes("/index/*"), false);

    const tableQueries: any = bySid.get("StagingTableQueries");
    assert.deepEqual([].concat(tableQueries.Action), ["dynamodb:Query"]);
    const queryResources = JSON.stringify(tableQueries.Resource);
    assert.ok(queryResources.includes(tableId));
    assert.ok(queryResources.includes("/index/*"));

    const s3Statement: any = bySid.get("StagingEvidenceObjects");
    assert.deepEqual([...s3Statement.Action].sort(), [
      "s3:GetObject",
      "s3:PutObject",
    ]);
    const s3Resources = JSON.stringify(s3Statement.Resource);
    assert.ok(s3Resources.includes(bucketId));
    assert.ok(s3Resources.includes("/evidence/*"));

    const kmsStatement: any = bySid.get("StagingEvidenceEncryption");
    assert.deepEqual([...kmsStatement.Action].sort(), [
      "kms:Decrypt",
      "kms:DescribeKey",
      "kms:GenerateDataKey",
    ]);
    assert.ok(JSON.stringify(kmsStatement.Resource).includes(keyId));

    for (const [, policy] of policies) {
      for (const statement of policy.Properties.PolicyDocument.Statement) {
        assert.notEqual(
          statement.Resource,
          "*",
          "Staging IAM policies must not grant wildcard resources",
        );
      }
    }
  });
});

describe("Staging health endpoint", () => {
  it("allows API Gateway to invoke the application Lambda for health", () => {
    const healthPermissions = resourcesOfType("AWS::Lambda::Permission").filter(
      (entry) =>
        JSON.stringify(entry[1].Properties.SourceArn).includes("v1/health"),
    );
    assert.equal(healthPermissions.length, 1);
    assert.deepEqual(healthPermissions[0]![1].Properties.FunctionName, {
      "Fn::GetAtt": [apiFnId, "Arn"],
    });
  });
});

describe("Staging Cognito and role assignment", () => {
  it("verifies email and defines a read-only role attribute for clients", () => {
    assert.deepEqual(pool.Properties.AutoVerifiedAttributes, ["email"]);
    assert.equal(
      pool.Properties.AdminCreateUserConfig.AllowAdminCreateUserOnly,
      false,
    );
    const roleSchema = pool.Properties.Schema.find(
      (entry: any) => entry.Name === "role",
    );
    assert.ok(roleSchema, "Expected custom role attribute in the pool schema");
    assert.equal(roleSchema.AttributeDataType, "String");
    assert.equal(roleSchema.Mutable, true);

    assert.ok(client.Properties.ReadAttributes.includes("custom:role"));
    assert.ok(client.Properties.WriteAttributes.includes("email"));
    assert.ok(client.Properties.WriteAttributes.includes("name"));
    assert.ok(
      !client.Properties.WriteAttributes.includes("custom:role"),
      "Clients must not write the privileged role attribute",
    );
    assert.equal(client.Properties.EnableTokenRevocation, true);
    assert.equal(client.Properties.AllowedOAuthFlowsUserPoolClient, false);
    assert.equal(client.Properties.CallbackURLs, undefined);
  });

  it("wires the Post Confirmation trigger to the role assignment Lambda", () => {
    const [postFnId, postFn] = findResourceBy(
      "AWS::Lambda::Function",
      (resource) =>
        resource.Properties.FunctionName ===
        "blanket-run-post-confirmation-staging",
    );
    assert.equal(postFn.Properties.Runtime, "nodejs22.x");
    assert.equal(postFn.Properties.Handler, "index.handler");
    assert.deepEqual(pool.Properties.LambdaConfig.PostConfirmation, {
      "Fn::GetAtt": [postFnId, "Arn"],
    });

    const permission = resourcesOfType("AWS::Lambda::Permission").find(
      (entry) => entry[1].Properties.Principal === "cognito-idp.amazonaws.com",
    );
    assert.ok(permission, "Expected Cognito invoke permission");
    assert.deepEqual(permission[1].Properties.FunctionName, {
      "Fn::GetAtt": [postFnId, "Arn"],
    });
    assert.deepEqual(permission[1].Properties.SourceArn, {
      "Fn::GetAtt": [poolId, "Arn"],
    });

    const rolePolicy = resourcesOfType("AWS::IAM::Policy").find(
      ([, resource]) =>
        resource.Properties.PolicyDocument.Statement.some(
          (statement: any) =>
            statement.Action === "cognito-idp:AdminUpdateUserAttributes",
        ),
    );
    assert.ok(rolePolicy, "Expected scoped Cognito role update permission");
    const statement = rolePolicy[1].Properties.PolicyDocument.Statement.find(
      (entry: any) => entry.Action === "cognito-idp:AdminUpdateUserAttributes",
    );
    assert.deepEqual(statement.Resource, { "Fn::GetAtt": [poolId, "Arn"] });
  });
});

describe("Staging storage security", () => {
  it("blocks all public access and enforces SSL on the evidence bucket", () => {
    assert.deepEqual(bucket.Properties.PublicAccessBlockConfiguration, {
      BlockPublicAcls: true,
      BlockPublicPolicy: true,
      IgnorePublicAcls: true,
      RestrictPublicBuckets: true,
    });
    assert.equal(bucket.Properties.VersioningConfiguration.Status, "Enabled");

    const [, bucketPolicy] = singleOfType("AWS::S3::BucketPolicy");
    const denyStatement = bucketPolicy.Properties.PolicyDocument.Statement.find(
      (statement: any) => statement.Effect === "Deny",
    );
    assert.ok(denyStatement);
    assert.equal(denyStatement.Condition.Bool["aws:SecureTransport"], "false");
  });

  it("uses a rotating KMS key for the bucket", () => {
    const encryption =
      bucket.Properties.BucketEncryption.ServerSideEncryptionConfiguration[0];
    assert.equal(
      encryption.ServerSideEncryptionByDefault.SSEAlgorithm,
      "aws:kms",
    );
    assert.deepEqual(encryption.ServerSideEncryptionByDefault.KMSMasterKeyID, {
      "Fn::GetAtt": [keyId, "Arn"],
    });
    assert.equal(encryption.BucketKeyEnabled, true);
    const [, key] = singleOfType("AWS::KMS::Key");
    assert.equal(key.Properties.EnableKeyRotation, true);
  });

  it("configures the staging table with GSIs, PITR, encryption, TTL and protection", () => {
    assert.equal(table.Properties.TableName, "BlanketRun-staging");
    assert.equal(table.Properties.BillingMode, "PAY_PER_REQUEST");
    assert.equal(table.Properties.DeletionProtectionEnabled, true);
    assert.equal(
      table.Properties.PointInTimeRecoverySpecification
        .PointInTimeRecoveryEnabled,
      true,
    );
    assert.equal(table.Properties.SSESpecification.SSEEnabled, true);
    assert.deepEqual(table.Properties.TimeToLiveSpecification, {
      AttributeName: "expiresAt",
      Enabled: true,
    });
    assert.deepEqual(
      table.Properties.GlobalSecondaryIndexes.map((gsi: any) => gsi.IndexName),
      ["GSI1", "GSI2", "GSI3"],
    );
  });
});

describe("Staging alerts and alarms", () => {
  it("creates the staging SNS alerts topic and sends alarms to it", () => {
    const [topicId, topic] = singleOfType("AWS::SNS::Topic");
    assert.equal(topic.Properties.TopicName, "blanket-run-alerts-staging");

    const alarms = resourcesOfType("AWS::CloudWatch::Alarm");
    assert.equal(alarms.length, 5);
    for (const [, alarm] of alarms) {
      assert.ok(
        JSON.stringify(alarm.Properties.AlarmActions).includes(topicId),
        `Alarm ${alarm.Properties.AlarmName} must notify the staging SNS topic`,
      );
      assert.ok(alarm.Properties.AlarmName.startsWith("blanket-run-staging-"));
      assert.equal(alarm.Properties.TreatMissingData, "notBreaching");
    }
  });

  it("alarms on API 5xx, Lambda errors and throttles, DynamoDB throttles and role assignment errors", () => {
    const alarms = new Map(
      resourcesOfType("AWS::CloudWatch::Alarm").map(([, alarm]) => [
        alarm.Properties.AlarmName,
        alarm,
      ]),
    );
    const api5xx: any = alarms.get("blanket-run-staging-api-5xx");
    assert.equal(api5xx.Properties.Namespace, "AWS/ApiGateway");
    assert.equal(api5xx.Properties.MetricName, "5xx");
    assert.ok(JSON.stringify(api5xx.Properties.Dimensions).includes(apiId));

    const apiErrors: any = alarms.get("blanket-run-staging-api-lambda-errors");
    assert.equal(apiErrors.Properties.Namespace, "AWS/Lambda");
    assert.equal(apiErrors.Properties.MetricName, "Errors");
    assert.ok(
      JSON.stringify(apiErrors.Properties.Dimensions).includes(apiFnId),
    );

    const apiThrottles: any = alarms.get(
      "blanket-run-staging-api-lambda-throttles",
    );
    assert.equal(apiThrottles.Properties.MetricName, "Throttles");
    assert.ok(
      JSON.stringify(apiThrottles.Properties.Dimensions).includes(apiFnId),
    );

    const tableThrottles: any = alarms.get(
      "blanket-run-staging-dynamodb-throttles",
    );
    assert.ok(
      JSON.stringify(tableThrottles.Properties.Metrics).includes(tableId),
    );

    const postErrors: any = alarms.get(
      "blanket-run-staging-post-confirmation-errors",
    );
    assert.equal(postErrors.Properties.Namespace, "AWS/Lambda");
    assert.equal(postErrors.Properties.MetricName, "Errors");
    assert.ok(
      JSON.stringify(postErrors.Properties.Dimensions).includes(
        "BlanketRunStagingPostConfirmation",
      ),
    );
  });
});

describe("Staging isolation", () => {
  it("contains no production identifiers", () => {
    const forbidden = [
      "ap-south-1_qi3gCGx1f",
      "2fbhe8vbckf061veoa6f2d2ql7",
      "731314751429",
      "BlanketRunDataTable",
      "BlanketRunStack",
    ];
    for (const value of forbidden) {
      assert.equal(
        templateText.includes(value),
        false,
        `Staging template must not contain production identifier ${value}`,
      );
    }
    assert.equal(/"TableName":\s*"BlanketRun"/.test(templateText), false);
    assert.equal(
      /"BucketName":\s*"blanket-run-evidence"/.test(templateText),
      false,
    );
    assert.equal(
      /"UserPoolName":\s*"blanket-run-users"/.test(templateText),
      false,
    );
  });
});
