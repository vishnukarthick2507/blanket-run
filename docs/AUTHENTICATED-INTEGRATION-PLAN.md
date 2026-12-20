# Authenticated Integration Test Plan

## Overview

This plan describes the prerequisites and approach for testing authenticated API flows through the Lambda handler with real database backing.

## Prerequisites

### Local (No AWS Required)

- Node.js 22+ and pnpm
- Vitest test runner
- DynamoDB Local (jar or Docker) on port 8000
- `DYNAMODB_ENDPOINT=http://localhost:8000`
- DevTokenVerifier (no Cognito needed)

### AWS Required

- Cognito User Pool with test users
- Real DynamoDB table
- Valid AWS credentials (IAM role or access keys)
- API Gateway HTTP API (for E2E)

## Test Phases

### Phase 1: Local DynamoDB Integration (No AWS)

**Dependencies**: DynamoDB Local, DevTokenVerifier

1. Start DynamoDB Local on port 8000
2. Set `DYNAMODB_ENDPOINT=http://localhost:8000`
3. Set `TABLE_NAME=BlanketRun`
4. Run integration tests that:
   - Create organisation
   - Get organisation by ID
   - List pending organisations
   - Create donation
   - Get donation by ID
   - Receive donation
   - Verify donation
   - Make donation available
   - Check inventory balance
   - Create shelter request
   - Approve/reject request
   - Create allocation
   - Cancel allocation
   - List tasks
   - Claim task
   - Update task status
   - Task receipt
   - Return verification

### Phase 2: Cognito JWT Verification

**Dependencies**: Cognito User Pool, real AWS credentials

1. Create Cognito User Pool with custom:role attribute
2. Create test users for each role:
   - DONOR
   - SHELTER_STAFF
   - VOLUNTEER
   - PLATFORM_ADMIN
3. Set `COGNITO_USER_POOL_ID`, `COGNITO_CLIENT_ID`, `COGNITO_ISSUER`, `COGNITO_JWKS_URL`
4. Test JWT verification:
   - Valid token accepted
   - Expired token rejected (401)
   - Invalid signature rejected (401)
   - Wrong audience rejected (401)
   - Missing token rejected (401)

### Phase 3: Role-Based Access Control

**Dependencies**: Phase 1 + Phase 2

Test each role against protected endpoints:

| Role           | Can Access                                                | Cannot Access                                          |
| -------------- | --------------------------------------------------------- | ------------------------------------------------------ |
| DONOR          | Create donation, list own donations, get donation         | Admin stats, admin users, review org, adjust inventory |
| SHELTER_STAFF  | Create request, list shelter requests, approve/reject own | Admin stats, adjust inventory, make donation available |
| VOLUNTEER      | List tasks, claim task, update task status                | Admin stats, create donation, adjust inventory         |
| PLATFORM_ADMIN | All endpoints                                             | N/A                                                    |

### Phase 4: Organisation Membership and Isolation

**Dependencies**: Phase 1 + Phase 2

1. Create two organisations (org-a, org-b)
2. Create users with memberships in each org
3. Verify:
   - User in org-a cannot access org-b resources
   - Membership list is scoped to org
   - Request list is scoped to shelter org
   - Inventory is scoped to centre

### Phase 5: Resource Ownership

**Dependencies**: Phase 1 + Phase 2

1. Donor creates donation → only donor or admin can view
2. Shelter creates request → only shelter staff or admin can view
3. Volunteer claims task → only assigned volunteer or admin can update
4. Centre staff manages inventory → only centre staff or admin can adjust

### Phase 6: Cross-Organisation Access

**Dependencies**: Phase 1 + Phase 2 + Phase 4

1. User in org-a attempts to access org-b donation → 403
2. User in org-a attempts to access org-b request → 403
3. User in org-a attempts to access org-b inventory → 403
4. Admin can access all organisations

### Phase 7: Database-Backed Workflows (E2E)

**Dependencies**: All previous phases + API Gateway

1. Full donation lifecycle:
   - Donor pledges → Centre receives → Centre verifies → Available stock posted
2. Full request lifecycle:
   - Shelter requests → Admin approves → Allocation created → Task created → Volunteer claims → Volunteer picks up → Shelter receives → Return verified
3. Concurrency testing:
   - Multiple simultaneous allocations against same inventory
   - Verify no negative stock
   - Verify atomic reservations

## Test Infrastructure Needed

### New Test Files (To Create)

- `services/functions/tests/integration/auth.integration.test.ts` — Cognito JWT verification
- `services/functions/tests/integration/roles.integration.test.ts` — Role-based access
- `services/functions/tests/integration/org-isolation.integration.test.ts` — Cross-org access
- `services/functions/tests/integration/donation-workflow.integration.test.ts` — Full donation lifecycle
- `services/functions/tests/integration/request-workflow.integration.test.ts` — Full request lifecycle

### Test Utilities Needed

- `services/functions/tests/integration/helpers/dynamo-client.ts` — DynamoDB Local client factory
- `services/functions/tests/integration/helpers/cognito-client.ts` — Cognito test user factory
- `services/functions/tests/integration/helpers/seed-data.ts` — Test data seeding
- `services/functions/tests/integration/helpers/auth-helpers.ts` — Token generation helpers

### Environment Variables for Integration Tests

```
TABLE_NAME=BlanketRun
DYNAMODB_ENDPOINT=http://localhost:8000
AWS_REGION=ap-south-1
STAGE=test
ALLOWED_ORIGINS=http://localhost:3000
COGNITO_USER_POOL_ID=<pool-id>
COGNITO_CLIENT_ID=<client-id>
COGNITO_ISSUER=https://cognito-idp.ap-south-1.amazonaws.com/<pool-id>
COGNITO_JWKS_URL=https://cognito-idp.ap-south-1.amazonaws.com/<pool-id>/.well-known/jwks.json
```

## What Can Be Tested Locally (No AWS)

- Router path parameter extraction (after D2 fix)
- CORS preflight behaviour (after D1 fix)
- Service-level NotFoundError throws (already tested)
- Validation schema rejection (already tested)
- Error response mapping (already tested)
- DynamoDB repository operations (with DynamoDB Local)
- Full donation/request workflows (with DynamoDB Local + DevTokenVerifier)

## What Requires AWS

- Cognito JWT verification (needs real User Pool)
- API Gateway HTTP API v2 event format (can be simulated locally)
- Lambda cold start behaviour
- CloudWatch logging
- IAM permission verification
- Production deployment

## Blocked Until

1. D1 and D2 fixes are applied (requires approval)
2. DynamoDB Local is available
3. Cognito User Pool is provisioned
4. Test data seeding scripts are created
