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

Roles are enforced on the server. Registration does not automatically approve an organisation or grant privileged roles.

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
- Unverified/rejected donations never increase available stock.
- Available stock cannot become negative.
- Reservation and task-claim operations use conditional/transactional writes.
- Retries with the same idempotency key cannot duplicate important writes.
- Delivery completes only after volunteer drop-off and shelter receipt confirmation.
- Quantity changes are auditable ledger events, not silent overwrites.
- Every record is scoped to an authorised user and organisation.

## Demo acceptance scenario

A donor submits 100 blankets; a centre verifies 100. Three shelters request 40, 30, and 50. The system allocates 40 + 30 + 30 = 100 and leaves 20 unfilled. Volunteers claim distinct tasks, complete delivery, and shelters confirm receipt. Expected: 100 verified, no negative stock, no duplicate allocation, complete audit trail.

## Failure cases

Concurrent allocation, duplicate API retries, volunteer double-claim, partial receipt, rejected items, cancellation/reassignment, shelter short receipt, notification outage, expired upload URL, and cross-organisation access attempts.
