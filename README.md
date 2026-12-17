# Blanket Run

A donation coordination platform connecting donors, collection centres, shelters, and volunteers from donation submission to verified delivery.

> **Hackathon MVP:** blankets and jackets only. No payments, fundraising, or e-commerce checkout.

## Product flow

1. Donor submits a donation pledge.
2. Collection-centre staff physically receive and inspect the items, recording accepted and rejected quantities separately.
3. Only the accepted, non-damaged verified quantity becomes available inventory.
4. Shelters submit item requests for review and approval.
5. The centre reserves available stock against approved requests.
6. Volunteers claim distinct delivery tasks and record pickup and handover.
7. Shelters confirm received, missing and damaged quantities; all transitions are auditable.

## Stack

Next.js, React, TypeScript, Tailwind CSS; API Gateway HTTP API; AWS Lambda; DynamoDB; Cognito; private S3; SNS (SMS subject to India DLT registration); EventBridge; CloudWatch; AWS CDK; Zod; Vitest; Playwright; GitHub Actions; pnpm.

Target AWS region: `ap-south-1` (Mumbai). Amplify hosts the frontend; CDK provisions backend infrastructure.

## Repository layout

- `apps/web/` — Next.js frontend
- `services/functions/` — Lambda handlers and application services
- `packages/shared/` — shared schemas, types, and API contracts
- `infra/` — AWS CDK application
- `docs/` — product, architecture, and team documentation

## Status

The project foundation is being established. No AWS resources are provisioned yet. Review security, environment separation, and budget controls before deployment.

## Local prerequisites

Node.js 22+ and pnpm 10+.

```bash
corepack enable
pnpm install
```

## Non-negotiable rules

- Stock becomes available only after physical receipt and verification.
- Reservations and volunteer claims must be concurrency-safe and idempotent.
- Backend authorisation is mandatory; hiding UI is not security.
- Privileged roles and organisation memberships require approval.
- S3 remains private; use short-lived presigned URLs.
- Never commit credentials, secrets, or real personal data.
- Potential NGOs are not confirmed partners; sample centres must be labelled demo data.
- Use in-app or clearly labelled simulated SMS until India DLT requirements are satisfied.
