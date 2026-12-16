import { Stack, type StackProps } from "aws-cdk-lib";
import { Construct } from "constructs";

export class BlanketRunStack extends Stack {
  constructor(scope: Construct, id: string, props?: StackProps) {
    super(scope, id, props);

    // AWS resources will be added after the architecture and security
    // requirements are reviewed.
  }
}
