import "source-map-support/register";
import { App } from "aws-cdk-lib";
import {
  BlanketRunStack,
  type BlanketRunStackProps,
} from "../lib/blanket-run-stack.js";
import {
  BlanketRunStagingStack,
  type BlanketRunStagingStackProps,
} from "../lib/blanket-run-staging-stack.js";

const app = new App();

const account = process.env.CDK_DEFAULT_ACCOUNT;
const region = process.env.CDK_DEFAULT_REGION ?? "ap-south-1";
const stage = String(
  app.node.tryGetContext("stage") ?? process.env.STAGE ?? "dev",
);
const rawOrigins =
  app.node.tryGetContext("allowedOrigins") ?? process.env.ALLOWED_ORIGINS;

const stackProps: BlanketRunStackProps = {
  ...(account ? { env: { account, region } } : { env: { region } }),
  stage,
  ...(rawOrigins !== undefined
    ? { allowedOrigins: rawOrigins as string | string[] }
    : {}),
};

const env = account ? { account, region } : { region };

// Use separate stack identities per stage to prevent cross-environment
// CloudFormation conflicts. Production uses BlanketRunStack; all other
// stages use a stage-suffixed stack name.
const stackName =
  stage === "prod"
    ? "BlanketRunStack"
    : `BlanketRun${stage.charAt(0).toUpperCase() + stage.slice(1)}Stack`;

if (stage === "staging") {
  if (
    rawOrigins === undefined ||
    (Array.isArray(rawOrigins)
      ? rawOrigins.length === 0
      : String(rawOrigins).trim() === "")
  ) {
    throw new Error(
      "Staging requires an explicit allowed origin. Pass -c allowedOrigins=https://<staging-frontend-origin> or set ALLOWED_ORIGINS.",
    );
  }
  const stagingProps: BlanketRunStagingStackProps = {
    env,
    allowedOrigins: rawOrigins as string | string[],
  };
  new BlanketRunStagingStack(app, "BlanketRunStagingStack", stagingProps);
} else {
  new BlanketRunStack(app, stackName, stackProps);
}
