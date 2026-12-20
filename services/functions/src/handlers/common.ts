import type { APIGatewayProxyEventV2 } from "aws-lambda";
import { getBearerToken } from "../lib/http.js";
import { createVerifier, type Principal } from "../lib/auth.js";
import { getConfig } from "../lib/config.js";
import { UnauthorizedError } from "../lib/errors.js";
import { buildContext } from "./context.js";

export function getCtx() {
  return buildContext();
}

export async function getPrincipal(
  event: APIGatewayProxyEventV2,
): Promise<Principal> {
  const token = getBearerToken(event);
  if (!token) throw new UnauthorizedError();
  const verifier = createVerifier(getConfig());
  return verifier.verify(token);
}

export function idempotencyKey(
  event: APIGatewayProxyEventV2,
): string | undefined {
  const headers = (event.headers ?? {}) as Record<string, string | undefined>;
  return (
    headers["x-idempotency-key"] ||
    headers["X-Idempotency-Key"] ||
    headers["idempotency-key"] ||
    headers["Idempotency-Key"]
  );
}
