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

| Entity               | PK                                        | SK                             | Notes                                               |
| -------------------- | ----------------------------------------- | ------------------------------ | --------------------------------------------------- |
| User profile         | `USER#<userId>`                           | `PROFILE`                      | Cognito subject is the stable user ID               |
| Organisation         | `ORG#<orgId>`                             | `PROFILE`                      | Includes type and approval status                   |
| Membership           | `USER#<userId>`                           | `ORG#<orgId>`                  | Role and membership status                          |
| Donation             | `DONATION#<donationId>`                   | `META`                         | Donor, item type, expected quantity, status         |
| Donation event       | `DONATION#<donationId>`                   | `EVENT#<timestamp>#<eventId>`  | Append-only history                                 |
| Centre stock balance | `CENTRE#<centreId>`                       | `STOCK#<itemType>#<condition>` | available, reserved, delivered quantities           |
| Stock ledger entry   | `STOCK#<centreId>#<itemType>#<condition>` | `ENTRY#<timestamp>#<entryId>`  | Receipt, reservation, release, delivery, adjustment |
| Shelter request      | `REQUEST#<requestId>`                     | `META`                         | Shelter, item type, quantity, urgency, status       |
| Allocation           | `REQUEST#<requestId>`                     | `ALLOCATION#<allocationId>`    | Reserved quantity and source centre                 |
| Delivery task        | `TASK#<taskId>`                           | `META`                         | Allocation, volunteer, delivery status              |
| Audit event          | `AUDIT#<entityType>#<entityId>`           | `EVENT#<timestamp>#<eventId>`  | Actor, action, result, correlation ID               |
| Idempotency record   | `IDEMPOTENCY#<scope>#<key>`               | `RECORD`                       | Request hash, result reference, expiry              |

## 3. Indexes

### GSI1 — status and time

Use for operational queues:

- Donations: `GSI1PK=DONATION#STATUS#<status>`, `GSI1SK=<createdAt>#<donationId>`
- Requests: `GSI1PK=REQUEST#STATUS#<status>`, `GSI1SK=<urgencyRank>#<createdAt>#<requestId>`
- Tasks: `GSI1PK=TASK#STATUS#<status>`, `GSI1SK=<createdAt>#<taskId>`

### GSI2 — organisation/user lookup

Use only where needed:

- Organisation-owned records: `GSI2PK=ORG#<orgId>`, `GSI2SK=<entityType>#<createdAt>#<entityId>`
- Volunteer tasks: `GSI2PK=VOLUNTEER#<userId>`, `GSI2SK=<status>#<createdAt>#<taskId>`

Do not overload an index with incompatible sort-order requirements. If a query needs a different sort order, document and add a separate index rather than scanning.

## 4. Inventory invariants

For each centre + item type + condition:

- `availableQty >= 0`
- `reservedQty >= 0`
- `deliveredQty >= 0`
- `availableQty + reservedQty + deliveredQty` must reconcile to verified received quantity, adjusted only by audited write-offs/returns.
- Only a physically received and verified donation may increase available stock.
- Rejected or pending donations never increase stock.

A reservation must be one DynamoDB `TransactWriteItems` operation:

1. Update stock balance with condition `availableQty >= requestedQty` and expected version.
2. Create allocation record with a unique allocation ID and a condition that it does not already exist.
3. Create stock ledger reservation entry.
4. Update request allocation summary/status with expected version.
5. Write an audit event and idempotency result where transaction size permits.

If a transaction cannot fit all writes, use a deliberately designed outbox/workflow pattern; do not split the stock decrement and allocation creation into unsafe independent writes.

On delivery confirmation, conditionally move the quantity from reserved to delivered and record the ledger/audit event in a transaction. On cancellation before dispatch, release reserved stock exactly once.

## 5. State machines

### Donation

`PENDING_VERIFICATION -> RECEIVED -> VERIFIED -> AVAILABLE`
Terminal/exception states: `REJECTED`, `CANCELLED`.
A donation may be partially allocated at the stock-balance level; do not infer donation status solely from one allocation.

### Shelter request

`SUBMITTED -> UNDER_REVIEW -> APPROVED -> PARTIALLY_ALLOCATED -> FULLY_ALLOCATED`
Other outcomes: `REJECTED`, `CANCELLED`, `FULFILLED` (after receipt confirmation).

### Delivery task

`OPEN -> CLAIMED -> PICKED_UP -> IN_TRANSIT -> DELIVERED`
Exception outcomes: `CANCELLED`, `FAILED`, `RETURNED`.
Every transition checks actor permission, current status and version.

## 6. Query patterns to support

1. Get user profile and memberships.
2. Get an organisation and its approved status.
3. Get donations for a donor; list donations in a centre queue by status.
4. Get a donation and its event history.
5. Get a centre's stock balance by item type and condition.
6. List available stock for a centre.
7. List shelter requests by status/urgency.
8. Get a request and its allocations.
9. List open delivery tasks.
10. List tasks assigned to a volunteer.
11. Get task details and delivery history.
12. List audit events for a specific entity.

Before implementation, map every API endpoint to one of these key/index queries. Add a new index only for a demonstrated access pattern.

## 7. Data and security rules

- Cognito `sub` is the user identity; never trust a user ID supplied in the request body as the caller identity.
- Organisation membership and approval are checked in the backend for every organisation-scoped operation.
- Do not expose internal cost, stock adjustment notes or personal data in public responses.
- Use least-privilege Lambda roles; separate runtime roles where useful.
- S3 objects remain private. Uploads use short-lived presigned URLs and server-validated object keys/content types/size.
- Use TTL only for ephemeral idempotency records or temporary data, never for audit/ledger records.
- Set retention and deletion policies deliberately; do not TTL operational or financial/audit history by default.

## 8. Open decisions before implementation

- Whether a centre can hold multiple quality grades beyond `GOOD`, `USABLE`, `DAMAGED`.
- Whether donations can be split across centres in the MVP.
- Whether one request can be fulfilled from multiple centres (recommended: yes, with separate allocations).
- Whether delivery proof is mandatory or optional for each task.
- Final GSI projections and item size limits after API query review.

## 9. Required tests

- Cannot reserve more than available quantity.
- Concurrent reservations never make stock negative or oversubscribe inventory.
- Replaying the same idempotency key does not duplicate a donation, allocation or delivery confirmation.
- Rejected/unverified donations do not affect stock.
- A cancelled allocation releases stock at most once.
- A volunteer cannot claim an already claimed task.
- Cross-organisation reads/writes are denied.
