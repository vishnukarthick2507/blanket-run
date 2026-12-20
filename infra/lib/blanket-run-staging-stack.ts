import * as path from "node:path";

import {
  CfnOutput,
  Duration,
  RemovalPolicy,
  Stack,
  type StackProps,
  aws_apigatewayv2 as apigwv2,
  aws_cloudwatch as cloudwatch,
  aws_cloudwatch_actions as cloudwatchActions,
  aws_cognito as cognito,
  aws_dynamodb as dynamodb,
  aws_iam as iam,
  aws_kms as kms,
  aws_lambda as lambda,
  aws_lambda_nodejs as lambdaNodejs,
  aws_logs as logs,
  aws_s3 as s3,
  aws_sns as sns,
} from "aws-cdk-lib";
import { HttpUserPoolAuthorizer } from "aws-cdk-lib/aws-apigatewayv2-authorizers";
import { HttpLambdaIntegration } from "aws-cdk-lib/aws-apigatewayv2-integrations";
import { Construct } from "constructs";

const STAGE = "staging";
const stagingTableName = `BlanketRun-${STAGE}`;

export interface BlanketRunStagingStackProps extends StackProps {
  /**
   * Exact browser origins allowed to call the staging API. Required so a real
   * staging origin is configured deliberately instead of falling back to
   * localhost.
   */
  allowedOrigins: string | string[];
}

function normaliseAllowedOrigins(input: string | string[]): string[] {
  const raw = Array.isArray(input) ? input : input.split(",");
  const origins: string[] = [];
  for (const value of raw) {
    const candidate = value.trim();
    if (!candidate) continue;
    if (candidate === "*") {
      throw new Error("Wildcard CORS origin is not allowed for staging.");
    }
    let url: URL;
    try {
      url = new URL(candidate);
    } catch {
      throw new Error(`Invalid staging CORS origin: ${candidate}`);
    }
    if (url.protocol !== "http:" && url.protocol !== "https:") {
      throw new Error(
        `Staging CORS origin must use http or https: ${candidate}`,
      );
    }
    if (url.pathname !== "/" && url.pathname !== "") {
      throw new Error(
        `Staging CORS origin must not contain a path: ${candidate}`,
      );
    }
    origins.push(url.origin);
  }
  const unique = [...new Set(origins)];
  if (unique.length === 0) {
    throw new Error(
      "BlanketRunStagingStack requires allowedOrigins. Pass at least one exact frontend origin with -c allowedOrigins=https://... or ALLOWED_ORIGINS=...",
    );
  }
  return unique;
}

export class BlanketRunStagingStack extends Stack {
  public readonly dataTable: dynamodb.Table;
  public readonly userPool: cognito.UserPool;
  public readonly userPoolClient: cognito.UserPoolClient;
  public readonly evidenceBucket: s3.Bucket;
  public readonly evidenceKey: kms.Key;
  public readonly api: apigwv2.HttpApi;
  public readonly apiFunction: lambda.Function;
  public readonly postConfirmationFn: lambda.Function;
  public readonly alertTopic: sns.Topic;
  public readonly allowedOrigins: string[];

  constructor(
    scope: Construct,
    id: string,
    props: BlanketRunStagingStackProps,
  ) {
    super(scope, id, props);

    const allowedOrigins = normaliseAllowedOrigins(props.allowedOrigins);
    this.allowedOrigins = allowedOrigins;

    // ==================== DynamoDB ====================
    this.dataTable = new dynamodb.Table(this, "BlanketRunStagingDataTable", {
      tableName: stagingTableName,
      partitionKey: { name: "PK", type: dynamodb.AttributeType.STRING },
      sortKey: { name: "SK", type: dynamodb.AttributeType.STRING },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      encryption: dynamodb.TableEncryption.AWS_MANAGED,
      pointInTimeRecoverySpecification: {
        pointInTimeRecoveryEnabled: true,
      },
      deletionProtection: true,
      timeToLiveAttribute: "expiresAt",
    });

    // GSIs matching the repository queries.
    this.dataTable.addGlobalSecondaryIndex({
      indexName: "GSI1",
      partitionKey: { name: "GSI1PK", type: dynamodb.AttributeType.STRING },
      sortKey: { name: "GSI1SK", type: dynamodb.AttributeType.STRING },
      projectionType: dynamodb.ProjectionType.ALL,
    });
    this.dataTable.addGlobalSecondaryIndex({
      indexName: "GSI2",
      partitionKey: { name: "GSI2PK", type: dynamodb.AttributeType.STRING },
      sortKey: { name: "GSI2SK", type: dynamodb.AttributeType.STRING },
      projectionType: dynamodb.ProjectionType.ALL,
    });
    this.dataTable.addGlobalSecondaryIndex({
      indexName: "GSI3",
      partitionKey: { name: "GSI3PK", type: dynamodb.AttributeType.STRING },
      sortKey: { name: "GSI3SK", type: dynamodb.AttributeType.STRING },
      projectionType: dynamodb.ProjectionType.ALL,
    });

    // ==================== Cognito ====================
    this.userPool = new cognito.UserPool(this, "BlanketRunStagingUserPool", {
      userPoolName: `blanket-run-users-${STAGE}`,
      selfSignUpEnabled: true,
      signInAliases: { email: true, username: true },
      autoVerify: { email: true },
      accountRecovery: cognito.AccountRecovery.EMAIL_ONLY,
      standardAttributes: {
        email: { required: true, mutable: true },
        fullname: { required: true, mutable: true },
      },
      customAttributes: {
        role: new cognito.StringAttribute({ mutable: true }),
      },
    });

    const readAttributes = new cognito.ClientAttributes()
      .withStandardAttributes({
        email: true,
        emailVerified: true,
        fullname: true,
      })
      .withCustomAttributes("role");
    // Clients can change only their contact/profile attributes. custom:role is
    // read-only for app clients so privileged roles cannot be self-assigned.
    const writeAttributes =
      new cognito.ClientAttributes().withStandardAttributes({
        email: true,
        fullname: true,
      });

    this.userPoolClient = this.userPool.addClient(
      "BlanketRunStagingWebClient",
      {
        userPoolClientName: `blanket-run-web-${STAGE}`,
        authFlows: { userSrp: true, userPassword: true },
        preventUserExistenceErrors: true,
        enableTokenRevocation: true,
        disableOAuth: true,
        readAttributes,
        writeAttributes,
      },
    );

    // ==================== S3 evidence ====================
    this.evidenceKey = new kms.Key(this, "BlanketRunStagingEvidenceKey", {
      description: "Blanket Run staging evidence bucket encryption key",
      enableKeyRotation: true,
      removalPolicy: RemovalPolicy.DESTROY,
    });

    this.evidenceBucket = new s3.Bucket(
      this,
      "BlanketRunStagingEvidenceBucket",
      {
        bucketName: `blanket-run-evidence-${STAGE}`,
        encryption: s3.BucketEncryption.KMS,
        encryptionKey: this.evidenceKey,
        bucketKeyEnabled: true,
        blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
        enforceSSL: true,
        versioned: true,
        removalPolicy: RemovalPolicy.DESTROY,
        cors: [
          {
            allowedMethods: [
              s3.HttpMethods.GET,
              s3.HttpMethods.HEAD,
              s3.HttpMethods.PUT,
            ],
            allowedOrigins,
            allowedHeaders: ["*"],
            maxAge: 3000,
          },
        ],
      },
    );

    // ==================== Alerts topic ====================
    this.alertTopic = new sns.Topic(this, "BlanketRunStagingAlerts", {
      topicName: `blanket-run-alerts-${STAGE}`,
      displayName: `Blanket Run Alerts (${STAGE})`,
    });

    // ==================== Lambda functions ====================
    const apiLogGroup = new logs.LogGroup(
      this,
      "BlanketRunStagingApiFunctionLogGroup",
      {
        logGroupName: `/aws/lambda/blanket-run-api-${STAGE}`,
        retention: logs.RetentionDays.ONE_MONTH,
        removalPolicy: RemovalPolicy.DESTROY,
      },
    );

    // One application API Lambda using the real backend router.
    this.apiFunction = new lambdaNodejs.NodejsFunction(
      this,
      "BlanketRunStagingApiFunction",
      {
        functionName: `blanket-run-api-${STAGE}`,
        entry: path.resolve(
          __dirname,
          "../../services/functions/src/handler.ts",
        ),
        handler: "handler",
        runtime: lambda.Runtime.NODEJS_22_X,
        bundling: { bundleAwsSDK: true },
        logGroup: apiLogGroup,
        environment: {
          STAGE,
          TABLE_NAME: this.dataTable.tableName,
          COGNITO_USER_POOL_ID: this.userPool.userPoolId,
          COGNITO_CLIENT_ID: this.userPoolClient.userPoolClientId,
          EVIDENCE_BUCKET_NAME: this.evidenceBucket.bucketName,
          ALERT_TOPIC_ARN: this.alertTopic.topicArn,
          ALLOWED_ORIGINS: allowedOrigins.join(","),
        },
      },
    );

    // ==================== API IAM (least privilege) ====================
    const apiRole = this.apiFunction.role;
    if (!apiRole) {
      throw new Error("Staging API Lambda role was not created.");
    }

    new iam.Policy(this, "BlanketRunStagingApiPolicy", {
      roles: [apiRole],
      statements: [
        new iam.PolicyStatement({
          sid: "StagingTableItems",
          actions: [
            "dynamodb:GetItem",
            "dynamodb:PutItem",
            "dynamodb:UpdateItem",
            "dynamodb:TransactWriteItems",
          ],
          resources: [this.dataTable.tableArn],
        }),
        new iam.PolicyStatement({
          sid: "StagingTableQueries",
          actions: ["dynamodb:Query"],
          resources: [
            this.dataTable.tableArn,
            `${this.dataTable.tableArn}/index/*`,
          ],
        }),
        new iam.PolicyStatement({
          sid: "StagingEvidenceObjects",
          actions: ["s3:GetObject", "s3:PutObject"],
          resources: [`${this.evidenceBucket.bucketArn}/evidence/*`],
        }),
        new iam.PolicyStatement({
          sid: "StagingEvidenceEncryption",
          actions: ["kms:Decrypt", "kms:GenerateDataKey", "kms:DescribeKey"],
          resources: [this.evidenceKey.keyArn],
        }),
        new iam.PolicyStatement({
          sid: "StagingAlertsPublish",
          actions: ["sns:Publish"],
          resources: [this.alertTopic.topicArn],
        }),
        new iam.PolicyStatement({
          sid: "StagingCognitoRoleSync",
          actions: [
            "cognito-idp:AdminUpdateUserAttributes",
            "cognito-idp:ListUsers",
          ],
          resources: [this.userPool.userPoolArn],
        }),
      ],
    });

    // ==================== Post Confirmation trigger ====================
    const postConfirmationLogGroup = new logs.LogGroup(
      this,
      "BlanketRunStagingPostConfirmationLogGroup",
      {
        logGroupName: `/aws/lambda/blanket-run-post-confirmation-${STAGE}`,
        retention: logs.RetentionDays.ONE_MONTH,
        removalPolicy: RemovalPolicy.DESTROY,
      },
    );

    this.postConfirmationFn = new lambdaNodejs.NodejsFunction(
      this,
      "BlanketRunStagingPostConfirmation",
      {
        functionName: `blanket-run-post-confirmation-${STAGE}`,
        entry: path.resolve(
          __dirname,
          "../../services/functions/src/cognito-post-confirmation.ts",
        ),
        handler: "handler",
        runtime: lambda.Runtime.NODEJS_22_X,
        bundling: { bundleAwsSDK: true },
        logGroup: postConfirmationLogGroup,
        environment: {
          STAGE,
        },
      },
    );

    this.userPool.addTrigger(
      cognito.UserPoolOperation.POST_CONFIRMATION,
      this.postConfirmationFn,
    );

    // Use a standalone IAM policy so the role does not reference the user pool
    // inline. This avoids a CloudFormation dependency cycle between the pool
    // trigger and the Lambda execution role.
    const postConfirmationRole = this.postConfirmationFn.role;
    if (!postConfirmationRole) {
      throw new Error("Post Confirmation Lambda role was not created.");
    }
    new iam.Policy(this, "BlanketRunStagingPostConfirmationPolicy", {
      roles: [postConfirmationRole],
      statements: [
        new iam.PolicyStatement({
          sid: "SetSelfServiceRoleAttribute",
          actions: ["cognito-idp:AdminUpdateUserAttributes"],
          resources: [this.userPool.userPoolArn],
        }),
      ],
    });

    // ==================== API Gateway ====================
    const apiIntegration = new HttpLambdaIntegration(
      "BlanketRunStagingApiIntegration",
      this.apiFunction,
    );

    const authorizer = new HttpUserPoolAuthorizer(
      "BlanketRunStagingJwtAuthorizer",
      this.userPool,
      {
        userPoolClients: [this.userPoolClient],
        authorizerName: `blanket-run-staging-cognito-${STAGE}`,
      },
    );

    this.api = new apigwv2.HttpApi(this, "BlanketRunStagingApi", {
      apiName: `blanket-run-api-${STAGE}`,
      description: "Blanket Run API Gateway HTTP API (staging)",
      corsPreflight: {
        allowHeaders: [
          "Content-Type",
          "Authorization",
          "X-Idempotency-Key",
          "X-Request-Id",
        ],
        allowMethods: [
          apigwv2.CorsHttpMethod.GET,
          apigwv2.CorsHttpMethod.POST,
          apigwv2.CorsHttpMethod.PUT,
          apigwv2.CorsHttpMethod.PATCH,
          apigwv2.CorsHttpMethod.DELETE,
          apigwv2.CorsHttpMethod.OPTIONS,
        ],
        allowOrigins: allowedOrigins,
        allowCredentials: true,
      },
    });

    // Public liveness route. The handler does not load database configuration.
    this.api.addRoutes({
      path: "/v1/health",
      methods: [apigwv2.HttpMethod.GET],
      integration: apiIntegration,
      authorizer: new apigwv2.HttpNoneAuthorizer(),
    });

    // All other API paths go through the application router with JWT auth at
    // the gateway and backend authorization inside each handler. OPTIONS is
    // registered separately without the JWT authorizer so CORS preflight
    // reaches the Lambda handler and returns 204.
    this.api.addRoutes({
      path: "/{proxy+}",
      methods: [
        apigwv2.HttpMethod.GET,
        apigwv2.HttpMethod.POST,
        apigwv2.HttpMethod.PUT,
        apigwv2.HttpMethod.PATCH,
        apigwv2.HttpMethod.DELETE,
      ],
      integration: apiIntegration,
      authorizer,
    });
    this.api.addRoutes({
      path: "/{proxy+}",
      methods: [apigwv2.HttpMethod.OPTIONS],
      integration: apiIntegration,
      authorizer: new apigwv2.HttpNoneAuthorizer(),
    });

    // ==================== Logs ====================
    new logs.LogGroup(this, "BlanketRunStagingApiLogGroup", {
      logGroupName: `/aws/apigateway/blanket-run-api-${STAGE}`,
      retention: logs.RetentionDays.ONE_MONTH,
      removalPolicy: RemovalPolicy.DESTROY,
    });

    // ==================== Alerts and alarms ====================
    const alarmAction = new cloudwatchActions.SnsAction(this.alertTopic);
    const addAlarm = (
      id: string,
      alarmName: string,
      alarmDescription: string,
      metric: cloudwatch.IMetric,
    ) => {
      const alarm = new cloudwatch.Alarm(this, id, {
        alarmName,
        alarmDescription,
        metric,
        comparisonOperator:
          cloudwatch.ComparisonOperator.GREATER_THAN_OR_EQUAL_TO_THRESHOLD,
        evaluationPeriods: 1,
        threshold: 1,
        treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING,
      });
      alarm.addAlarmAction(alarmAction);
      return alarm;
    };

    addAlarm(
      "BlanketRunStagingApi5xxAlarm",
      "blanket-run-staging-api-5xx",
      "Staging API Gateway returned server errors.",
      this.api.metricServerError({
        statistic: "Sum",
        period: Duration.minutes(5),
      }),
    );

    addAlarm(
      "BlanketRunStagingApiLambdaErrorsAlarm",
      "blanket-run-staging-api-lambda-errors",
      "Staging API Lambda returned errors.",
      this.apiFunction.metricErrors({
        statistic: "Sum",
        period: Duration.minutes(5),
      }),
    );

    addAlarm(
      "BlanketRunStagingApiLambdaThrottlesAlarm",
      "blanket-run-staging-api-lambda-throttles",
      "Staging API Lambda invocations were throttled.",
      this.apiFunction.metricThrottles({
        statistic: "Sum",
        period: Duration.minutes(5),
      }),
    );

    addAlarm(
      "BlanketRunStagingTableThrottlesAlarm",
      "blanket-run-staging-dynamodb-throttles",
      "Staging DynamoDB requests were throttled.",
      this.dataTable.metricThrottledRequestsForOperations({
        operations: [
          dynamodb.Operation.GET_ITEM,
          dynamodb.Operation.PUT_ITEM,
          dynamodb.Operation.QUERY,
          dynamodb.Operation.UPDATE_ITEM,
          dynamodb.Operation.TRANSACT_WRITE_ITEMS,
        ],
        statistic: "Sum",
        period: Duration.minutes(5),
      }),
    );

    addAlarm(
      "BlanketRunStagingPostConfirmationErrorsAlarm",
      "blanket-run-staging-post-confirmation-errors",
      "Staging Post Confirmation role assignment failed.",
      this.postConfirmationFn.metricErrors({
        statistic: "Sum",
        period: Duration.minutes(5),
      }),
    );

    // ==================== Outputs ====================
    new CfnOutput(this, "BlanketRunTableName", {
      value: this.dataTable.tableName,
      description: "Blanket Run staging DynamoDB table name",
    });

    new CfnOutput(this, "BlanketRunTableArn", {
      value: this.dataTable.tableArn,
      description: "Blanket Run staging DynamoDB table ARN",
    });

    new CfnOutput(this, "BlanketRunUserPoolId", {
      value: this.userPool.userPoolId,
      description: "Blanket Run staging Cognito User Pool ID",
    });

    new CfnOutput(this, "BlanketRunUserPoolClientId", {
      value: this.userPoolClient.userPoolClientId,
      description: "Blanket Run staging Cognito User Pool Client ID",
    });

    new CfnOutput(this, "BlanketRunApiUrl", {
      value: this.api.apiEndpoint,
      description: "Blanket Run staging API Gateway URL",
    });

    new CfnOutput(this, "BlanketRunEvidenceBucketName", {
      value: this.evidenceBucket.bucketName,
      description: "Blanket Run staging Evidence S3 Bucket",
    });

    new CfnOutput(this, "BlanketRunAlertTopicArn", {
      value: this.alertTopic.topicArn,
      description: "Blanket Run staging Alert SNS Topic ARN",
    });
  }
}
