# Defect Investigation Report — Milestone 3

## D1: CORS Preflight Requires Database Configuration

### Root Cause

In `services/functions/src/handler.ts`, the `handler` function calls `getConfig()` before checking the HTTP method. `getConfig()` calls `loadConfig()`, which calls `required("TABLE_NAME")`. If `TABLE_NAME` is not set, `loadConfig()` throws, and the OPTIONS check is never reached. The preflight request returns 500 instead of 204.

### Affected Routes

All routes are affected because every request passes through the handler. Specifically, OPTIONS preflight requests to any path fail when `TABLE_NAME` is unset.

### Security Concern

The `corsHeaders()` function in `services/functions/src/lib/http.ts` always returns `access-control-allow-origin: "*"`, ignoring `config.allowedOrigins`. This means:

- Any origin can make cross-origin requests.
- The `ALLOWED_ORIGINS` environment variable has no effect on CORS responses.
- Credentials (cookies/auth headers) cannot be safely used with wildcard origin.

### Expected Minimal Fix

1. Move the OPTIONS check before `getConfig()` in `handler.ts`.
2. Make `corsHeaders()` use `config.allowedOrigins` to reflect the request origin if it is in the allowed list, or return a specific allowed origin instead of `"*"`.
3. Return 204 with CORS headers for OPTIONS requests even when `TABLE_NAME` is missing.

### Exact Existing Files That Would Need Changes

- `services/functions/src/handler.ts` — reorder OPTIONS check before getConfig()
- `services/functions/src/lib/http.ts` — fix corsHeaders() to use config.allowedOrigins

### Regression Tests

- `services/functions/tests/cors-regression.test.ts` — documents current behaviour and security concern

---

## D2: Router Does Not Populate pathParameters

### Root Cause

The `Router.dispatch()` method in `services/functions/src/lib/router.ts` matches routes using a RegExp built from the path pattern. However, it never extracts capture groups or populates `event.pathParameters`. Handlers call `pathParam(event, name)` which reads `event.pathParameters[name]`. Since `pathParameters` is undefined on the event, `pathParam()` throws `HttpError(400, "MISSING_PATH_PARAM")`.

### Affected Routes

All 35 parameterised routes are affected:

- `/v1/organisations/{orgId}` (GET)
- `/v1/admin/organisations/{orgId}/review` (POST)
- `/v1/admin/organisations/{orgId}/memberships` (GET, POST)
- `/v1/admin/organisations/{orgId}/memberships/{userId}/activate` (POST)
- `/v1/admin/organisations/{orgId}/memberships/{userId}` (PATCH)
- `/v1/admin/organisations/{orgId}/memberships/{userId}/revoke` (POST)
- `/v1/donations/{donationId}` (GET)
- `/v1/donations/{donationId}/receive` (POST)
- `/v1/donations/{donationId}/verify` (POST)
- `/v1/donations/{donationId}/availability` (POST)
- `/v1/centres/{centreId}/donations` (GET)
- `/v1/centres/{centreId}/inventory` (GET)
- `/v1/centres/{centreId}/inventory/ledger` (GET)
- `/v1/centres/{centreId}/inventory/adjustments` (POST)
- `/v1/requests/{requestId}` (GET)
- `/v1/requests/{requestId}/approve` (POST)
- `/v1/requests/{requestId}/reject` (POST)
- `/v1/shelters/{orgId}/requests` (GET)
- `/v1/requests/{requestId}/allocations` (POST)
- `/v1/requests/{requestId}/allocations/{allocationId}/cancel` (POST)
- `/v1/tasks/{taskId}` (GET)
- `/v1/tasks/{taskId}/claim` (POST)
- `/v1/tasks/{taskId}/status` (POST)
- `/v1/tasks/{taskId}/receipt` (POST)
- `/v1/tasks/{taskId}/return-verification` (POST)
- `/v1/tasks/{taskId}/cancel` (POST)
- `/v1/volunteers/{userId}/tasks` (GET)

### Additional Findings

- **Multiple parameters**: The regex supports multiple capture groups, but they are never mapped to named parameters.
- **URL-encoded parameters**: The router does not decode `%XX` sequences. Path matching succeeds but the value passed to handlers would be the raw encoded string (if pathParameters were populated).
- **Query strings**: Do not interfere with route matching because `event.rawPath` is used (query string excluded).
- **Route collisions**: The first registered route wins for overlapping patterns. `/v1/tasks/{taskId}` is registered before `/v1/tasks/open` (which doesn't exist), so no collision in current routes. But the registration order means a literal path segment could be shadowed by a parameterised route registered earlier.
- **Trailing slash**: A trailing slash causes no match (regex requires exact end).

### Expected Minimal Fix

1. In `Router.dispatch()`, extract capture groups from the regex match.
2. Map capture groups to parameter names extracted from the path pattern.
3. Set `event.pathParameters` to the extracted object before calling the handler.
4. Optionally decode URL-encoded parameter values.

### Exact Existing Files That Would Need Changes

- `services/functions/src/lib/router.ts` — populate pathParameters in dispatch()

### Regression Tests

- `services/functions/tests/router-regression.test.ts` — documents missing pathParameters, URL encoding, query strings, collisions, trailing slash

---

## D3: Missing Organisation Returns Null Instead of 404 (via Router)

### Root Cause

The `OrganisationService.get()` correctly throws `NotFoundError` when the organisation is not found. The handler `getOrganisationHandler` calls `svc.get()` which throws, and the handler's try/catch maps it to 404 via `errorResponse()`.

However, because of D2 (missing pathParameters), `pathParam(event, "orgId")` throws `HttpError(400, "MISSING_PATH_PARAM")` before the service is called. So the actual response is 400, not 404.

### Affected Routes

- `GET /v1/organisations/{orgId}` — returns 400 instead of 404

### Other Resource Lookups

| Resource     | Handler Pattern                    | Service Throws NotFoundError? | Handler Returns 404? |
| ------------ | ---------------------------------- | ----------------------------- | -------------------- |
| Organisation | `svc.get()`                        | Yes                           | Yes (via throw)      |
| Donation     | `ctx.donations.get()` + null check | N/A (repo returns null)       | Yes (handler-level)  |
| Request      | `svc.get()`                        | Yes                           | Yes (via throw)      |
| Task         | `svc.get()`                        | Yes                           | Yes (via throw)      |
| Allocation   | `svc.create()` checks req          | Yes (via req null)            | Yes (via throw)      |

All other resource lookups correctly throw or check for null and return 404 at the service or handler level. The only inconsistency is that donation uses a handler-level null check while others use service-level throws.

### Expected Minimal Fix

Fix D2 (router pathParameters) so that `pathParam()` works correctly. Then `getOrganisationHandler` will call `svc.get()` which throws `NotFoundError` → 404.

### Exact Existing Files That Would Need Changes

- `services/functions/src/lib/router.ts` (D2 fix) — resolves D3 as a side effect

### Regression Tests

- `services/functions/tests/resource-not-found.test.ts` — verifies services throw NotFoundError

---

## D4: Unknown Routes Return 404 Without Authentication

### Root Cause

In `handler.ts`, unknown routes (router returns null) result in a 404 response. This happens before authentication because the router dispatch is the first operation after `getConfig()`. The handler does not call `getPrincipal()` for unknown routes.

### Is This Intentional?

Yes. This is an intentional API design decision:

- Authentication is route-specific; there is no global auth middleware.
- Returning 404 without auth avoids revealing whether a route exists behind auth.
- However, it does leak that the path does not match any registered route.

### Security Assessment

- **Low risk**: The 404 response does not include sensitive data (no stack traces, no internal paths).
- **Information disclosure**: An attacker can enumerate valid route patterns by probing paths. But all routes are documented in the API spec, so this is not a secret.
- **Recommendation**: Keep current behaviour. Adding auth to 404 responses would require authenticating every request (including invalid ones), increasing latency and complexity for no security benefit.

### Conclusion

No change needed. Document as accepted design.

### Regression Tests

- Documented in `services/functions/tests/api-contract.test.ts` (404 for unknown route test)
