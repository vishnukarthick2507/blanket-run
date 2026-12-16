import "source-map-support/register";
import { App } from "aws-cdk-lib";
import { BlanketRunStack } from "../lib/blanket-run-stack.js";

const app = new App();

const account = process.env.CDK_DEFAULT_ACCOUNT;
const region = process.env.CDK_DEFAULT_REGION ?? "ap-south-1";

new BlanketRunStack(
  app,
  "BlanketRunStack",
  account ? { env: { account, region } } : { env: { region } },
);
