# Team Workflow

## Initial ownership proposal

- **Team lead/integration:** architecture, API contracts, domain rules, integration, review, release coordination.
- **Frontend developer:** Next.js pages/components, accessibility, forms, frontend tests.
- **AWS/backend developer:** CDK, Lambda, Cognito, DynamoDB, S3, IAM, deployment.

Adjust ownership after discussing each person's strengths. Every task has one directly responsible owner.

## Git rules

1. Protect `main`; no direct feature pushes.
2. Branch naming: `feat/<area>-<task>`, `fix/<area>-<task>`, `docs/<topic>`.
3. Every change uses a PR with purpose, acceptance criteria, test evidence, and risks.
4. At least one teammate reviews; authors do not approve their own PR.
5. Keep PRs focused and small.
6. Never commit secrets, local env files, generated output, or real personal data.

## Definition of done

Acceptance criteria met; validation and backend authorisation implemented; tests cover success, invalid input, unauthorised access and concurrency/retry where relevant; typecheck/lint/tests pass; docs/contracts updated; PR reviewed.

## Daily async update

Each person posts yesterday's result, today's task, blocker, and PR/branch link. Discuss API/schema changes before implementing against them.

## First team session

Confirm scope and demo story; assign owners; agree state machines; approve API contract; document DynamoDB access patterns; configure GitHub protections; verify local Node/pnpm setup; agree daily check-in.
