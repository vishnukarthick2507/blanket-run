# Architecture and Security Baseline

## System

Next.js → API Gateway HTTP API → Cognito JWT authorizer → Lambda → DynamoDB. Private S3 stores evidence uploads through short-lived presigned URLs. EventBridge runs scheduled reminders. SNS is an optional SMS adapter; in-app notifications are the dependable demo path. CloudWatch provides logs/metrics/alarms. AWS CDK provisions infrastructure.

Target region: `ap-south-1`. Amplify hosts only the frontend; CDK provisions backend resources.

## Workspace boundaries

- `apps/web`: Next.js UI and typed API client.
- `services/functions`: Lambda entry points, use cases, repositories, authorisation.
- `packages/shared`: Zod schemas, domain types, API contracts.
- `infra`: CDK stacks and least-privilege IAM.
- `docs`: decisions, runbooks, and contracts.

## Logical domain records

Users, Organisations, Donations, Inventory ledger entries, ShelterRequests, Allocations, DeliveryTasks, Notifications, AuditEvents. Choose DynamoDB keys and GSIs from documented access patterns before implementation. Tenant ownership must be explicit. Quantities are non-negative integers with a defined unit.

## Donation lifecycle

PENDING_VERIFICATION → RECEIVED → VERIFIED → AVAILABLE → PARTIALLY_ALLOCATED / FULLY_ALLOCATED → DELIVERED. Rejected, cancelled, returned, and failed states are explicit. Receipt and verification are separate facts. Validate transitions in domain logic and append audit events.

## Allocation invariants

- Define the inventory ledger formula and adjustment semantics before implementation.
- A reservation atomically checks available stock and records the allocation.
- Allocation writes are idempotent.
- Cancellation/expiry releases reservations through an audited transition.
- Never trust client-supplied quantities or organisation IDs without checking permissions and current state.

## Identity and access

Cognito authenticates identity. The API authorises each operation using verified claims plus server-side organisation membership and role records. Never trust role values in request bodies or frontend state. Roles: DONOR, NGO_ADMIN, CENTRE_STAFF, SHELTER_STAFF, VOLUNTEER, PLATFORM_ADMIN.

## Security baseline

Least-privilege IAM per function; private S3 with public access blocked and encryption enabled; short-lived presigned URLs; HTTPS; API throttling and size limits; Zod validation at external boundaries; secrets outside Git/frontend/logs; structured logs with correlation IDs and personal-data redaction; audit sensitive transitions; retention policy for personal/location data; separate local/staging/production environments; AWS Budgets and alarms before chargeable services.

## India SMS

Domestic SMS may require TRAI DLT entity, approved template, and sender registration. Confirm eligibility and route requirements before production use. Keep SNS behind an adapter. Until approved, use in-app notifications or clearly labelled simulated SMS.

## Decisions to finalise

DynamoDB table strategy and GSIs; organisation approval flow; donation pickup vs drop-off; privacy/retention periods; evidence-photo retention; notification preferences; matching weights; environment strategy and budget ceiling.
