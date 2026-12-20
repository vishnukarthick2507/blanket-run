# DynamoDB Local Setup for Integration Testing

## Prerequisites

- Java Runtime Environment (JRE) 11 or later
- Node.js 20 or later
- pnpm

## Installation

DynamoDB Local is available as a downloadable JAR from AWS. No Docker is required.

### Step 1: Download DynamoDB Local

```bash
cd /tmp
curl -s -o dynamodb-local.zip "https://d1ni2b6xgvw0s0.cloudfront.net/v2.x/dynamodb_local_latest.zip"
mkdir -p dynamodb-local
unzip -q dynamodb-local.zip -d dynamodb-local
```

### Step 2: Start DynamoDB Local

```bash
cd /tmp/dynamodb-local
java -Djava.library.path=./DynamoDBLocal_lib -jar DynamoDBLocal.jar -sharedDb -port 8000
```

DynamoDB Local will start on port 8000. The `-sharedDb` flag ensures all connections use the same database file.

### Step 3: Create the Test Table

Run the following Node.js script to create the `BlanketRun` table with the required schema:

```bash
cd services/functions
node -e "
const { DynamoDBClient } = require('@aws-sdk/client-dynamodb');
const { CreateTableCommand } = require('@aws-sdk/client-dynamodb');

const client = new DynamoDBClient({
  region: 'ap-south-1',
  endpoint: 'http://localhost:8000',
  credentials: { accessKeyId: 'test', secretAccessKey: 'test' }
});

client.send(new CreateTableCommand({
  TableName: 'BlanketRun',
  KeySchema: [
    { AttributeName: 'PK', KeyType: 'HASH' },
    { AttributeName: 'SK', KeyType: 'RANGE' }
  ],
  AttributeDefinitions: [
    { AttributeName: 'PK', AttributeType: 'S' },
    { AttributeName: 'SK', AttributeType: 'S' },
    { AttributeName: 'GSI1PK', AttributeType: 'S' },
    { AttributeName: 'GSI1SK', AttributeType: 'S' },
    { AttributeName: 'GSI2PK', AttributeType: 'S' },
    { AttributeName: 'GSI2SK', AttributeType: 'S' },
    { AttributeName: 'GSI3PK', AttributeType: 'S' },
    { AttributeName: 'GSI3SK', AttributeType: 'S' }
  ],
  GlobalSecondaryIndexes: [
    {
      IndexName: 'GSI1',
      KeySchema: [
        { AttributeName: 'GSI1PK', KeyType: 'HASH' },
        { AttributeName: 'GSI1SK', KeyType: 'RANGE' }
      ],
      Projection: { ProjectionType: 'ALL' },
      ProvisionedThroughput: { ReadCapacityUnits: 5, WriteCapacityUnits: 5 }
    },
    {
      IndexName: 'GSI2',
      KeySchema: [
        { AttributeName: 'GSI2PK', KeyType: 'HASH' },
        { AttributeName: 'GSI2SK', KeyType: 'RANGE' }
      ],
      Projection: { ProjectionType: 'ALL' },
      ProvisionedThroughput: { ReadCapacityUnits: 5, WriteCapacityUnits: 5 }
    },
    {
      IndexName: 'GSI3',
      KeySchema: [
        { AttributeName: 'GSI3PK', KeyType: 'HASH' },
        { AttributeName: 'GSI3SK', KeyType: 'RANGE' }
      ],
      Projection: { ProjectionType: 'ALL' },
      ProvisionedThroughput: { ReadCapacityUnits: 5, WriteCapacityUnits: 5 }
    }
  ],
  BillingMode: 'PAY_PER_REQUEST'
})).then(() => console.log('Table created')).catch(e => console.log(e.message));
"
```

### Step 4: Set Environment Variables

```bash
export AWS_ACCESS_KEY_ID=test
export AWS_SECRET_ACCESS_KEY=test
export AWS_REGION=ap-south-1
export TABLE_NAME=BlanketRun
export DYNAMODB_ENDPOINT=http://localhost:8000
```

### Step 5: Run Integration Tests

```bash
cd services/functions
pnpm test
```

## Table Schema

The `BlanketRun` table uses the following schema:

| Attribute | Type   | Purpose            |
| --------- | ------ | ------------------ |
| PK        | String | Partition key      |
| SK        | String | Sort key           |
| GSI1PK    | String | GSI1 partition key |
| GSI1SK    | String | GSI1 sort key      |
| GSI2PK    | String | GSI2 partition key |
| GSI2SK    | String | GSI2 sort key      |
| GSI3PK    | String | GSI3 partition key |
| GSI3SK    | String | GSI3 sort key      |

## Notes

- DynamoDB Local stores data in a local SQLite file by default when using `-sharedDb`
- To reset the database, delete the `shared-local-instance.db` file
- Integration tests use the `BlanketRun` table name
- Never connect integration tests to production AWS resources
- The endpoint URL is configurable via the `DYNAMODB_ENDPOINT` environment variable
