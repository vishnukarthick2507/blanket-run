# Authorization and Access Control

Status: Proposed policy. Backend enforcement is mandatory; frontend route guards and hidden buttons are not security controls.

## 1. Identity and organisation model

- Amazon Cognito User Pool authenticates users.
- Cognito `sub` is the immutable caller identifier.
- Application profile and organisation memberships live in DynamoDB.
- A user may have more than one organisation membership, each with its own role and status.
- Organisation approval is a separate workflow from account registration.
- Never accept a role, platform-admin flag, verified flag or membership status from a public registration request.
- Platform administrator assignment is an operator-controlled process, never self-service.

## 2. Roles

| Role           | Scope                 | Purpose                                                    |
| -------------- | --------------------- | ---------------------------------------------------------- |
| DONOR          | Self                  | Create and track own donations                             |
| NGO_ADMIN      | Approved organisation | Manage own organisation and its members                    |
| CENTRE_STAFF   | Assigned centre       | Receive donations and manage centre inventory              |
| SHELTER_STAFF  | Approved shelter      | Create requests and confirm own deliveries                 |
| VOLUNTEER      | Self / assigned tasks | Discover eligible tasks and manage own assigned deliveries |
| PLATFORM_ADMIN | Platform-wide         | Approvals, exception handling and audit review             |

A role is effective only when its membership is active and the organisation is approved where required.

## 3. Permission matrix

Legend: Own = own resource; Org = approved organisation scope; Assigned = explicitly assigned resource; Global = platform scope; — = denied by default.

| Action                  | Donor | NGO Admin                               | Centre Staff                               | Shelter Staff             | Volunteer          | Platform Admin  |
| ----------------------- | ----- | --------------------------------------- | ------------------------------------------ | ------------------------- | ------------------ | --------------- |
| Read/update own profile | Own   | Own                                     | Own                                        | Own                       | Own                | Own             |
| Create donation pledge  | Yes   | —                                       | —                                          | —                         | —                  | Exception only  |
| Read donation           | Own   | Org                                     | Assigned centre                            | —                         | —                  | Global          |
| Receive/verify donation | —     | If assigned permission                  | Assigned centre                            | —                         | —                  | Global          |
| Read centre inventory   | —     | Org if granted                          | Assigned centre                            | Approved summary only     | —                  | Global          |
| Adjust inventory        | —     | —                                       | Assigned centre with adjustment permission | —                         | —                  | Global, audited |
| Create shelter request  | —     | —                                       | —                                          | Own shelter               | —                  | Exception only  |
| Read shelter request    | —     | Org                                     | Assigned/fulfilment scope                  | Own shelter               | Task summary only  | Global          |
| Approve shelter request | —     | If explicitly granted and not requester | If explicitly granted                      | —                         | —                  | Global          |
| Allocate stock          | —     | If explicitly granted                   | Assigned centre                            | —                         | —                  | Global          |
| Discover open tasks     | —     | —                                       | —                                          | —                         | Active volunteer   | Global          |
| Claim delivery task     | —     | —                                       | —                                          | —                         | Eligible task      | Global override |
| Update claimed task     | —     | —                                       | —                                          | —                         | Assigned volunteer | Global, audited |
| Confirm shelter receipt | —     | —                                       | —                                          | Own shelter               | —                  | Global          |
| Manage org members      | —     | Own org                                 | —                                          | Own shelter               | —                  | Global          |
| Approve organisations   | —     | —                                       | —                                          | —                         | —                  | Global          |
| Read audit events       | —     | Own scoped events if granted            | Own centre scoped events                   | Own shelter scoped events | Own task events    | Global          |

All unspecified actions are denied.

## 4. Mandatory backend checks

For each request, perform checks in this order:

1. Validate Cognito JWT at API Gateway.
2. Extract caller `sub`; ignore any client-supplied caller identity.
3. Load active user profile and required membership.
4. Confirm role and membership status.
5. Confirm organisation approval where required.
6. Load the target resource and verify tenant/organisation ownership or explicit assignment.
7. Validate the requested state transition and current version.
8. Execute a conditional write or DynamoDB transaction.
9. Write an audit event for sensitive actions.
10. Return a DTO containing only fields the actor may see.

Do not rely only on JWT custom role claims for mutable organisation membership: membership may be revoked before the token expires. Re-check authoritative membership for sensitive operations.

## 5. Tenant isolation

- Every organisation-scoped query must be constrained to the caller's authorised organisation or assignment.
- Never accept arbitrary `orgId` as proof of access.
- Do not expose cross-tenant existence through error messages; return a consistent not-found response where appropriate.
- Use resource ownership checks in service functions, not only API route handlers.
- Add negative tests proving a user from Organisation A cannot read or modify Organisation B's records.
- Platform admin access must be explicit, audited and limited to operational needs.

## 6. State transition permissions

- Donation receipt and verification: active staff assigned to the receiving centre.
- Request approval: authorised reviewer who is not the requesting actor where separation of duties is configured.
- Allocation: centre staff with allocation permission or platform admin.
- Volunteer claim: active volunteer; only an open, eligible task can be claimed.
- Pickup and transit updates: assigned volunteer or platform admin.
- Receipt confirmation: staff belonging to the destination shelter or platform admin.
- Inventory adjustments, cancellation, reassignment and overrides require a reason and audit record.

## 7. S3 upload controls

- Bucket is private with public access blocked.
- Backend authorises the requested upload purpose and resource before issuing a presigned URL.
- Object keys are generated by the backend; do not accept arbitrary bucket/key paths.
- Presigned URL has short expiry and restricted content type/size where supported.
- Verify uploaded object metadata before attaching it to a donation/task.
- Never store AWS credentials in browser code.

## 8. Audit events

Record at minimum:

- actor user ID and effective role/membership;
- action and target entity;
- organisation/centre scope;
- timestamp and request/correlation ID;
- outcome and reason for rejection/override;
- safe before/after state summary where useful.

Never record passwords, tokens, secrets, full personal documents or unnecessary sensitive data. Audit records are append-only for application actors.

## 9. Security test cases

- Anonymous request cannot access protected APIs.
- Donor cannot verify a donation or adjust inventory.
- Centre staff cannot access an unassigned centre.
- Shelter staff cannot read another shelter's request.
- Volunteer cannot claim a task twice or update another volunteer's task.
- Unapproved organisation cannot perform operational actions.
- User cannot promote themselves to admin.
- Revoked membership is denied even if an old token remains valid.
- Platform admin overrides create audit events.
- Presigned upload cannot write to arbitrary object keys or public locations.
