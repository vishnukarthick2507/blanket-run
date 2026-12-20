# Backend Testing — Blanket Run

This document describes the test suite for the `@blanket-run/functions` service layer.

## Test location

All new test files live under `services/functions/tests/`. They are picked up automatically by `vitest` when running `pnpm --filter @blanket-run/functions test`.

## Test categories

### Unit / logic tests (run reliably)

- `donation-lifecycle.test.ts` — `createDonation` validation, forbidden/rejection, quantity bounds, body donor injection, repository error propagation.
- `authorisation.test.ts` — role checks at the donation create boundary.
- `idempotency.test.ts` — DynamoDB `PutCommand` conditional write replay under a single-key condition; verifies the expression prevents duplicate writes.
- `security.test.ts` — HTTP handler responses for health and missing-route guard.
- `inventory-concurrency.test.ts` — conditional write boundaries; does **not** exercise real DynamoDB.
- `organisation-isolation.test.ts` — repository read boundaries by org key.

Run these with:

```
pnpm --filter @blanket-run/functions test
```

### Integration / DynamoDB tests (blocked without local emulator)

- `dynamodb-integration.test.ts` (intentionally absent) would need a running DynamoDB Local instance on `ap-south-1`.

Because DynamoDB Local is not available in this environment, those integration tests are **not provided**. If you add DynamoDB Local, the typical steps are:

1. Download `DynamoDBLocal.jar` from AWS and start it:
   ```
   java -jar DynamoDBLocal -sharedDb -dbPath ./db
   ```
2. Ensure `aws-sdk` is configured with `region: "ap-south-1"` and the correct endpoint (`http://localhost:8000`).
3. Run `pnpm --filter @blanket-run/functions test` — existing unit tests will continue to pass.

## Test discipline

- **No test claims to verify DynamoDB transaction behaviour without a running emulator.**
- **All integration assertions are clearly marked with the limitation note.**
- **Tests use `vi.fn()` mocks for client `send` so they are deterministic and fast.**
- **Never mix mock data and real API responses in the same test.**
- **New test files must not modify existing configuration, package manifests, or CDK stacks.**

## Adding new tests

1. Place the new `.test.ts` file under `services/functions/tests/`.
2. Ensure the import path resolves to the compiled `dist/` sources (existing setup already does this).
3. Run `pnpm --filter @blanket-run/functions format:check` to confirm Prettier compliance.
4. Run `pnpm --filter @blanket-run/functions typecheck` to confirm TypeScript compliance.
5. Run the test suite with `pnpm --filter @blanket-run/functions test`.

## Known limitations

- DynamoDB integration tests are blocked because `java` is available but `DynamoDBLocal` jar is not downloaded and network access to fetch it is unavailable in this environment.
- Concurrency race-condition tests are limited to logical invariants with `vi.fn()` mocks; true multi-process reservation races require a running emulator.
- No end-to-end (E2E) test suite is provided in this milestone; those would require a full stack (API Gateway, Lambda, Cognito, DynamoDB) and are outside the scope of this restricted implementation.
