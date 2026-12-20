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

## Authentication (BFF)

The frontend uses a server-side BFF (Next.js route handlers) for authentication. Tokens are stored in HttpOnly cookies (`br_access`, `br_access_token`, `br_refresh`) and are never exposed to browser JavaScript. API calls are proxied through `/api/proxy/[...path]`.

Required environment variables for the web app:

- `NEXT_PUBLIC_DATA_SOURCE=api` (or `mock` for demo)
- `NEXT_PUBLIC_API_BASE_URL` (backend API URL, used by the BFF proxy)
- `NEXT_PUBLIC_COGNITO_CLIENT_ID`
- `NEXT_PUBLIC_COGNITO_REGION`

## Email change verification

Authenticated users can request an email change via `/api/auth/email/request-change` (POST `{ newEmail }`). Cognito sends a verification code to the new address. The user submits the code to `/api/auth/email/verify` (POST `{ code }`). The existing email remains authoritative until verification succeeds.

## Monitoring and WAF

The CDK stack includes CloudWatch alarms for Lambda errors, throttling, API Gateway 5xx, and DynamoDB throttling. A WAF WebACL with rate limiting (IP-based, 2000 req/5min in prod) is associated with the API Gateway stage. WAF incurs additional AWS costs (~$5/month base + per-rule + per-request charges).

## Submission checklist

- [x] All P0 security issues fixed and verified
- [x] BFF authentication migration complete (HttpOnly cookies)
- [x] Atomic inventory updates with concurrency tests
- [x] IAM least-privilege permissions
- [x] Organization isolation verified
- [x] CDK synthesis succeeds
- [x] All 310 tests pass
- [ ] Email-change verification frontend UI (BFF routes implemented)
- [ ] CloudWatch alarm notification destination (SNS) configured
- [ ] Live AWS integration verified (requires bootstrap/deploy approval)
