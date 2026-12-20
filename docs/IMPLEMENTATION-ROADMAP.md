# Blanket Run — Implementation Roadmap

**Baseline branch:** `feat/frontend-complete`  
**Roadmap branch:** `chore/implementation-roadmap`  
**Baseline commit:** `8e261057d8e2ffbfb4be2311372ade3ee48767ba`  
**Status:** Frontend demonstration is present; production backend and AWS infrastructure are not yet implemented.

This roadmap is based on a repository review. It is an execution checklist, not a claim that the listed work is already complete.

## 1. Verified repository status

| Area                                | Observed state                                                                           | Status                                                            |
| ----------------------------------- | ---------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| Web frontend                        | Next.js app and role-specific pages exist; mock mode is present                          | Implemented for demo; needs final QA                              |
| Shared package                      | Shared schemas/types exist                                                               | Partial; verify API/domain coverage                               |
| Lambda service                      | Service workspace exists with source and tests                                           | Partial; audit each handler/service before extending              |
| API Gateway                         | API contract is documented; deployed/connected API not verified                          | Pending                                                           |
| DynamoDB                            | DB design is documented; production repository/table implementation not verified         | Pending                                                           |
| Cognito                             | Roles and authorization rules are documented; live user pool integration not verified    | Pending                                                           |
| CDK infrastructure                  | CDK app exists, but `infra/lib/blanket-run-stack.ts` currently contains no AWS resources | Pending                                                           |
| S3 / SNS / EventBridge / CloudWatch | Planned in architecture; deployment not verified                                         | Pending                                                           |
| CI                                  | GitHub Actions workflow exists                                                           | Verify all required checks and add infrastructure/security checks |
| Deployment                          | No AWS resources are provisioned according to README                                     | Pending                                                           |

**Do not describe the project as production-ready.** A passing frontend test suite does not prove that the backend, AWS resources, authentication, or end-to-end workflows work.

## 2. Delivery principles

1. Preserve the existing frontend and shared contracts; do not rewrite working features without evidence.
2. Keep mock mode for local demos. Production mode must fail clearly if required API configuration is missing; it must never silently fall back to mock data.
3. Only physically received and verified donations create available inventory.
4. Every sensitive operation is authorised in the backend using user role, active membership, organisation scope, and resource ownership.
5. Inventory reservations, volunteer claims, and delivery updates must be concurrency-safe and idempotent.
6. Keep S3 private and use short-lived presigned URLs.
7. Never commit credentials, real personal data, or production secrets.
8. Build and test infrastructure in a sandbox/staging AWS account before production.
9. Potential NGOs are not confirmed partners. All seed/sample organisations must be clearly marked as demo data.
10. SMS in India must remain disabled or simulated until sender/template and DLT compliance requirements are satisfied.

## 3. Work plan and exit criteria

### P0 — Repository audit and contract freeze

- Inspect every existing Lambda source file, test, shared schema, provider, and route.
- Map each frontend action to an API operation and each API operation to a service/repository.
- Compare API contract, DB design, authorization rules, and actual implementation.
- Resolve the business decisions in section 4.
- Create issues for every missing implementation and test.
- Publish a traceability matrix: requirement → endpoint → service → database access pattern → test.

**Exit:** no unexplained contract conflicts; all gaps have an issue and priority.

### P0 — Core backend and persistence

- Implement configuration and dependency boundaries for Lambda handlers.
- Implement DynamoDB table/index provisioning and typed repository interfaces.
- Implement user, organisation, membership, donation, inventory ledger, shelter request, allocation, delivery task, notification, and audit-event persistence as required by the agreed MVP.
- Implement API Gateway HTTP API routes, request parsing, Zod validation, consistent error responses, pagination, and request IDs.
- Use conditional writes/transactions for receiving stock, reserving stock, cancelling reservations, claiming tasks, and confirming delivery.
- Add idempotency for retryable state-changing operations.
- Add integration tests against DynamoDB Local or an isolated AWS test stack.

**Exit:** every documented MVP endpoint has a real handler, service, repository path, authorization check, and automated test. No endpoint is represented by a stub or TODO.

### P0 — Authentication and authorization

- Provision Cognito User Pool, app client, and JWT authorizer.
- Implement registration/login/logout/token refresh and protected frontend sessions.
- Define how role claims and organisation memberships are established and revoked.
- Require approval/activation for privileged organisation memberships.
- Prevent self-assignment of privileged roles.
- Enforce resource-level and organisation-level checks in backend services.
- Test anonymous, wrong-role, inactive-member, cross-organisation, and cross-user access.

**Exit:** all six roles can access only their authorised operations; negative authorization tests pass.

### P0 — Donation-to-delivery business workflow

Implement and test the complete state transitions:

1. Donor creates pledge; pledge does not create stock.
2. Centre receives physical items and records accepted/rejected quantities.
3. Centre verifies accepted, non-damaged quantities; only these become available.
4. Shelter submits a request and authorised staff review it.
5. Matching and allocation reserve eligible stock transactionally.
6. Volunteer claims a distinct eligible delivery task.
7. Pickup and handover are recorded with quantities and audit events.
8. Shelter confirms received, missing, and damaged quantities.
9. Ledger and allocation balances reconcile after completion, cancellation, return, or damage.

**Exit:** end-to-end tests prove correct balances and prevent double allocation/claim under concurrent requests.

### P1 — Frontend integration

- Keep the mock provider for local demonstration.
- Add explicit environment-based provider selection.
- Connect login, dashboards, forms, lists, and detail pages to real APIs.
- Add loading, empty, validation, success, retry, and error states.
- Ensure no production route exposes mock/demo data by accident.
- Verify mobile, tablet, keyboard navigation, and accessibility basics.

**Exit:** each production workflow uses the API provider; mock mode is available only when explicitly selected.

### P1 — AWS infrastructure and operations

- Implement CDK resources for API Gateway, Lambda, DynamoDB, Cognito, private S3, IAM, CloudWatch, and only the required notification/scheduled components.
- Separate dev, staging, and production configuration.
- Add least-privilege IAM, encryption, retention, alarms, log redaction, API throttling, and backups/PITR where appropriate.
- Configure Amplify hosting and environment variables without exposing server secrets.
- Add deployment and rollback runbooks.
- Add budget alerts and resource cleanup instructions for non-production environments.

**Exit:** clean-account deployment succeeds reproducibly in `ap-south-1`; stack outputs and rollback are documented.

### P1 — Notifications

- Start with in-app status/notification records.
- Add SNS SMS only after India DLT registration and approved sender/template configuration.
- Use EventBridge only for justified scheduled reminders/cleanup.
- Make notification delivery retryable and idempotent; notification failure must not roll back a completed donation or delivery.

**Exit:** notification tests cover success, retry, duplicate delivery, and provider failure.

### P0 — Quality, security, and release gate

- Run formatting, typecheck, unit, integration, and Playwright end-to-end tests in CI.
- Add dependency and secret scanning.
- Test concurrent inventory operations and failure recovery.
- Review CORS, cookies/tokens, rate limits, file uploads, logging, and data exposure.
- Perform staging UAT with demo accounts for all six roles.
- Fix all critical/high security findings or record an explicitly approved exception.
- Document restore/rollback and operational ownership.

**Exit:** all CI checks pass; no unresolved P0 defects; staging UAT signed off; deployment and recovery steps have been exercised.

## 4. Business decisions required before dependent implementation

Record the final decision in the relevant docs and shared schemas:

1. Donation pledge centre assignment: donor choice, platform assignment, or centre acceptance?
2. Who may approve shelter requests and allocations?
3. Cancellation rules at each stage, including stock release timing.
4. Return flow: whether returned items re-enter stock only after re-inspection.
5. Missing/damaged quantities and who records/disputes them.
6. Whether NGO_ADMIN has any operational permissions in MVP or only membership management.
7. Volunteer eligibility, assignment restrictions, and reassignment rules.
8. How delivered quantity is reconciled against allocated quantity.
9. Which notifications are in-app only versus SMS.
10. Whether organisation onboarding is invitation-only or supports public applications.

Use conservative defaults until decisions are approved: no stock before verification; no privileged access without approval; no silent stock adjustments; every adjustment creates an audit event.

## 5. Suggested GitHub issue / PR sequence

Create separate, reviewable issues and PRs in this order:

1. Audit implementation against contracts and publish traceability matrix.
2. Resolve MVP business rules and update contracts.
3. Implement DynamoDB infrastructure and repositories.
4. Implement Cognito and backend authorization.
5. Implement core donation and centre verification APIs.
6. Implement shelter request, matching, and transactional allocation.
7. Implement volunteer task claim, pickup, delivery, and shelter confirmation.
8. Integrate frontend with real APIs and explicit mock/production provider selection.
9. Implement CDK deployment, monitoring, backups, and hosting.
10. Implement notifications and scheduled jobs.
11. Add full E2E/security tests and complete staging UAT.

Each PR must include: scope, changed modules, tests run and results, security/authorization impact, migration/deployment notes, screenshots or API examples where relevant, and known limitations. Do not merge directly to `main`.

## 6. Definition of done

A feature is DONE only when implementation, automated tests, authorization tests, documentation, and review are complete. A page that renders, a mocked response, a handler stub, or a successful typecheck alone is not completion.

Release is approved only when:

- all six roles work with real authentication and backend permissions;
- the full donation-to-delivery workflow works with real persistence;
- inventory balances remain correct under retries and concurrency;
- production frontend does not use mock data;
- staging deployment and UAT pass;
- monitoring, backup, rollback, and incident ownership are documented;
- critical security issues are resolved.

## 7. Team status format

For each issue, report:

- **Status:** DONE / IN PROGRESS / BLOCKED
- **Evidence:** PR, commit, test run, screenshot, or deployment
- **Remaining:** exact unfinished work
- **Blocker/decision:** owner and required action

Update this roadmap as decisions are made and phases are accepted.
