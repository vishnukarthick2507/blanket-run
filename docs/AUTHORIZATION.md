# Authorization and Access Control

Status: Proposed policy for review. Backend enforcement is mandatory; frontend route guards and hidden buttons are not security controls. No backend authorisation layer is implemented yet.

## 1. Identity and organisation model

- Amazon Cognito User Pool authenticates users.
- Cognito `sub` is the immutable caller identifier.
- Application profile and organisation memberships live in DynamoDB.
- A user may have more than one organisation membership, each with its own role, status (`ACTIVE`, `INVITED`, `SUSPENDED`, `REVOKED`) and optional `centreId` or `shelterId` assignment.
- Organisation types are `COLLECTION_CENTRE`, `SHELTER` and `NGO`. Organisation approval (`PENDING`, `APPROVED`, `REJECTED`) is a separate workflow from account registration.
- `PLATFORM_ADMIN` approves organisations and assigns or activates initial authorised staff. Organisation approval alone does not activate an invited or arbitrary membership. Membership changes and revocations are auditable.
- Public registration may collect an intended role and organisation name as user intent. It must never activate a privileged role, accept an approval flag, membership status, centre/shelter assignment, verified flag or `PLATFORM_ADMIN` flag from public input.
- Public organisation submission creates only a `PENDING` organisation. It creates no membership and grants no access.
- Platform administrator assignment is an operator-controlled process, never self-service.

## 2. Roles

| Role           | Scope                                                   | Purpose                                                                                                              |
| -------------- | ------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| DONOR          | Self                                                    | Create and track own donations                                                                                       |
| NGO_ADMIN      | Approved organisation                                   | Manage own organisation profile and approved member administration. No automatic centre operational rights           |
| CENTRE_STAFF   | Approved collection centre with assigned `centreId`     | Receive/verify donations, manage inventory, review requests and allocate stock for the assigned centre               |
| SHELTER_STAFF  | Approved shelter organisation with assigned `shelterId` | Create/track own shelter requests and confirm receipt of own deliveries                                              |
| VOLUNTEER      | Self / assigned tasks                                   | Discover eligible open tasks, claim one task and update only owned assignments                                       |
| PLATFORM_ADMIN | Platform-wide                                           | Approve organisations, manage memberships and assignments, review audit events and perform defined audited overrides |

A role is effective only when its membership status is `ACTIVE` and the organisation is approved where required. For `CENTRE_STAFF`, the membership must also have an assigned centre that belongs to an approved collection centre. For `SHELTER_STAFF`, the membership must point to an approved shelter. The mock models `ACTIVE`, `INVITED` and `REVOKED`; backend enforcement must also cover `SUSPENDED`.

`NGO_ADMIN` must not automatically receive centre verification, inventory adjustment, allocation, return verification, request approval or receipt privileges. The earlier "if granted" permissions are not part of v1 because no membership permission flags exist. Any future explicit permission grant needs a design, storage field and audit rule.

## 3. Permission matrix

Legend: Own = own resource; Assigned = explicitly assigned centre/shelter/organisation; Global = platform scope; — = denied by default. This matrix is the v1 MVP baseline.

| Action                                                                   | Donor | NGO Admin                                                | Centre Staff                                                   | Shelter Staff                                                    | Volunteer                 | Platform Admin              |
| ------------------------------------------------------------------------ | ----- | -------------------------------------------------------- | -------------------------------------------------------------- | ---------------------------------------------------------------- | ------------------------- | --------------------------- |
| Read/update own profile                                                  | Own   | Own                                                      | Own                                                            | Own                                                              | Own                       | Own                         |
| Create donation pledge                                                   | Yes   | —                                                        | —                                                              | —                                                                | —                         | — (no impersonation in v1)  |
| Read donation                                                            | Own   | —                                                        | Assigned centre                                                | —                                                                | —                         | Global                      |
| Receive/verify donation                                                  | —     | —                                                        | Assigned approved centre                                       | —                                                                | —                         | Global, audited with reason |
| Make verified donation available                                         | —     | —                                                        | Assigned approved centre                                       | —                                                                | —                         | Global, audited with reason |
| Read centre inventory                                                    | —     | —                                                        | Assigned centre                                                | — (no summary endpoint in v1)                                    | —                         | Global                      |
| Adjust inventory                                                         | —     | —                                                        | Assigned centre, audited with reason                           | —                                                                | —                         | Global, audited with reason |
| Create shelter request                                                   | —     | —                                                        | —                                                              | Own approved shelter                                             | —                         | — (no exception in v1)      |
| Read shelter request                                                     | —     | —                                                        | Assigned review/fulfilment scope; private shelter notes hidden | Own shelter                                                      | — (no request endpoint)   | Global                      |
| Approve shelter request                                                  | —     | —                                                        | Approved centre staff; must not be the requester               | —                                                                | —                         | Global, audited             |
| Allocate stock                                                           | —     | —                                                        | Assigned centre                                                | —                                                                | —                         | Global, audited             |
| Cancel allocation/task before pickup                                     | —     | —                                                        | Assigned centre, before pickup only                            | —                                                                | —                         | Global, audited with reason |
| Verify physically returned goods                                         | —     | —                                                        | Assigned approved centre; task `RETURNED`, not yet verified    | —                                                                | —                         | Global, audited with reason |
| Discover open tasks                                                      | —     | —                                                        | —                                                              | —                                                                | Active eligible volunteer | Global read-only            |
| Claim delivery task                                                      | —     | —                                                        | —                                                              | —                                                                | Open eligible task        | — (no override in v1)       |
| Update claimed task                                                      | —     | —                                                        | —                                                              | —                                                                | Assigned volunteer        | — (no override in v1)       |
| Confirm shelter receipt                                                  | —     | —                                                        | —                                                              | Own destination shelter, only in `AWAITING_RECEIPT_CONFIRMATION` | —                         | Global, audited with reason |
| Manage org members                                                       | —     | — (platform admin only in v1; future manager rules open) | —                                                              | —                                                                | —                         | Global, audited with reason |
| Approve organisations                                                    | —     | —                                                        | —                                                              | —                                                                | —                         | Global                      |
| Assign/activate/update/revoke memberships and centre/shelter assignments | —     | —                                                        | —                                                              | —                                                                | —                         | Global, audited with reason |
| Read audit events                                                        | —     | —                                                        | —                                                              | —                                                                | —                         | Global (v1 only)            |

All unspecified actions are denied. Scoped audit access for non-admin roles is not in v1; it needs a separate endpoint and policy.

## 4. Organisation approval and membership rules

- Only `PLATFORM_ADMIN` may approve or reject an organisation. A review requires a decision and reason (`OrganisationReviewSchema`).
- An organisation in `PENDING` or `REJECTED` status cannot create requests, receive or verify donations, post availability, hold or allocate stock, confirm receipts or exercise member-management rights. Public submission never changes approval status.
- Approving an organisation does not automatically activate memberships or assign a centre/shelter. Those are separate platform-admin actions. An `INVITED` membership stays inactive after organisation approval until a platform admin assigns or activates it with a reason.
- `CENTRE_STAFF` must belong to an approved `COLLECTION_CENTRE` and match the resource `centreId` for every read and write. `SHELTER_STAFF` must belong to an approved `SHELTER` and match the resource `shelterOrgId`/`shelterId`. `NGO_ADMIN` has no automatic centre operational scope.
- Member invites use roles `NGO_ADMIN`, `CENTRE_STAFF` and `SHELTER_STAFF` only (`OrganisationMemberInviteSchema`). They never grant `PLATFORM_ADMIN`. Inviting centre staff does not assign a centre; that requires a separate audited assignment.
- Platform-admin membership operations are documented in `docs/API-CONTRACT.md`: list memberships, assign initial staff, activate an invited/suspended membership, update role/scope, and revoke. Each mutation requires a reason (`MembershipAssignSchema`, `MembershipActivationSchema`, `MembershipUpdateSchema`, `MembershipRevokeSchema`) and writes an audit event.
- Role must fit the approved organisation type: `CENTRE_STAFF` for `COLLECTION_CENTRE`, `SHELTER_STAFF` for `SHELTER`, `NGO_ADMIN` for `NGO`. Scope rules: centre staff require `centreId` and no `shelterId`; shelter staff require `shelterId` and no `centreId`; NGO admin takes neither. Revoking clears the scope assignment; a revoked membership cannot be updated and must be reassigned to become active again.
- The current mock allows centre staff to approve submitted requests and perform audited adjustments without a separate permission flag. If the backend adds granular permission flags, the policy and matrix must be updated explicitly.

## 5. Mandatory backend checks

For each request, perform checks in this order:

1. Validate the Cognito JWT at API Gateway.
2. Extract caller `sub`; ignore any client-supplied caller identity.
3. Load the active user profile and required membership.
4. Confirm role, membership status and organisation approval where required.
5. Confirm centre/shelter assignment matches the target resource.
6. Load the target resource and verify ownership, organisation scope or explicit assignment.
7. Validate the requested state transition, quantity invariants and current version.
8. Execute a conditional write or DynamoDB transaction.
9. Write an audit event for sensitive actions, with reason for overrides.
10. Return a DTO containing only fields the actor may see.

Do not rely only on JWT custom role claims for mutable organisation membership: membership may be revoked before the token expires. Re-check authoritative membership for sensitive operations.

## 6. Tenant isolation and data redaction

- Every organisation-scoped query must be constrained to the caller's authorised organisation or assignment. Never accept arbitrary `orgId`, `centreId` or `shelterId` as proof of access.
- Donors can read only their own donations. Another donor's donation ID returns `404 NOT_FOUND`, not a denial that reveals existence.
- Centre staff can read and operate only on their assigned centre's queues, donations, inventory, ledger and allocations. A different centre returns `404 NOT_FOUND` for concealed resources.
- Shelter staff can read only their own shelter's requests, allocations, notices and receipt tasks. Another shelter's task or request returns `404 NOT_FOUND`.
- The centre request queue must remove private shelter `notes` from responses. Centre staff do not need private shelter notes to approve or allocate.
- Open tasks and `GET /v1/tasks?scope=open` must omit private shelter details from unassigned volunteers. After a volunteer claims a task, that volunteer may see the destination details needed for the delivery.
- Volunteers can read only open tasks and tasks assigned to themselves. They cannot read requests, donations, inventory or another volunteer's task.
- `NGO_ADMIN` has organisation profile/member scope only and no centre operational or shelter receipt scope in v1.
- Do not expose cross-tenant existence through error messages; return a consistent not-found response where appropriate.
- Use resource ownership checks in service functions, not only API route handlers.
- Platform admin access must be explicit, audited and limited to operational needs.

## 7. State transition permissions

- Donation receipt and verification: active staff assigned to the receiving approved centre. Platform admin requires an audited reason. Only `PENDING_VERIFICATION -> RECEIVED` for receipt, `RECEIVED -> VERIFIED` (accepted) or `RECEIVED -> REJECTED` (full rejection) for verification. `receivedQuantity` must match the recorded receipt; `verifiedQuantity + rejectedQuantity = receivedQuantity`; `DAMAGED` cannot be accepted and a zero verified quantity cannot be accepted.
- Donation availability: active staff assigned to the receiving approved centre, or platform admin with audit. Only from `VERIFIED`, with `verifiedQuantity > 0` and condition `GOOD` or `USABLE`. This explicit transition posts stock, records the `AVAILABLE` event and `DONATION_AVAILABLE` audit; verification alone never changes stock.
- Request approval: approved-centre staff who are not the requester, or platform admin with audit. Only `SUBMITTED`/`UNDER_REVIEW -> APPROVED`.
- Allocation: centre staff assigned to the input `centreId`, or platform admin with audit. Requires an approved request with enough remaining quantity, matching item type, `GOOD`/`USABLE` stock (never `DAMAGED`; `AllocationCreateSchema` rejects `DAMAGED`), and available quantity. Creates an `OPEN` task in the same transaction.
- Cancellation before pickup: centre staff assigned to the allocation/task centre, or platform admin with audit. Allowed only while the linked task is `OPEN` or `CLAIMED` and the allocation is not already `RELEASED`. Releases reserved stock exactly once and requires a reason (`AllocationCancellationSchema` or `TaskCancellationSchema`). A repeat cancellation is a conflict. After pickup (`PICKED_UP`, `IN_TRANSIT`, `AWAITING_RECEIPT_CONFIRMATION`), cancellation is rejected with a conflict and must use the return workflow; stock cannot be released without physical return and centre verification.
- Volunteer claim: active `VOLUNTEER` account, no existing active assignment for the same task, and an `OPEN`, unclaimed task; the backend validates eligibility and task state. A suspended or inactive volunteer is denied. Conditional write prevents double claim. No platform-admin override in v1.
- Volunteer status updates: assigned volunteer only; `CLAIMED -> PICKED_UP -> IN_TRANSIT -> AWAITING_RECEIPT_CONFIRMATION`, or `FAILED`/`RETURNED` from `CLAIMED`, `PICKED_UP` or `IN_TRANSIT` with notes. `RETURNED` physically records the return using `TaskReturnSchema` notes; stock stays reserved until centre verification. A volunteer cannot set `COMPLETED` or `CANCELLED`.
- Receipt confirmation: staff belonging to the destination approved shelter, or platform admin with audit. Only from `AWAITING_RECEIPT_CONFIRMATION`. `receivedQuantity + missingQuantity` must equal the expected quantity; `damagedQuantity <= receivedQuantity`. The task moves to `COMPLETED` in one transaction.
- Return verification: centre staff assigned to the task's approved centre, or platform admin with audit. Only for a task with status `RETURNED` and no existing `returnVerifiedAt`. Validates `ReturnVerificationSchema` and expected quantity; notes are required when missing or damaged quantity is greater than zero. Usable quantity returns to available stock with a `RETURN` ledger entry; damaged and missing quantities are audited `WRITE_OFF` entries; damaged stays unusable; the allocation becomes `RELEASED`. A second verification is rejected.
- Missing/damaged stock stays non-available until the return verification or a future separate reconciliation step. Reassignment and request cancellation/rejection still require defined endpoints and audit rules.

## 8. S3 upload controls

- Bucket is private with public access blocked.
- Backend authorises the requested upload purpose and resource before issuing a presigned URL.
- Object keys are generated by the backend; do not accept arbitrary bucket/key paths.
- Presigned URL has short expiry and restricted content type/size where supported.
- Verify uploaded object metadata before attaching it to a donation/task.
- Never store AWS credentials in browser code.

## 9. Audit events

Record at minimum:

- actor user ID and effective role/membership;
- action and target entity;
- organisation/centre scope;
- timestamp and request/correlation ID;
- outcome and reason for rejection/override;
- safe before/after state summary where useful.

Record verification decisions, donation availability posting, receipt confirmation (including missing/damaged quantities), organisation approval/rejection, membership assignment/activation/update/revocation with reason, allocation creation and cancellation with reason, task cancellation with reason, return verification with missing/damaged notes, claim, status change, short receipt and admin override. Never record passwords, tokens, secrets, full personal documents or unnecessary sensitive data. Audit records are append-only for application actors.

## 10. Security test cases

- Anonymous request cannot access protected APIs.
- Public registration cannot create a `PLATFORM_ADMIN`, active organisation membership or approved organisation.
- Donor cannot verify a donation, adjust inventory, read another donor's donation or read shelter requests.
- Centre staff cannot access an unassigned centre, another centre's queue/inventory/ledger or private shelter notes.
- NGO admin cannot verify donations, read centre inventory, allocate stock, approve requests or confirm receipts without a future explicit permission design.
- Shelter staff cannot read another shelter's request or task, or confirm receipt for another shelter.
- Unapproved organisation and suspended/unassigned membership cannot perform operational actions.
- Volunteer cannot claim a task twice, update another volunteer's task, mark a task `COMPLETED`, or see private shelter details before claiming.
- Short receipt records missing and damaged quantities without returning stock to available automatically.
- Verification totals and receipt totals are enforced; zero verified adds no stock; damaged stock never enters available inventory. A verified donation adds no stock until the explicit availability transition; a second availability call does not duplicate stock.
- Allocation rejects `DAMAGED`; cancellation before pickup releases reserved stock exactly once; a duplicate cancellation is a conflict; cancellation after pickup is rejected and requires the return workflow.
- Return verification is rejected before physical return, for mismatched quantities, for missing/damaged goods without notes, and on a second verification; usable quantity becomes available and damaged/missing quantities are written off in the ledger.
- Organisation approval alone does not activate an invited membership; only platform admin assignment/activation does. Non-admin membership operations are denied; updates and revocations are audited and revoked access is denied even with an old token.
- Inactive or non-volunteer accounts cannot claim tasks; an existing active assignment blocks a second claim.
- `NGO_ADMIN` cannot verify donations, post availability, adjust inventory, allocate or cancel stock, or verify returns.
- Preferred centre validation rejects unapproved centres and every donation records exactly one confirmed receiving centre.
- User cannot promote themselves to admin; platform admin overrides create audit events with a reason.
- Presigned upload cannot write to arbitrary object keys or public locations.
