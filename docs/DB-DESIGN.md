# DynamoDB Data Design

Status: Proposed design for review. Do not provision production resources from this document until the team approves it.

## 1. Design decisions

- Start with one DynamoDB table, `BlanketRun`, using explicit entity prefixes and access-pattern-driven keys.
- Use on-demand billing for the hackathon/development stage; review capacity and cost before production.
- Store quantities as integers in a single canonical unit per item type. MVP item types: `BLANKET` and `JACKET`.
- Store timestamps as ISO-8601 UTC strings.
- Every mutable entity has `version` and `updatedAt`; use conditional writes for state transitions.
- Treat GSIs as discovery/query indexes only. Never rely on GSI reads for concurrency or inventory correctness because GSI reads are eventually consistent.
- Keep an append-only audit/event record for important state changes.
- Avoid scans in request paths.

## 2. Table and key conventions

Table: `BlanketRun`

| Attribute                | Purpose                        |
| ------------------------ | ------------------------------ |
| `PK`                     | Partition key (string)         |
| `SK`                     | Sort key (string)              |
| `GSI1PK`, `GSI1SK`       | Primary list/query index       |
| `GSI2PK`, `GSI2SK`       | Secondary lookup index         |
| `entityType`             | Entity discriminator           |
| `version`                | Optimistic concurrency version |
| `createdAt`, `updatedAt` | UTC timestamps                 |

Use only the GSI attributes needed by a record; omit unused attributes.

### Core records

| Entity               | PK                                        | SK                             | Notes                                                                                                                                                                                                                                                  |
| -------------------- | ----------------------------------------- | ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| User profile         | `USER#<userId>`                           | `PROFILE`                      | Cognito subject is the stable user ID                                                                                                                                                                                                                  |
| Organisation         | `ORG#<orgId>`                             | `PROFILE`                      | Includes type and approval status                                                                                                                                                                                                                      |
| Membership           | `USER#<userId>`                           | `ORG#<orgId>`                  | Role, status (`ACTIVE`, `INVITED`, `SUSPENDED`, `REVOKED`), `centreId`/`shelterId` assignment, audit reason; GSI2 for org member lists                                                                                                                 |
| Donation             | `DONATION#<donationId>`                   | `META`                         | Donor, exactly one confirmed receiving `centreId`, optional `preferredCentreId`, item type, expected/received/verified/rejected quantities, condition, decision, status                                                                                |
| Donation event       | `DONATION#<donationId>`                   | `EVENT#<timestamp>#<eventId>`  | Append-only history: `SUBMITTED`, `RECEIVED`, `VERIFIED`, `AVAILABLE`, `REJECTED`, `ALLOCATED`, `DELIVERED`, `CANCELLED`                                                                                                                               |
| Centre stock balance | `CENTRE#<centreId>`                       | `STOCK#<itemType>#<condition>` | available, reserved, delivered quantities                                                                                                                                                                                                              |
| Stock ledger entry   | `STOCK#<centreId>#<itemType>#<condition>` | `ENTRY#<timestamp>#<entryId>`  | `RECEIPT`, `RESERVATION`, `RELEASE`, `DELIVERY`, `ADJUSTMENT`, `RETURN`, `WRITE_OFF`; each entry has a reference and note                                                                                                                              |
| Shelter request      | `REQUEST#<requestId>`                     | `META`                         | Shelter organisation, item type, quantity, urgency, status                                                                                                                                                                                             |
| Allocation           | `REQUEST#<requestId>`                     | `ALLOCATION#<allocationId>`    | Reserved quantity, source centre, status (`RESERVED`, `IN_TRANSIT`, `DELIVERED`, `RELEASED`), `taskId`                                                                                                                                                 |
| Delivery task        | `TASK#<taskId>`                           | `META`                         | Allocation, request, centre, shelter organisation, volunteer, expected/received/missing/damaged quantities, status, optional return verification fields (`returnVerifiedAt`, `returnUsableQuantity`, `returnDamagedQuantity`, `returnMissingQuantity`) |
| Task event           | `TASK#<taskId>`                           | `EVENT#<timestamp>#<eventId>`  | Append-only delivery status, receipt and `RETURN_VERIFIED` history                                                                                                                                                                                     |
| Audit event          | `AUDIT#<entityType>#<entityId>`           | `EVENT#<timestamp>#<eventId>`  | Actor, action, scope, outcome, correlation ID; GSI3 for global admin list                                                                                                                                                                              |
| Idempotency record   | `IDEMPOTENCY#<scope>#<key>`               | `RECORD`                       | Request hash, result reference, expiry                                                                                                                                                                                                                 |

## 3. Indexes

### GSI1 — status and time

Use for operational queues:

- Donations (platform-wide status queries): `GSI1PK=DONATION#STATUS#<status>`, `GSI1SK=<createdAt>#<donationId>`. Centre-specific queues use GSI3.
- Requests (centre review/allocation queue): `GSI1PK=REQUEST#STATUS#<status>`, `GSI1SK=<urgencyRank>#<createdAt>#<requestId>`. The centre queue queries each visible status partition (`SUBMITTED`, `UNDER_REVIEW`, `APPROVED`, `PARTIALLY_ALLOCATED`, `FULLY_ALLOCATED`) and merges results.
- Tasks: `GSI1PK=TASK#STATUS#<status>`, `GSI1SK=<createdAt>#<taskId>` (open-task discovery and platform-wide status queries).
- Organisations: `GSI1PK=ORG#STATUS#<approvalStatus>`, `GSI1SK=<createdAt>#<orgId>` (platform-admin review queue).

### GSI2 — organisation/user lookup

Use for the caller's own or organisation-owned records:

- Donor-owned donations: `GSI2PK=USER#<donorUserId>`, `GSI2SK=DONATION#<createdAt>#<donationId>`. This supports `GET /v1/donations` for a donor without a scan.
- Organisation-owned shelter requests: `GSI2PK=ORG#<shelterOrgId>`, `GSI2SK=REQUEST#<createdAt>#<requestId>`.
- Organisation memberships: `GSI2PK=ORG#<orgId>`, `GSI2SK=MEMBERSHIP#<createdAt>#<userId>` (for member management by org).
- Volunteer tasks: `GSI2PK=VOLUNTEER#<userId>`, `GSI2SK=<createdAt>#<taskId>` for the assigned-task history in time order. Status filtering can use a filter expression; if status-partitioned queries are required, add a separate index rather than changing the sort order.
- Shelter-owned tasks: `GSI2PK=ORG#<shelterOrgId>`, `GSI2SK=TASK#<status>#<createdAt>#<taskId>`. Each task must store `shelterOrgId` to support the shelter receipt queue (`AWAITING_RECEIPT_CONFIRMATION`).

### GSI3 — centre and platform operations

Use for centre-scoped queues and platform-admin lists:

- Centre donation queues: `GSI3PK=CENTRE#<centreId>#DONATION#<status>`, `GSI3SK=<createdAt>#<donationId>`. Each donation is assigned to exactly one receiving `centreId` at submission. A donor may send an optional `preferredCentreId`; the backend validates it against approved centres and confirms the single receiving centre. Donations are never split across centres in the MVP.
- Centre inventory ledger: `GSI3PK=CENTRE#<centreId>#LEDGER`, `GSI3SK=<createdAt>#<entryId>`. This lists all ledger entries for a centre; the base ledger key remains scoped by item type and condition.
- Platform audit list: `GSI3PK=AUDIT#ALL`, `GSI3SK=<createdAt>#<eventId>`. Entity-specific audit history uses the base table (`AUDIT#<entityType>#<entityId>`).
- Platform organisation list: `GSI3PK=ADMIN#ORGANISATIONS`, `GSI3SK=<createdAt>#<orgId>`.
- Platform user list: `GSI3PK=ADMIN#USERS`, `GSI3SK=<createdAt>#<userId>`.

GSI3 admin partitions have low cardinality. Review hot-partition limits and cost before production; consider required filters or composite keys if volume grows.

Do not overload an index with incompatible sort-order requirements. If a query needs a different sort order, document and add a separate index rather than scanning. An email lookup for member invites is not designed here; resolve it through Cognito or add an approved lookup index after security review.

## 4. Inventory invariants

For each centre + item type + condition:

- `availableQty >= 0`
- `reservedQty >= 0`
- `deliveredQty >= 0`
- `availableQty + reservedQty + deliveredQty` must reconcile to verified received quantity, adjusted only by audited write-offs/returns.
- `deliveredQty` counts items physically handed over, including damaged items recorded on a receipt. It is not allocatable stock. Request `fulfilledQuantity` counts usable delivered items (`receivedQuantity - damagedQuantity`).
- Missing quantity on a shelter receipt remains in `reservedQty` after receipt confirmation. It does not become available stock automatically. A centre reconciliation action is still required to release or write off missing items from a completed delivery; no endpoint or schema for that separate action exists yet.
- Stock on a `RETURNED` task stays in `reservedQty`. It must not move to `availableQty` until centre staff physically receive and verify the returned items through `POST /v1/tasks/{taskId}/return-verification` (`ReturnVerificationSchema`).
- Return verification reduces `reservedQty` by the task's expected quantity. Only `usableQuantity` moves to `availableQty` with a `RETURN` ledger entry. `damagedQuantity` and `missingQuantity` are removed from usable stock with audited `WRITE_OFF` ledger entries; notes are required when either is greater than zero. Damaged goods stay unusable. The task keeps status `RETURNED`, records `returnVerifiedAt` and the three verified quantities, and emits a `RETURN_VERIFIED` task event. The allocation becomes `RELEASED`; the request `allocatedQuantity` is reduced and its status recalculated.
- Only a physically received and verified donation may increase available stock, and only by its accepted verified quantity (`verifiedQuantity`) after the explicit `VERIFIED -> AVAILABLE` transition.
- Verification records `receivedQuantity`, `verifiedQuantity`, `rejectedQuantity`, `condition` and `decision`. `verifiedQuantity + rejectedQuantity` must equal `receivedQuantity`. Pending, rejected and damaged items never increase available stock.
- If a verified quantity is zero, no stock changes occur. Accepted and rejected quantities are stored separately, never merged.

Donation verification (`POST /v1/donations/{id}/verify`) must be one DynamoDB `TransactWriteItems` operation:

1. Conditionally update the donation from `RECEIVED` with the expected version and store accepted/rejected quantities, condition, decision and notes.
2. For `decision = ACCEPT`, set status to persisted `VERIFIED`. Do not change stock in this step.
3. Append the `VERIFIED` donation event and `DONATION_VERIFIED` audit event.
4. Store the idempotency result.

For `decision = REJECT`, set status to `REJECTED`, append the `REJECTED` event and audit, and do not touch stock.

Donation availability (`POST /v1/donations/{id}/availability`) is a separate transaction:

1. Conditionally update the donation from `VERIFIED` to `AVAILABLE` with the expected version.
2. Require `verifiedQuantity > 0` and `verifiedCondition` of `GOOD` or `USABLE` (never `DAMAGED`).
3. Increase the centre stock balance by `verifiedQuantity` and create the `RECEIPT` ledger entry.
4. Append the `AVAILABLE` donation event and `DONATION_AVAILABLE` audit event.
5. Store the idempotency result. A replay returns the current donation without adding stock again.

A reservation must be one DynamoDB `TransactWriteItems` operation:

1. Update stock balance with condition `availableQty >= requestedQty`, accepted condition (`GOOD` or `USABLE`; never `DAMAGED`) and expected version.
2. Create allocation record with a unique allocation ID and a condition that it does not already exist.
3. Create stock ledger reservation entry.
4. Update request allocation summary/status (`PARTIALLY_ALLOCATED` or `FULLY_ALLOCATED`) with expected version.
5. Create the linked `OPEN` delivery task in the same transaction. The frontend expects one task per allocation (`allocation.taskId`).
6. Write task event, audit event and idempotency result where transaction size permits.

If a transaction cannot fit all writes, use a deliberately designed outbox/workflow pattern; do not split the stock decrement and allocation creation into unsafe independent writes.

On shelter receipt confirmation, one transaction must conditionally complete the task from `AWAITING_RECEIPT_CONFIRMATION` with the expected version, update the task receipt fields, move the confirmed received quantity from `reservedQty` to `deliveredQty`, append the delivery ledger entry, mark the allocation `DELIVERED`, update request `fulfilledQuantity` by `receivedQuantity - damagedQuantity`, append the task event and audit event, and store the idempotency result. Mark the request `FULFILLED` only when every allocation is delivered and `fulfilledQuantity >= allocatedQuantity`.

Missing quantities are recorded on the receipt and stay reserved; they do not return to available stock automatically. Damaged quantities are recorded and included in the handover count but never become usable stock. Stock from a `RETURNED` task stays reserved; it returns to available stock only after centre staff physically receive and verify the returned items through the return-verification transaction above.

Allocation cancellation (`POST /v1/requests/{requestId}/allocations/{allocationId}/cancel`) and task cancellation (`POST /v1/tasks/{taskId}/cancel`) are allowed only before pickup, while the linked task is `OPEN` or `CLAIMED`. One transaction must conditionally mark the allocation `RELEASED`, move the reserved quantity back to `availableQty`, append a `RELEASE` ledger entry, mark the task `CANCELLED` with a task event, reduce the request `allocatedQuantity` and recalculate its status, append the audit event with the reason, and store the idempotency result. A replay returns the released allocation without releasing stock again. A second cancellation with a new key is a conflict. After pickup (`PICKED_UP`, `IN_TRANSIT`, `AWAITING_RECEIPT_CONFIRMATION`), cancellation is rejected with a conflict that directs the caller to the return workflow; stock cannot be released without physical return and centre verification.

## 5. State machines

### Donation

`PENDING_VERIFICATION -> RECEIVED -> VERIFIED -> AVAILABLE` for `ACCEPT` (full or partial acceptance).
`PENDING_VERIFICATION -> RECEIVED -> REJECTED` for `REJECT` (all received items rejected) or cancellation.
Terminal/exception states: `REJECTED`, `CANCELLED`.
`VERIFIED` is a persisted state before `AVAILABLE`. Verification stores `receivedQuantity`, `verifiedQuantity`, `rejectedQuantity`, `condition`, `decision` and `verifiedCondition`, and appends a `VERIFIED` event without changing stock. `VERIFIED -> AVAILABLE` is an explicit idempotent operation that appends an `AVAILABLE` event and posts the accepted good/usable quantity to stock with a `RECEIPT` ledger entry (for example 100 received, 85 verified, 15 rejected adds 85 when availability is posted). `REJECT` sets `REJECTED` and never touches stock.
A donation may be partially allocated at the stock-balance level; do not infer donation status solely from one allocation. Donations are assigned to exactly one receiving centre at submission and are not split across centres in the MVP.

### Shelter request

`SUBMITTED -> UNDER_REVIEW -> APPROVED -> PARTIALLY_ALLOCATED -> FULLY_ALLOCATED`
Other outcomes: `REJECTED`, `CANCELLED`, `FULFILLED` (after receipt confirmation).

### Delivery task

`OPEN -> CLAIMED -> PICKED_UP -> IN_TRANSIT -> AWAITING_RECEIPT_CONFIRMATION -> COMPLETED`
Exception outcomes: `CANCELLED`, `FAILED`, `RETURNED`.

- Only an active eligible volunteer can claim an `OPEN` task that has no existing active assignment; the backend validates account status, role, task status and existing assignment, and conditional writes prevent double claims. `CANCELLED` is reached through allocation or task cancellation before pickup, not through the volunteer status-update schema.
- Only the assigned volunteer can move a task to `PICKED_UP`, `IN_TRANSIT`, `AWAITING_RECEIPT_CONFIRMATION`, `FAILED` or `RETURNED`. `FAILED` and `RETURNED` require a note. `RETURNED` uses `TaskReturnSchema` (notes 3-500 characters) and records physical return to the centre. `FAILED` and `RETURNED` are allowed only from `CLAIMED`, `PICKED_UP` or `IN_TRANSIT`.
- Volunteers cannot set `COMPLETED`. Only authorised shelter staff at the destination approved shelter (or an audited platform admin override) can confirm receipt on a task in `AWAITING_RECEIPT_CONFIRMATION`, with `receivedQuantity`, `missingQuantity`, `damagedQuantity` and optional notes. `receivedQuantity + missingQuantity` must equal the task's expected quantity; `damagedQuantity` cannot exceed `receivedQuantity`.
- Confirming receipt moves the task to `COMPLETED` in the same transaction as the stock, allocation, request and event updates. Missing and damaged quantities are recorded and do not become available stock. Physically picked-up goods cannot return to available stock without physical return and centre verification.
- After the volunteer marks a task `RETURNED`, centre staff at the assigned centre (or platform admin) verify the physical return with `ReturnVerificationSchema`: `usableQuantity + damagedQuantity == receivedQuantity`, `receivedQuantity + missingQuantity == expectedQuantity`, and notes are required when missing or damaged quantity is greater than zero. The task records `returnVerifiedAt` and the verified quantities and emits `RETURN_VERIFIED`; a second verification is rejected. Stock accounting follows the return-verification transaction above. Cancellation after pickup is rejected and must use this workflow.
- Each task stores its events under `TASK#<taskId>/EVENT#<timestamp>#<eventId>` so the proposed task-detail endpoint can return history.

### Allocation and task cancellation

Before pickup, an allocation or its task can be cancelled by centre staff assigned to the allocation's centre (or platform admin). Cancellation is allowed only while the task is `OPEN` or `CLAIMED` and the allocation is not already `RELEASED`. Stock is released exactly once with a `RELEASE` ledger entry. After pickup, cancellation is rejected with a conflict that directs the caller to the return workflow.

Every transition checks actor permission, current status and version.

## 6. Query patterns to support

| API operation                                                        | Access pattern                                                                                                                                                                                                                                                                                                                      |
| -------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET/PATCH /v1/me`                                                   | Query `PK=USER#<userId>` for profile and membership rows.                                                                                                                                                                                                                                                                           |
| `GET /v1/organisations/{orgId}`                                      | GetItem `ORG#<orgId> / PROFILE`.                                                                                                                                                                                                                                                                                                    |
| `POST /v1/organisations`                                             | PutItem with condition that the new org ID does not exist; `approvalStatus=PENDING`.                                                                                                                                                                                                                                                |
| `GET /v1/admin/organisations`                                        | GSI3 `ADMIN#ORGANISATIONS` by time; review queue uses GSI1 `ORG#STATUS#<approvalStatus>`.                                                                                                                                                                                                                                           |
| `POST /v1/organisations/{orgId}/members`                             | Get org; resolve invite email (open: Cognito lookup or approved email index); list org members through GSI2 `ORG#<orgId>`; write membership with GSI2 attributes.                                                                                                                                                                   |
| `GET /v1/donations` (donor)                                          | GSI2 `USER#<userId>` with SK prefix `DONATION#`.                                                                                                                                                                                                                                                                                    |
| `GET /v1/donations` (centre queue)                                   | GSI3 `CENTRE#<centreId>#DONATION#<status>` for `PENDING_VERIFICATION`, `RECEIVED` or accepted statuses. Requires `centreId` on every donation; the assignment rule at pledge time is still open.                                                                                                                                    |
| `GET /v1/donations` (platform status filter)                         | GSI1 `DONATION#STATUS#<status>`.                                                                                                                                                                                                                                                                                                    |
| `POST /v1/donations`                                                 | PutItem with a unique donation ID; set donor partition and receiving-centre keys. No stock write.                                                                                                                                                                                                                                   |
| `GET /v1/donations/{donationId}`                                     | GetItem donation; Query `PK=DONATION#<id>` and SK `begins_with EVENT#` for history.                                                                                                                                                                                                                                                 |
| `POST /v1/donations/{id}/receive`                                    | GetItem then conditional update from `PENDING_VERIFICATION`; append donation event/audit.                                                                                                                                                                                                                                           |
| `POST /v1/donations/{id}/verify`                                     | Transaction: conditional donation update to `VERIFIED` or `REJECTED`, event, audit, idempotency. No stock change.                                                                                                                                                                                                                   |
| `POST /v1/donations/{id}/availability`                               | Transaction: conditional update `VERIFIED -> AVAILABLE`, stock increment and `RECEIPT` ledger entry, `AVAILABLE` event/audit, idempotency.                                                                                                                                                                                          |
| `GET /v1/centres/{centreId}/inventory`                               | Query `PK=CENTRE#<centreId>` with SK prefix `STOCK#`.                                                                                                                                                                                                                                                                               |
| `GET /v1/centres/{centreId}/inventory/ledger` (proposed)             | GSI3 `CENTRE#<centreId>#LEDGER` sorted by time.                                                                                                                                                                                                                                                                                     |
| `POST/GET /v1/requests`                                              | PutItem request; shelter staff list via GSI2 `ORG#<shelterOrgId>` with SK prefix `REQUEST#`; centre staff query GSI1 status partitions and merge. A platform-admin global list without a status filter has no access pattern yet; require status or add an index.                                                                   |
| `GET /v1/requests/{requestId}`                                       | GetItem request; Query `PK=REQUEST#<requestId>` with SK prefix `ALLOCATION#`.                                                                                                                                                                                                                                                       |
| `POST /v1/requests/{id}/approve`                                     | Conditional update from `SUBMITTED`/`UNDER_REVIEW`; audit.                                                                                                                                                                                                                                                                          |
| `POST /v1/requests/{id}/allocations`                                 | Transaction: stock update, allocation, task, ledger, request summary, task event, audit, idempotency. `AllocationCreateSchema` rejects `DAMAGED`.                                                                                                                                                                                   |
| `POST /v1/requests/{requestId}/allocations/{allocationId}/cancel`    | Transaction: conditional allocation `RELEASED`, reserved-to-available stock release, `RELEASE` ledger entry, task `CANCELLED`, request summary/status, task event, audit with reason, idempotency. Allowed only before pickup; duplicate release is a conflict.                                                                     |
| `POST /v1/tasks/{taskId}/cancel`                                     | Same release transaction as allocation cancellation, looked up through the task's allocation. Allowed only before pickup; after pickup returns conflict and requires return verification.                                                                                                                                           |
| `GET /v1/tasks?scope=open`                                           | GSI1 `TASK#STATUS#OPEN`; redact shelter details before response.                                                                                                                                                                                                                                                                    |
| `GET /v1/tasks?scope=assigned`                                       | GSI2 `VOLUNTEER#<userId>` sorted by `createdAt`; includes completed, failed and returned outcomes.                                                                                                                                                                                                                                  |
| `GET /v1/tasks?scope=awaiting_receipt` (proposed)                    | GSI2 `ORG#<shelterOrgId>` with SK prefix `TASK#AWAITING_RECEIPT_CONFIRMATION#`.                                                                                                                                                                                                                                                     |
| `GET /v1/tasks/{taskId}` (proposed)                                  | GetItem task; Query `PK=TASK#<taskId>` with SK prefix `EVENT#`.                                                                                                                                                                                                                                                                     |
| `POST /v1/tasks/{id}/claim`                                          | Conditional update from `OPEN` with no volunteer; set volunteer ID/name, GSI2 key, event and audit.                                                                                                                                                                                                                                 |
| `POST /v1/tasks/{id}/status`                                         | Conditional update of task and allocation; append task event and audit. No stock change on `FAILED`/`RETURNED`; `RETURNED` requires notes (`TaskReturnSchema`).                                                                                                                                                                     |
| `POST /v1/tasks/{id}/return-verification`                            | Transaction: conditional task from `RETURNED` with no `returnVerifiedAt`, reduce reserved by expected quantity, add usable to available with `RETURN` ledger, write off damaged/missing with `WRITE_OFF` ledger entries and notes, allocation `RELEASED`, request summary/status, `RETURN_VERIFIED` task event, audit, idempotency. |
| `POST /v1/tasks/{id}/receipt`                                        | Transaction: conditional task completion, stock reserved-to-delivered update, allocation delivered, request fulfilled summary, ledger, task event, audit, idempotency.                                                                                                                                                              |
| `GET /v1/admin/organisations/{orgId}/memberships`                    | GSI2 `ORG#<orgId>` with SK prefix `MEMBERSHIP#`; platform admin only.                                                                                                                                                                                                                                                               |
| `POST /v1/admin/organisations/{orgId}/memberships`                   | Platform admin assigns initial authorised staff after organisation approval; update/create membership with role and centre/shelter scope; audit `MEMBERSHIP_ASSIGNED` with reason and idempotency.                                                                                                                                  |
| `POST /v1/admin/organisations/{orgId}/memberships/{userId}/activate` | Platform admin activates an invited/suspended membership on an approved organisation; audit `MEMBERSHIP_ACTIVATED` with reason and idempotency.                                                                                                                                                                                     |
| `PATCH /v1/admin/organisations/{orgId}/memberships/{userId}`         | Platform admin changes role/assignment; audit `MEMBERSHIP_UPDATED` with reason and idempotency.                                                                                                                                                                                                                                     |
| `POST /v1/admin/organisations/{orgId}/memberships/{userId}/revoke`   | Platform admin revokes membership and clears scope assignments; audit `MEMBERSHIP_REVOKED` with reason and idempotency.                                                                                                                                                                                                             |
| `GET /v1/admin/users` (proposed)                                     | GSI3 `ADMIN#USERS` sorted by time.                                                                                                                                                                                                                                                                                                  |
| `GET /v1/admin/audit-events`                                         | Entity history uses base table `AUDIT#<entityType>#<entityId>`; global admin search uses GSI3 `AUDIT#ALL`. The current endpoint/query accepts `entityType` and `action` but not `entityId`; add `entityId` or document that entity history is not exposed.                                                                          |

Unresolved access patterns: member email lookup, platform-admin request list without status, contact message storage, notifications, and reconciliation of missing items after shelter receipt confirmation. Before implementation, map every endpoint to a key or index query. Add indexes only for demonstrated access patterns; do not use scans in request paths.

## 7. Data and security rules

- Cognito `sub` is the user identity; never trust a user ID supplied in the request body as the caller identity.
- Organisation membership and approval are checked in the backend for every organisation-scoped operation.
- Do not expose internal cost, stock adjustment notes or personal data in public responses.
- Use least-privilege Lambda roles; separate runtime roles where useful.
- S3 objects remain private. Uploads use short-lived presigned URLs and server-validated object keys/content types/size.
- Use TTL only for ephemeral idempotency records or temporary data, never for audit/ledger records.
- Set retention and deletion policies deliberately; do not TTL operational or financial/audit history by default.

## 8. Open decisions before implementation

Resolved MVP decisions:

- Donations are assigned to exactly one receiving centre at submission; a donor may request a preferred centre, which the backend validates and confirms. No multi-centre splitting in the MVP.
- `VERIFIED` is a persisted donation state before `AVAILABLE`; availability is an explicit transition with its own event and stock posting.
- Returned goods stay reserved until the centre physically receives and verifies them; only verified usable quantities return to available stock, missing/damaged quantities need audited write-offs, and damaged goods stay unusable.
- Allocation and task cancellation are allowed only before pickup and release reserved stock exactly once; after pickup, the return workflow and centre verification are required.
- Volunteer eligibility requires an active `VOLUNTEER` account, no existing active assignment for the same task, and backend task eligibility validation.
- `NGO_ADMIN` has no automatic centre verification, inventory adjustment or allocation permissions.
- Platform admin approves organisations and assigns or activates initial authorised staff; approval alone does not activate memberships; membership changes and revocations are audited.

Remaining open decisions:

- Whether a centre can hold multiple quality grades beyond `GOOD`, `USABLE`, `DAMAGED`.
- Whether one request can be fulfilled from multiple centres (recommended: yes, with separate allocations).
- How to reconcile missing items that stay reserved after a shelter receipt confirmation; no separate reconciliation endpoint or schema exists yet.
- Task reassignment and request cancellation/rejection rules, including who may perform them and their audit reasons.
- Whether model items count uses received, usable, or both; current mock includes damaged items in `deliveredQty` and counts usable items in request `fulfilledQuantity`.
- Whether an email lookup index is created for member invites, or Cognito Admin API is used.
- How platform-admin audit/organisation/user lists are indexed or filtered at production scale.
- Whether delivery proof is mandatory or optional for each task.
- Notification storage and delivery design (the PRD lists in-app notifications, but no data model or API exists).
- Final GSI projections and item size limits after API query review.

## 9. Required tests

- Cannot reserve more than available quantity.
- Concurrent reservations never make stock negative or oversubscribe inventory.
- Replaying the same idempotency key does not duplicate a donation, allocation, receipt or organisation submission.
- Rejected/unverified donations do not affect stock.
- A cancelled allocation or task before pickup releases stock at most once; a duplicate cancellation is a conflict; cancellation after pickup is rejected and directs to the return workflow.
- A returned task keeps stock reserved until centre verification; usable returned quantity becomes available and damaged/missing quantities are written off with notes.
- A donation stays `VERIFIED` without stock until availability is posted; rejected/damaged/zero verified donations never add stock.
- A second availability posting or return verification does not duplicate stock changes.
- An inactive volunteer cannot claim a task; a volunteer cannot claim an already claimed task, and only the assigned volunteer can advance it.
- Approval of an organisation alone does not activate an invited membership; only platform admin assignment/activation does, and updates/revocations are audited.
- `NGO_ADMIN` cannot verify donations, adjust inventory, allocate stock, cancel allocations or verify returns.
- A volunteer cannot mark a task `COMPLETED`; shelter receipt confirmation does that.
- Verification totals must add up (100 received, 85 verified, 15 rejected adds 85 stock); zero verified adds nothing; damaged goods never become available.
- A short receipt records missing and damaged quantities without returning stock to available automatically.
- A receipt cannot exceed the expected quantity or report damaged above received quantity.
- Cross-organisation reads/writes are denied, including donor-to-donor and shelter-to-shelter access.
- Centre staff cannot read another centre's queue or inventory.
- Open tasks hide private shelter details from unassigned volunteers.
- Unapproved organisations and unassigned memberships cannot perform operational actions.
