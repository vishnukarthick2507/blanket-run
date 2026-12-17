# Product Requirements — Blanket Run

## Problem

Blankets and jackets donated by individuals must move reliably through physical collection points to shelters. Blanket Run provides a traceable workflow from donation to shelter receipt.

## Roles

- **DONOR:** submit donations and track status.
- **CENTRE_STAFF:** record physical receipt, inspect condition, verify or reject quantities.
- **NGO_ADMIN:** manage an approved organisation's activity.
- **SHELTER_STAFF:** create and track requests; confirm received quantities.
- **VOLUNTEER:** claim eligible delivery tasks and record progress.
- **PLATFORM_ADMIN:** approve organisations and manage platform-wide configuration.

Roles are enforced on the server. Public registration never grants privileged roles or selects `PLATFORM_ADMIN`; organisations are reviewed and approved separately. Centre staff must be assigned to an approved centre, shelter staff must belong to an approved shelter, and `NGO_ADMIN` accounts do not automatically receive centre verification or inventory privileges.

## MVP

1. Sign-in and role-aware access.
2. Donation submission for blankets/jackets.
3. Centre receipt and verification.
4. Inventory ledger.
5. Shelter requests with item type, quantity, urgency, and destination.
6. Allocation proposals and safe stock reservation.
7. Volunteer task claiming and delivery updates.
8. Shelter receipt confirmation and audit history.
9. Operational dashboard and in-app notifications.

## Out of scope

Payments, fundraising, cash donations, checkout, e-commerce, route optimisation, and production SMS before required India DLT registration. Do not claim NGOs or collection centres are partners unless confirmed; sample records are demo data.

## Business rules

- Stock is unavailable until physically received and verified.
- Verification records received, verified and rejected quantities separately. `verifiedQuantity + rejectedQuantity = receivedQuantity`; only the accepted, non-damaged verified quantity increases available stock. Zero verified adds no stock; damaged goods never become usable stock.
- Available stock cannot become negative.
- Reservation and task-claim operations use conditional/transactional writes.
- Retries with the same idempotency key cannot duplicate important writes.
- Delivery follows `OPEN -> CLAIMED -> PICKED_UP -> IN_TRANSIT -> AWAITING_RECEIPT_CONFIRMATION -> COMPLETED`. Only an eligible volunteer can claim an unclaimed task, only the assigned volunteer can update it, and only shelter receipt confirmation can complete it.
- Shelter staff confirm received, missing and damaged quantities. Missing or damaged goods never return to available stock without physical return and centre verification.
- Quantity changes are auditable ledger events, not silent overwrites.
- Every record is scoped to an authorised user and organisation.

## Demo acceptance scenario

A donor pledges 100 blankets. Inventory remains unchanged until the centre records physical receipt of 100 and verifies 85 accepted and 15 rejected. Inventory increases by exactly 85. Three shelters request 40, 30, and 50. The system allocates 40 + 30 + 15 = 85, leaving 35 of the 50-unit request unfilled. Volunteers claim distinct tasks, hand over deliveries, and shelters confirm receipt (including short or damaged receipts). Expected: 85 accepted stock only, no negative inventory, no duplicate allocation, no double claim, and a complete audit trail.

## Failure cases

Concurrent allocation, duplicate API retries, volunteer double-claim, partial receipt, rejected items, cancellation/reassignment, shelter short receipt, notification outage, expired upload URL, and cross-organisation access attempts.
