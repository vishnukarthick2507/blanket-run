# Frontend Integration Notes

This document describes the Next.js frontend in `apps/web` for the backend and AWS teammates.

## Configuration

| Variable                   | Purpose                                                                 |
| -------------------------- | ----------------------------------------------------------------------- |
| `NEXT_PUBLIC_DATA_SOURCE`  | `mock` (default) uses labelled development demo data. `api` uses HTTP.  |
| `NEXT_PUBLIC_API_BASE_URL` | Base URL of the `/v1` API Gateway stage. Never hardcoded in the source. |

Mock data and API responses are never mixed. They sit behind one `DataProvider` interface in `apps/web/src/lib/data/provider.ts`.

## Layers

- `src/lib/api/client.ts` — typed fetch client: bearer token, `Idempotency-Key`, `{ data, meta }` envelope, `ApiError` with error codes and field details.
- `src/lib/api/endpoints.ts` — documented `/v1` endpoints only.
- `src/lib/api/proposed-endpoints.ts` — endpoints that need backend approval. The HTTP provider never calls them; it returns `NOT_IMPLEMENTED` with the proposal text.
- `src/lib/data/http-provider.ts` — `DataProvider` backed by the documented API.
- `src/lib/data/mock/` — development mock provider with fictional demo data and the business rules applied in memory.
- `src/lib/auth/` — session storage, demo accounts, and the client auth context. Frontend role checks only control navigation; backend authorisation remains authoritative.
- `src/lib/domain/` — status labels and business-rule validation kept outside presentation components.

## Endpoints connected (documented in `docs/API-CONTRACT.md`)

| Method | Path                                   | Frontend use                                              |
| ------ | -------------------------------------- | --------------------------------------------------------- |
| GET    | `/v1/me`                               | Current profile and memberships                           |
| PATCH  | `/v1/me`                               | Profile update helper in the API client                   |
| POST   | `/v1/organisations`                    | Organisation registration from the sign-up page           |
| GET    | `/v1/organisations/{orgId}`            | API client helper                                         |
| POST   | `/v1/organisations/{orgId}/members`    | API client helper                                         |
| GET    | `/v1/donations`                        | Donor lists, centre receive/verify queues                 |
| POST   | `/v1/donations`                        | Donor pledge submission                                   |
| GET    | `/v1/donations/{donationId}`           | Donation details and tracking (`events` assumed)          |
| POST   | `/v1/donations/{donationId}/receive`   | Centre physical receipt                                   |
| POST   | `/v1/donations/{donationId}/verify`    | Centre verification                                       |
| GET    | `/v1/centres/{centreId}/inventory`     | Inventory balances                                        |
| GET    | `/v1/requests`                         | Shelter request lists, centre allocation queue            |
| POST   | `/v1/requests`                         | Create shelter request                                    |
| GET    | `/v1/requests/{requestId}`             | Request details and allocations                           |
| POST   | `/v1/requests/{requestId}/approve`     | Centre overview request approval                          |
| POST   | `/v1/requests/{requestId}/allocations` | Reserve stock against an approved request                 |
| GET    | `/v1/tasks`                            | Open tasks and assigned tasks                             |
| POST   | `/v1/tasks/{taskId}/claim`             | Volunteer claim                                           |
| POST   | `/v1/tasks/{taskId}/status`            | Pickup, in-transit and handover updates                   |
| POST   | `/v1/tasks/{taskId}/receipt`           | Shelter receipt confirmation (received, missing, damaged) |
| POST   | `/v1/uploads/presign`                  | API client helper only (no UI yet)                        |
| GET    | `/v1/admin/audit-events`               | Admin audit history                                       |

## Proposed endpoints (await backend approval)

These are listed in `apps/web/src/lib/api/proposed-endpoints.ts`. In API mode the matching pages show a clear message instead of inventing a response.

| Method | Path                                           | Frontend use                               |
| ------ | ---------------------------------------------- | ------------------------------------------ |
| GET    | `/v1/admin/organisations`                      | Admin organisation list                    |
| POST   | `/v1/admin/organisations/{orgId}/review`       | Approve or reject an organisation          |
| GET    | `/v1/admin/users`                              | Admin user and membership list             |
| GET    | `/v1/centres/{centreId}/inventory/ledger`      | Inventory ledger page                      |
| POST   | `/v1/centres/{centreId}/inventory/adjustments` | Audited manual stock adjustment            |
| GET    | `/v1/tasks/{taskId}`                           | Task detail pages                          |
| GET    | `/v1/tasks?scope=awaiting_receipt`             | Shelter receipt queue and overview counter |
| POST   | `/v1/contact`                                  | Public contact form                        |
| —      | Amazon Cognito Hosted UI / Amplify Auth        | Sign-in and registration                   |

Contract details the backend team should confirm:

- `GET /v1/donations/{donationId}` should include the donation event history (`events`) for the tracking timeline, or a separate history endpoint should be agreed.
- Query parameter names used by the frontend: `scope`, `status`, `centreId`, `pageSize`, `nextToken` for donations; `status`, `pageSize`, `nextToken` for requests; `scope` (`open`, `assigned`, `awaiting_receipt`), `pageSize`, `nextToken` for tasks; `entityType`, `action`, `pageSize`, `nextToken` for audit events.
- Shelter requests should include their `allocations` array in list and detail responses, and an `allocatedQuantity` / `fulfilledQuantity` summary.
- The centre overview expects `GET /v1/requests` to return requests awaiting review (`SUBMITTED` / `UNDER_REVIEW`) as well as approved requests, with private shelter notes removed for centre staff.
- `GET /v1/tasks?scope=assigned` should return the volunteer's tasks in all assigned outcomes (including `COMPLETED`, `FAILED` and `RETURNED`) so history stays visible. Open tasks must omit private shelter details for unassigned volunteers.
- `GET /v1/tasks?scope=awaiting_receipt` is a proposed filter used by the shelter receipt queue; the backend team should confirm it or expose an equivalent query.

## Mock data

- Demo accounts (login page lists them): donor, centre staff, shelter staff, volunteer, platform admin. Password: `warmth2026`.
- Demo organisations, users and records use names prefixed `Demo` and are fictional sample data, not real partners.
- The mock provider applies the main rules in memory:
  - A pledge never adds stock. Verification splits accepted and rejected quantities; only accepted, non-damaged verified stock becomes available (zero verified adds nothing).
  - Allocation checks available stock and prevents duplicate allocation through idempotency keys; stock cannot go negative.
  - Tasks use `OPEN -> CLAIMED -> PICKED_UP -> IN_TRANSIT -> AWAITING_RECEIPT_CONFIRMATION -> COMPLETED`. Only volunteers can claim, only the assigned volunteer can progress a task, and volunteers cannot set `COMPLETED`.
  - Only shelter staff at the destination shelter (or admins) confirm receipt. Receipt records received, missing and damaged quantities. A short receipt reduces reserved stock and records delivered receipts; missing and damaged items never return to available stock automatically. A `RETURNED` task keeps its stock reserved.
  - Requests are fulfilled only when every allocation is delivered and the fulfilled quantity covers the approved request.
  - Open tasks hide shelter details from unassigned volunteers; centre staff do not see private shelter notes.
  - Unapproved organisations and organisations outside a staff member's scope cannot be operated on; `NGO_ADMIN` does not automatically get centre verification or inventory rights.
- Mock state resets on page reload.
- Public registration in mock mode stores a pending organisation application only; it does not create an account, approve the organisation, or grant privileges. In API mode registration shows that Cognito is not connected and sends nothing.

## Known gaps

- Cognito sign-in and account creation are not part of the `/v1` contract. In API mode the login page explains this. A Cognito integration must set the session object stored under `blanket-run.session` in local storage, or replace `src/lib/auth/AuthContext.tsx` with the chosen Cognito library.
- Missing and damaged receipt quantities stay non-available (missing items remain in reserved stock in the mock). There is no physical-return verification endpoint or UI yet, so returned goods cannot be returned to available stock from the frontend. The backend team must define the reconciliation and verification workflow.
- Manual inventory adjustments, inventory ledger, admin organisation review, admin user lists, task details, the awaiting-receipt task filter and the public contact endpoint are proposed endpoints. In API mode the related pages show a clear `NOT_IMPLEMENTED` message instead of pretending to save.
- No photo or evidence upload UI is built. `POST /v1/uploads/presign` is available in the API client.
- Notification preferences and in-app notifications are not built.
- The repository has no Playwright/browser test suite. Layout and interaction checks are limited to typecheck, unit/component tests and production build.
