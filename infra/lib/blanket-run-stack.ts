import {
  CfnOutput,
  RemovalPolicy,
  Stack,
  type StackProps,
  aws_dynamodb as dynamodb,
} from "aws-cdk-lib";
import { Construct } from "constructs";

/**
 * Foundational AWS resources for Blanket Run.
 *
 * The table follows docs/DB-DESIGN.md. Application repositories and API
 * handlers are added in subsequent backend milestones.
 */
export interface BlanketRunStackProps extends StackProps {
  stage?: string;
  allowedOrigins?: string | string[];
}

export class BlanketRunStack extends Stack {
  public readonly dataTable: dynamodb.Table;

  constructor(scope: Construct, id: string, props?: StackProps) {
    super(scope, id, props);

    this.dataTable = new dynamodb.Table(this, "BlanketRunDataTable", {
      tableName: "BlanketRun",
      partitionKey: {
        name: "PK",
        type: dynamodb.AttributeType.STRING,
      },
      sortKey: {
        name: "SK",
        type: dynamodb.AttributeType.STRING,
      },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      encryption: dynamodb.TableEncryption.AWS_MANAGED,
      pointInTimeRecoverySpecification: {
        pointInTimeRecoveryEnabled: true,
      },
      deletionProtection: true,
      removalPolicy: RemovalPolicy.RETAIN,
      timeToLiveAttribute: "expiresAt",
    });

    this.dataTable.addGlobalSecondaryIndex({
      indexName: "GSI1",
      partitionKey: {
        name: "GSI1PK",
        type: dynamodb.AttributeType.STRING,
      },
      sortKey: {
        name: "GSI1SK",
        type: dynamodb.AttributeType.STRING,
      },
      projectionType: dynamodb.ProjectionType.ALL,
    });

    this.dataTable.addGlobalSecondaryIndex({
      indexName: "GSI2",
      partitionKey: {
        name: "GSI2PK",
        type: dynamodb.AttributeType.STRING,
      },
      sortKey: {
        name: "GSI2SK",
        type: dynamodb.AttributeType.STRING,
      },
      projectionType: dynamodb.ProjectionType.ALL,
    });

    this.dataTable.addGlobalSecondaryIndex({
      indexName: "GSI3",
      partitionKey: {
        name: "GSI3PK",
        type: dynamodb.AttributeType.STRING,
      },
      sortKey: {
        name: "GSI3SK",
        type: dynamodb.AttributeType.STRING,
      },
      projectionType: dynamodb.ProjectionType.ALL,
    });

    new CfnOutput(this, "BlanketRunTableName", {
      value: this.dataTable.tableName,
      description: "Blanket Run single-table DynamoDB table name",
    });

    new CfnOutput(this, "BlanketRunTableArn", {
      value: this.dataTable.tableArn,
      description: "Blanket Run DynamoDB table ARN",
    });
  }
}
