# Blanket Run — Team Handover and Execution Guide

**Repository:** https://github.com/vishnukarthick2507/blanket-run  
**Frontend baseline:** `feat/frontend-complete`  
**Planning reference:** `docs/IMPLEMENTATION-ROADMAP.md`  
**Product rules:** `docs/PRD.md`, `docs/API-CONTRACT.md`, `docs/DB-DESIGN.md`, `docs/AUTHORIZATION.md`  
**Target AWS region:** `ap-south-1` (Mumbai)  
**Document purpose:** Give the development team one practical, ordered plan from the current frontend foundation to a tested staging pilot.

> This document is a work plan, not evidence that backend services or AWS infrastructure are already complete. The current repository review found the frontend demo foundation, partial Lambda/shared workspaces and documentation. The CDK stack was empty at the time of review, and live AWS integration was not verified. Re-check the current branch before relying on any status below.

---

## 1. Product vision and MVP boundary

Blanket Run coordinates physical donations of **blankets and jackets** from donors through collection centres to shelters, using volunteers for delivery.

The MVP process is:

**Register / sign in → pledge donation → centre receives physical items → centre inspects and verifies → accepted stock becomes available → shelter requests items → authorised staff approve and allocate → stock is reserved → volunteer claims delivery → pickup and handover → shelter confirms receipt → audit history is retained.**

The platform is a coordination and traceability system, not an e-commerce application.

### In scope for the first usable pilot

- Six roles: `DONOR`, `NGO_ADMIN`, `CENTRE_STAFF`, `SHELTER_STAFF`, `VOLUNTEER`, `PLATFORM_ADMIN`.
- Organisation onboarding and approval.
- Donation pledges and donor status tracking.
- Physical receipt, inspection, verification and rejection at collection centres.
- Inventory balances and append-only stock ledger.
- Shelter requests, review, allocation and reservation.
- Volunteer task discovery, claim, pickup and delivery updates.
- Shelter receipt confirmation, including missing and damaged quantities.
- Role- and organisation-scoped dashboards.
- Audit history and in-app notifications.
- Responsive web application and operational administration.

### Explicitly out of scope unless the product owner approves a later phase

- Payments, fundraising, cash donations, checkout or online sales.
- Route optimisation or live GPS tracking.
- Production SMS before the required India DLT registration, sender and template approvals are complete.
- Public claims that any NGO, shelter or collection centre is a partner without written confirmation.

Use clearly labelled demo organisations and demo accounts in development and demonstrations.

---

## 2. Current baseline — what to preserve

The `feat/frontend-complete` branch is the existing frontend baseline. It contains the Next.js/React/TypeScript application, role-specific screens, mock providers/workflows, shared schemas/types, tests and project documentation.

The repository review recorded the following state:

| Area                            | Baseline finding                                                  | Required action                                                |
| ------------------------------- | ----------------------------------------------------------------- | -------------------------------------------------------------- |
| Web frontend                    | Role pages and demo workflows exist                               | Audit, run tests, fix defects; do not rebuild without evidence |
| Shared package                  | Schemas and types exist                                           | Compare them with API/DB rules and fill gaps                   |
| Lambda workspace                | Source and tests exist                                            | Audit every handler/service; reuse valid code                  |
| API Gateway                     | Contract documented; live API not verified                        | Implement and connect routes                                   |
| DynamoDB                        | Data design documented; production persistence not verified       | Approve access patterns and implement repositories             |
| Cognito                         | Roles and authorization documented; live integration not verified | Implement identity and server-side authorization               |
| CDK                             | App exists; stack was empty at review                             | Implement infrastructure in small, reviewable increments       |
| S3 / notifications / monitoring | Planned; deployment not verified                                  | Implement only required services and test policies             |
| CI                              | Workflow exists                                                   | Verify checks and extend coverage                              |
| AWS deployment                  | No resources provisioned according to baseline README             | Start with sandbox/dev; do not assume an AWS account is ready  |

**Important:** a page rendering, mock API response, stub handler, passing typecheck or frontend-only test does not prove a production feature is complete.

---

## 3. Technology decisions

Use the repository's agreed stack unless a documented technical review approves a change:

| Layer                  | Technology                                              |
| ---------------------- | ------------------------------------------------------- |
| Web app                | Next.js, React, TypeScript, Tailwind CSS                |
| Monorepo               | pnpm                                                    |
| API                    | Amazon API Gateway HTTP API                             |
| Backend                | AWS Lambda, TypeScript, AWS SDK v3                      |
| Database               | Amazon DynamoDB                                         |
| Authentication         | Amazon Cognito User Pools                               |
| File storage           | Private Amazon S3                                       |
| Infrastructure as code | AWS CDK with TypeScript                                 |
| Validation             | Zod and shared package schemas                          |
| Tests                  | Vitest and Playwright                                   |
| Hosting                | AWS Amplify Hosting                                     |
| Monitoring             | Amazon CloudWatch                                       |
| Scheduled jobs         | EventBridge only where a real scheduled use case exists |
| Notifications          | In-app first; SNS SMS only after India DLT compliance   |
| CI/CD                  | GitHub Actions                                          |

Do not introduce MongoDB, Express, Firebase, Cloudinary or Vercel into this project without an explicit architecture decision. Keep AWS credentials and secrets out of browser code and Git.

---

## 4. Non-negotiable business and security rules

These rules must be enforced by backend services and database operations, not just by hiding buttons in the UI.

### Inventory integrity

1. A donation pledge is not inventory.
2. Physical receipt is recorded separately from inspection and verification.
3. Record received, accepted/verified and rejected quantities distinctly.
4. `verifiedQuantity + rejectedQuantity = receivedQuantity`.
5. Damaged goods never enter usable available stock.
6. Only the explicit availability-posting operation adds verified usable quantity to stock.
7. Available stock must never become negative.
8. Allocation reserves stock atomically; two concurrent requests must not reserve the same units.
9. Cancellation releases a reservation exactly once and only when policy permits it.
10. A return does not automatically restore stock. The centre must physically receive and inspect it; only usable returned quantity can become available again.
11. Missing and damaged quantities must be recorded and audited, not silently overwritten.
12. Use an append-only stock ledger and reconcile balances against ledger events.

### Authentication and authorization

- Validate Cognito JWTs at the API boundary.
- Derive the caller identity from the verified token subject; never trust a client-supplied user ID.
- Check current active membership and organisation approval for sensitive operations.
- Enforce role, organisation, centre/shelter assignment and resource ownership in service functions.
- Public registration must never grant `PLATFORM_ADMIN`, approve an organisation or activate privileged memberships.
- A revoked membership must lose access even if an old token has not expired.
- Use deny-by-default authorization.
- Return consistent not-found responses for concealed cross-organisation resources.
- Do not expose private shelter notes to centres or unassigned volunteers.

### Reliability and privacy

- Use conditional writes/transactions for inventory, reservations, task claims and delivery completion.
- Use idempotency keys for retryable state-changing requests.
- Record audit events for important decisions and quantity changes.
- Keep S3 private; issue short-lived presigned URLs only after backend authorization.
- Never log passwords, tokens, secrets or unnecessary personal information.
- Production configuration must fail clearly if API configuration is missing; it must not silently fall back to mock data.

---

## 5. Execution order — do these phases in sequence

### Phase 0 — Team setup and repository audit (first task; no feature coding yet)

**Owner:** Tech lead / integration lead  
**Goal:** Understand what already works and produce an evidence-based gap list.

Tasks:

1. Read `README.md`, `docs/PRD.md`, `docs/IMPLEMENTATION-ROADMAP.md`, `docs/API-CONTRACT.md`, `docs/DB-DESIGN.md` and `docs/AUTHORIZATION.md`.
2. Inspect all workspaces: `apps/web`, `services/functions`, `packages/shared`, `infra`, and `.github/workflows`.
3. Install dependencies using the repository's documented Node/pnpm versions.
4. Run existing lint, typecheck, unit and build scripts; record exact commands and outputs.
5. Inspect every Lambda handler and service. Classify each as implemented/tested, partial, stubbed or missing.
6. Inspect mock providers and identify every user action that currently uses mock data.
7. Compare every API operation with its schema, handler, service, repository and authorization check.
8. Create a traceability matrix: requirement → UI action → API route → handler/service → repository/table access pattern → authorization → test.
9. List contradictions, missing requirements, untested paths and business decisions.
10. Open a GitHub issue for each independently deliverable gap.

**Deliverables:** repository audit report, passing/failing test baseline, traceability matrix, prioritised issue list and decision log.

**Exit gate:** Tech lead and product owner approve the audit and resolve any contract conflict before dependent implementation starts.

### Phase 1 — Freeze the MVP contracts and business decisions

**Owner:** Product owner + tech lead + backend lead

Before coding dependent workflows, confirm and record:

- How a donation receives its final collection-centre assignment (the data model expects one confirmed receiving centre; preferred centre may be optional).
- Who approves shelter requests and whether approval is separate from allocation.
- Which cancellation/rejection actions are permitted at each state.
- How partial allocation and unfilled request quantities are represented.
- How failed delivery, reassignment and returns work.
- Who records and disputes missing/damaged quantities.
- Whether NGO_ADMIN remains organisation-profile/member scope only in v1.
- Volunteer eligibility, suspension and reassignment rules.
- Whether onboarding is invitation-only or accepts public applications.
- Which notification events are in-app only.

The PRD and authorization document already establish important defaults: NGO_ADMIN has no automatic centre operations; organisation approval and membership activation are separate; only approved/assigned staff perform centre/shelter actions; volunteers cannot complete a delivery themselves; shelter staff confirm receipt; returned goods require centre verification. Preserve these rules unless the product owner formally changes them.

**Deliverable:** approved decision log and aligned PRD/API/DB/shared schemas.

### Phase 2 — Backend foundation and API layer

**Owner:** Backend lead

Tasks:

- Establish typed configuration and dependency boundaries.
- Create common request context, correlation/request IDs and error format.
- Implement API Gateway HTTP API routes and Lambda adapters.
- Validate path, query and body inputs with shared Zod schemas.
- Add pagination and filters for list endpoints.
- Add consistent not-found, validation, conflict, unauthorized and forbidden behavior.
- Keep handlers thin; put business logic in testable services.
- Add structured, redacted logs.
- Add idempotency handling for operations that may be retried.

**Deliverable:** real route → handler → service path for each agreed API operation, with unit and API integration tests.

### Phase 3 — DynamoDB and persistence

**Owner:** Database/backend lead

Tasks:

- Review and approve the single-table design and every required access pattern before provisioning.
- Implement typed repositories for users, organisations, memberships, donations, stock balances, stock ledger, requests, allocations, delivery tasks, notifications and audit events.
- Provision table and GSIs using CDK.
- Avoid scans in request paths.
- Use strongly consistent reads only where needed and never depend on eventually consistent GSI results for inventory correctness.
- Use conditional writes/transactions for stock posting, reservation, release, volunteer claims and receipt completion.
- Add version checks and append-only audit/ledger events.
- Test duplicate retries, stale versions and simultaneous conflicting requests.

**Deliverable:** tested persistence layer with documented access patterns and concurrency evidence.

### Phase 4 — Cognito and authorization

**Owner:** Backend/security lead

Tasks:

- Provision User Pool and app client with secure configuration.
- Implement registration, sign-in, sign-out and token/session handling.
- Define safe role and membership provisioning; no self-selected privileged roles.
- Implement organisation approval and membership assignment/activation/revocation.
- Add a reusable authorization service for role, membership status, organisation status and resource scope.
- Re-check authoritative membership for sensitive operations; do not rely solely on stale role claims.
- Add negative tests for anonymous, wrong-role, suspended, revoked, cross-user and cross-organisation access.

**Deliverable:** real authentication and deny-by-default authorization with tests for all six roles.

### Phase 5 — Implement business workflows in dependency order

**Owner:** Backend lead + domain feature owners

Build in small PRs:

1. **Organisation and membership:** submit organisation, review/approve, assign and activate staff with audited reasons.
2. **Donation:** donor creates pledge; donor reads only own donations; centre receives physical items.
3. **Verification and stock posting:** record accepted/rejected quantities; explicit availability operation posts only verified usable stock.
4. **Inventory:** centre-scoped balance and ledger views; audited adjustments only where authorized.
5. **Shelter request:** approved shelter creates and tracks requests; authorised centre staff review.
6. **Allocation:** validate item type, condition and remaining demand; reserve stock and create delivery task atomically.
7. **Volunteer task:** eligible volunteer discovers open tasks and claims one atomically; only assigned volunteer updates progress.
8. **Delivery and receipt:** record pickup, transit and handover; shelter confirms received/missing/damaged quantities.
9. **Return and cancellation:** follow documented state rules; returned stock requires centre re-inspection.
10. **Audit and notifications:** record each important transition; notification failure must not undo the business operation.

**Deliverable:** complete donation-to-delivery path with integration tests and an auditable inventory ledger.

### Phase 6 — Frontend integration (preserve, do not rebuild)

**Owner:** Frontend lead

- Keep the existing Next.js screens and role dashboards.
- Audit and fix UI defects found in Phase 0.
- Create a clear API client layer using shared request/response types.
- Select mock or API provider explicitly through environment/configuration.
- Keep mock mode for local demos only; production must use the API provider.
- Connect authentication, donation, centre verification, inventory, shelter requests, allocations, volunteer tasks and admin functions one workflow at a time.
- Add loading, empty, validation, success, retry and error states.
- Ensure forms reflect server-side state and cannot bypass server permissions.
- Test mobile, tablet, keyboard navigation and accessibility basics.

**Deliverable:** all production user journeys use real APIs; demo mode remains explicitly selectable.

### Phase 7 — AWS infrastructure and deployment foundation

**Owner:** Cloud/DevOps lead

Do not start with a production deployment. First confirm account ownership, billing controls, region, environment strategy and authorized credentials with the project owner.

Implement CDK incrementally:

1. Environment-specific configuration and naming.
2. DynamoDB table and indexes.
3. Cognito User Pool and app client.
4. Lambda functions and least-privilege execution roles.
5. API Gateway HTTP API, JWT authorizer, CORS and throttling.
6. Private S3 bucket and presigned upload flow if uploads are in the MVP.
7. CloudWatch log groups, metrics and alarms.
8. Backups/PITR, retention and restore procedure.
9. Amplify hosting and safe frontend environment configuration.
10. Budget alerts, deployment outputs, cleanup and rollback documentation.

Use separate dev/staging/production environments. Keep secrets in an appropriate secret store or deployment environment, never in Git or browser bundles. Validate policies and costs before deploying.

**Deliverable:** repeatable dev/staging deployment in `ap-south-1`, with documented outputs, monitoring, budget guardrails and rollback.

### Phase 8 — Notifications and background work

**Owner:** Backend/cloud lead

- Implement in-app notification records first.
- Add EventBridge only for approved scheduled reminders or maintenance.
- Add SNS SMS only after India DLT sender/template requirements are met.
- Make delivery retries idempotent and observable.
- Do not let notification provider failures roll back completed business transactions.

**Deliverable:** tested notifications with retry, duplicate and provider-outage scenarios.

### Phase 9 — Quality, security and staging acceptance

**Owner:** QA lead + security reviewer + all feature owners

Required checks:

- Formatting, lint and typecheck.
- Unit and service tests.
- API integration tests.
- DynamoDB repository and transaction tests.
- Cognito/JWT and authorization tests.
- Frontend component and provider tests.
- Playwright end-to-end tests for all six roles.
- Concurrency tests for stock allocation and volunteer claims.
- Failure/retry tests, partial delivery, cancellation and return tests.
- Security checks for cross-tenant access, input validation, CORS, cookies/tokens, uploads, rate limits, secrets, logs and dependencies.
- Responsive and accessibility checks.

Use isolated test data and demo accounts. Staging acceptance must demonstrate the complete process from donor pledge to shelter receipt and prove that stock balances reconcile.

**Deliverable:** CI evidence, test report, security findings with disposition, staging UAT sign-off and rollback rehearsal.

### Phase 10 — Pilot readiness and release

Only after all release gates pass:

- Confirm named operational owners for platform, centres and shelters.
- Confirm real partner permissions and written consent; do not represent demo organisations as partners.
- Prepare support and incident escalation process.
- Confirm data retention, privacy notice and user support contact.
- Confirm backups and restoration.
- Confirm monitoring and budget alarms.
- Run a limited pilot with approved organisations and demo/training before real donations.
- Obtain explicit production release approval.

**Deliverable:** approved pilot release and operational handover.

---

## 6. Workstream ownership and parallel work

Parallel work is useful only after Phase 0 audit and Phase 1 contract decisions.

| Workstream                 | Suggested owner            | Depends on                                |
| -------------------------- | -------------------------- | ----------------------------------------- |
| Product rules and contract | Product owner / tech lead  | Start immediately                         |
| Backend foundation         | Backend lead               | Audit + contract freeze                   |
| DynamoDB repositories      | Backend/data developer     | Approved access patterns                  |
| Cognito and authorization  | Backend/security developer | Role and membership decisions             |
| Frontend QA and API client | Frontend developer         | Audit; API contract                       |
| CDK and CI/CD              | Cloud developer            | Account/budget approval; architecture     |
| Integration and E2E tests  | QA developer               | Stable API contracts and test environment |

One person should own integration and merge coordination. Avoid multiple people changing shared schemas, API contracts or CDK stack files simultaneously without coordination.

---

## 7. Git and pull-request rules

- Never commit directly to `main`.
- Start feature branches from the agreed integration branch and keep branches short-lived.
- Use one feature or coherent change per PR.
- Do not mix broad formatting changes with business logic.
- Rebase/update from the integration branch before requesting review.
- Require CI checks and at least one reviewer before merge.
- Do not merge a PR with failing tests, unresolved security concerns or undocumented behavior.
- Never commit credentials, local environment files, production data or real user documents.
- Add screenshots for UI changes and request/response examples for API changes.
- Include deployment/migration notes when infrastructure or data behavior changes.

Suggested branch names:

- `feat/api-foundation`
- `feat/dynamodb-repositories`
- `feat/cognito-auth`
- `feat/donation-verification`
- `feat/inventory-ledger`
- `feat/shelter-requests`
- `feat/stock-allocation`
- `feat/volunteer-delivery`
- `feat/frontend-api-integration`
- `feat/aws-cdk-foundation`
- `feat/in-app-notifications`
- `test/e2e-security`

### Required PR description

Every PR must include:

1. Problem and scope.
2. What changed and what did not change.
3. API/schema/database impact.
4. Authorization and privacy impact.
5. Tests run with exact commands and pass/fail results.
6. Screenshots or API examples where relevant.
7. Deployment/migration/rollback notes.
8. Known limitations and follow-up issue links.

---

## 8. Definition of done

A task is **DONE** only when:

- The implementation is complete, not a stub or mock.
- Input validation and error behavior are covered.
- Backend authorization is enforced and tested.
- Persistence/state transitions are correct and safe under retries/concurrency.
- Automated tests pass.
- Documentation is updated.
- CI passes and the PR is reviewed and merged.

Use these progress labels accurately:

- **DONE:** implemented, tested, reviewed and merged with evidence.
- **IN PROGRESS:** work is actively being implemented or verified.
- **BLOCKED:** requires a decision, account, permission, dependency or external approval.

Do not report percentages without a defined denominator and evidence. Report completed acceptance criteria and remaining blockers instead.

---

## 9. Final pilot acceptance checklist

- [ ] All six roles can authenticate and access only their permitted data/actions.
- [ ] Organisation approval and membership activation are separate, audited actions.
- [ ] Donor pledges do not create inventory.
- [ ] Physical receipt and verification record received/accepted/rejected quantities correctly.
- [ ] Only verified usable items become available stock.
- [ ] Shelter requests can be created, reviewed and tracked.
- [ ] Allocation cannot exceed available stock or remaining request quantity.
- [ ] Concurrent allocation cannot double-book inventory.
- [ ] Volunteers cannot claim the same task twice or update another person's task.
- [ ] Only shelter confirmation completes delivery.
- [ ] Missing, damaged, returned and cancelled quantities reconcile correctly.
- [ ] Every important transition is auditable.
- [ ] Production frontend does not silently use mock data.
- [ ] Private files and secrets remain protected.
- [ ] CI, security checks and end-to-end tests pass.
- [ ] Dev/staging deployment, monitoring, backups and rollback are verified.
- [ ] Staging UAT is signed off by the product owner.
- [ ] Pilot partners and operational owners are confirmed before real-world use.

---

## 10. First assignment for the teammate

**Do not begin by building all backend features immediately.**

The first assignment is Phase 0 only:

1. Check out `feat/frontend-complete`.
2. Read the six core documents listed at the top.
3. Run the existing install, lint, typecheck, test and build commands.
4. Audit the current Lambda, shared schemas, frontend providers and CDK stack.
5. Produce the traceability matrix and prioritised gap/issues list.
6. Report exact test evidence and blockers.
7. Wait for tech lead/product owner approval before starting dependent implementation.

### First progress report format

```text
Phase: 0 — Repository audit
Status: DONE / IN PROGRESS / BLOCKED

Baseline branch and commit:
Commands executed:
Tests passed:
Tests failed / not run:
Existing code that can be reused:
Missing or stubbed functionality:
Contract conflicts / product decisions:
Security risks:
Issues created:
Recommended next PR:
Blockers / owner:
```

**Success for the first assignment means the team knows exactly what exists, what is missing, what is safe to reuse and what must be built next — without breaking the existing frontend.**
