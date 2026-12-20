import { after, describe, it } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";

import { App } from "aws-cdk-lib";
import { BlanketRunStack } from "../lib/blanket-run-stack.js";

const outdir = fs.mkdtempSync(path.join(os.tmpdir(), "blanket-run-cdk-"));
const app = new App({ outdir });
const stack = new BlanketRunStack(app, "BlanketRunStack");
const assembly = app.synth();
const stackArtifact = assembly.stacks.find(
  (artifact) => artifact.id === "BlanketRunStack",
);
if (!stackArtifact) throw new Error("BlanketRunStack artifact not found.");
const template = JSON.parse(
  fs.readFileSync(path.join(outdir, "BlanketRunStack.template.json"), "utf8"),
) as {
  Resources: Record<string, any>;
};

after(() => {
  fs.rmSync(outdir, { recursive: true, force: true });
});

function resourcesOfType(type: string): Array<[string, any]> {
  return Object.entries(template.Resources).filter(
    ([, resource]) => resource.Type === type,
  );
}

describe("DynamoDB and notifications", () => {
  it("defines PK/SK, GSI1-3, PITR, deletion protection, encryption and TTL", () => {
    const table = resourcesOfType("AWS::DynamoDB::Table")[0]?.[1].Properties;
    assert.deepEqual(table.KeySchema, [
      { AttributeName: "PK", KeyType: "HASH" },
      { AttributeName: "SK", KeyType: "RANGE" },
    ]);
    const gsiNames = table.GlobalSecondaryIndexes.map(
      (gsi: any) => gsi.IndexName,
    );
    assert.deepEqual(gsiNames, ["GSI1", "GSI2", "GSI3"]);
    for (const gsi of table.GlobalSecondaryIndexes) {
      const prefix = gsi.IndexName;
      assert.deepEqual(gsi.KeySchema, [
        { AttributeName: `${prefix}PK`, KeyType: "HASH" },
        { AttributeName: `${prefix}SK`, KeyType: "RANGE" },
      ]);
      assert.equal(gsi.Projection.ProjectionType, "ALL");
    }
    assert.equal(
      table.PointInTimeRecoverySpecification.PointInTimeRecoveryEnabled,
      true,
    );
    assert.equal(table.DeletionProtectionEnabled, true);
    assert.equal(table.SSESpecification.SSEEnabled, true);
    assert.deepEqual(table.TimeToLiveSpecification, {
      AttributeName: "expiresAt",
      Enabled: true,
    });
    assert.equal(table.BillingMode, "PAY_PER_REQUEST");
  });
});
