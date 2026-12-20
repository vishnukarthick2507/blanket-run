// HTTP request/response helpers for API Gateway HTTP API v2.

import type {
  APIGatewayProxyEventV2,
  APIGatewayProxyStructuredResultV2,
} from "aws-lambda";

import type { AppConfig } from "./config.js";
import { HttpError } from "./errors.js";

export interface RequestContext {
  requestId: string;
  correlationId: string;
}

export function getRequestId(event: APIGatewayProxyEventV2): string {
  return (
    event.requestContext?.requestId ||
    (event.headers?.["x-request-id"] as string | undefined) ||
    `req-${Date.now()}`
  );
}

export function getRequestOrigin(
  event: APIGatewayProxyEventV2,
): string | undefined {
  const headers = (event.headers ?? {}) as Record<string, string | undefined>;
  const origin = headers.origin ?? headers.Origin;
  return origin?.trim() || undefined;
}

export function parseJsonBody<T = unknown>(event: APIGatewayProxyEventV2): T {
  if (!event.body) return {} as T;
  const raw = event.isBase64Encoded
    ? Buffer.from(event.body, "base64").toString("utf8")
    : event.body;
  try {
    return JSON.parse(raw) as T;
  } catch {
    throw new HttpError(
      400,
      "INVALID_JSON",
      "Request body must be valid JSON.",
    );
  }
}

export function getBearerToken(event: APIGatewayProxyEventV2): string | null {
  const headers = (event.headers ?? {}) as Record<string, string | undefined>;
  const auth = headers.authorization ?? headers.Authorization;
  if (!auth) return null;
  const m = auth.match(/^Bearer\s+(.+)$/i);
  return m && m[1] ? m[1].trim() : null;
}

export function pathParam(event: APIGatewayProxyEventV2, name: string): string {
  const v = event.pathParameters ? event.pathParameters[name] : undefined;
  if (!v)
    throw new HttpError(
      400,
      "MISSING_PATH_PARAM",
      `Missing path parameter: ${name}`,
    );
  return v;
}

export function queryParam(
  event: APIGatewayProxyEventV2,
  name: string,
): string | undefined {
  return event.queryStringParameters?.[name];
}

export function jsonRaw(
  statusCode: number,
  body: unknown,
  headers: Record<string, string> = {},
): APIGatewayProxyStructuredResultV2 {
  return {
    statusCode,
    headers: {
      "content-type": "application/json",
      ...headers,
    },
    body: JSON.stringify(body),
  };
}

// Successful responses use the documented { data, meta } envelope that the
// frontend API client unwraps.
export function json(
  statusCode: number,
  data: unknown,
  headers: Record<string, string> = {},
): APIGatewayProxyStructuredResultV2 {
  return jsonRaw(statusCode, { data, meta: {} }, headers);
}

export function corsHeaders(
  config: Pick<AppConfig, "allowedOrigins">,
  requestOrigin?: string,
): Record<string, string> {
  const headers: Record<string, string> = {
    "access-control-allow-methods": "GET,POST,PUT,PATCH,DELETE,OPTIONS",
    "access-control-allow-headers":
      "authorization,content-type,x-idempotency-key,x-request-id",
    "access-control-max-age": "600",
    vary: "Origin",
  };
  // Reflect only an exact, configured origin. Never return "*".
  if (requestOrigin && config.allowedOrigins.includes(requestOrigin)) {
    headers["access-control-allow-origin"] = requestOrigin;
  }
  return headers;
}

export function errorResponse(
  err: unknown,
  requestId: string,
  config: Pick<AppConfig, "allowedOrigins">,
  requestOrigin?: string,
): APIGatewayProxyStructuredResultV2 {
  if (err instanceof HttpError) {
    return jsonRaw(
      err.statusCode,
      {
        error: {
          code: err.code,
          message: err.message,
          details: err.details,
          requestId,
        },
      },
      corsHeaders(config, requestOrigin),
    );
  }
  return jsonRaw(
    500,
    {
      error: {
        code: "INTERNAL_ERROR",
        message: "An unexpected error occurred.",
        requestId,
      },
    },
    corsHeaders(config, requestOrigin),
  );
}
