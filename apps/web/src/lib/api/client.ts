/**
 * Typed API client for the Blanket Run HTTP API (contract under /v1).
 *
 * The client:
 * - reads the base URL from NEXT_PUBLIC_API_BASE_URL (never hardcoded),
 * - sends the bearer token from the configured token provider,
 * - unwraps the documented { data, meta } envelope,
 * - converts { error } responses into ApiError.
 */

export type ApiErrorCode =
  | "VALIDATION_ERROR"
  | "UNAUTHENTICATED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "CONFLICT"
  | "INSUFFICIENT_STOCK"
  | "PAYLOAD_TOO_LARGE"
  | "RATE_LIMITED"
  | "INTERNAL_ERROR"
  | "NETWORK_ERROR"
  | "NOT_IMPLEMENTED"
  | "UNKNOWN_ERROR";

export interface ApiErrorDetail {
  field?: string;
  message: string;
}

export class ApiError extends Error {
  readonly code: ApiErrorCode;
  readonly status: number;
  readonly requestId: string | undefined;
  readonly details: ApiErrorDetail[];

  constructor(options: {
    code: ApiErrorCode;
    message: string;
    status: number;
    requestId?: string;
    details?: ApiErrorDetail[];
  }) {
    super(options.message);
    this.name = "ApiError";
    this.code = options.code;
    this.status = options.status;
    this.requestId = options.requestId;
    this.details = options.details ?? [];
  }
}

export interface ApiMeta {
  requestId?: string;
  nextToken?: string | null;
}

export interface ApiEnvelope<T> {
  data: T;
  meta: ApiMeta;
}

export interface ApiRequestOptions {
  method?: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  body?: unknown;
  query?: Record<string, string | number | boolean | undefined | null>;
  idempotencyKey?: string;
  signal?: AbortSignal;
  /** Overrides the token provider for this request. */
  token?: string | null;
}

export interface ApiClientConfig {
  baseUrl: string | undefined;
  getToken: () => string | null | Promise<string | null>;
  fetchImpl?: typeof fetch;
}

export interface ApiClient {
  readonly baseUrl: string | undefined;
  request<T>(
    path: string,
    options?: ApiRequestOptions,
  ): Promise<ApiEnvelope<T>>;
  requestData<T>(path: string, options?: ApiRequestOptions): Promise<T>;
}

export function createIdempotencyKey(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `idem-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function buildQueryString(
  query:
    Record<string, string | number | boolean | undefined | null> | undefined,
): string {
  if (!query) return "";
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null || value === "") continue;
    params.set(key, String(value));
  }
  const serialised = params.toString();
  return serialised ? `?${serialised}` : "";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseErrorBody(body: unknown): {
  code: ApiErrorCode;
  message: string;
  details: ApiErrorDetail[];
  requestId?: string;
} {
  if (isRecord(body) && isRecord(body.error)) {
    const error = body.error;
    const meta = isRecord(body.meta) ? body.meta : undefined;
    const details = Array.isArray(error.details)
      ? error.details.filter(isRecord).map((detail) => ({
          ...(typeof detail.field === "string" ? { field: detail.field } : {}),
          message:
            typeof detail.message === "string"
              ? detail.message
              : "Invalid value.",
        }))
      : [];
    return {
      code: (typeof error.code === "string"
        ? error.code
        : "UNKNOWN_ERROR") as ApiErrorCode,
      message:
        typeof error.message === "string"
          ? error.message
          : "The request failed.",
      details,
      ...(meta && typeof meta.requestId === "string"
        ? { requestId: meta.requestId }
        : {}),
    };
  }
  return { code: "UNKNOWN_ERROR", message: "The request failed.", details: [] };
}

export function createApiClient(config: ApiClientConfig): ApiClient {
  const baseUrl = config.baseUrl?.trim().replace(/\/+$/, "") || undefined;
  const fetchImpl = config.fetchImpl ?? fetch;
  let inflightRefresh: Promise<boolean> | null = null;

  async function tryRefreshSession(): Promise<boolean> {
    if (baseUrl !== "/api/proxy") return false;
    if (!inflightRefresh) {
      inflightRefresh = fetchImpl("/api/auth/refresh", {
        method: "POST",
        cache: "no-store",
      })
        .then((res) => res.ok)
        .catch(() => false)
        .finally(() => {
          inflightRefresh = null;
        });
    }
    return inflightRefresh;
  }

  async function request<T>(
    path: string,
    options: ApiRequestOptions = {},
    retriedAfterRefresh = false,
  ): Promise<ApiEnvelope<T>> {
    if (!baseUrl) {
      throw new ApiError({
        code: "NOT_IMPLEMENTED",
        message:
          "The API base URL is not configured. Set NEXT_PUBLIC_API_BASE_URL to connect the backend.",
        status: 0,
      });
    }

    const url = `${baseUrl}${path.startsWith("/") ? path : `/${path}`}${buildQueryString(options.query)}`;
    const headers = new Headers({ Accept: "application/json" });
    if (options.body !== undefined) {
      headers.set("Content-Type", "application/json");
    }
    if (options.idempotencyKey) {
      headers.set("X-Idempotency-Key", options.idempotencyKey);
    }
    const token =
      options.token !== undefined ? options.token : await config.getToken();
    if (token) {
      headers.set("Authorization", `Bearer ${token}`);
    }

    let response: Response;
    try {
      response = await fetchImpl(url, {
        method: options.method ?? "GET",
        headers,
        ...(options.body !== undefined
          ? { body: JSON.stringify(options.body) }
          : {}),
        ...(options.signal ? { signal: options.signal } : {}),
      });
    } catch (cause) {
      if (cause instanceof DOMException && cause.name === "AbortError")
        throw cause;
      throw new ApiError({
        code: "NETWORK_ERROR",
        message:
          "Could not reach the Blanket Run API. Check your connection and try again.",
        status: 0,
      });
    }

    let body: unknown = undefined;
    const text = await response.text();
    if (text) {
      try {
        body = JSON.parse(text) as unknown;
      } catch {
        body = undefined;
      }
    }

    if (!response.ok) {
      if (response.status === 401 && !retriedAfterRefresh) {
        const refreshed = await tryRefreshSession();
        if (refreshed) {
          return request<T>(path, options, true);
        }
      }
      const parsed = parseErrorBody(body);
      throw new ApiError({
        code: parsed.code,
        message: parsed.message,
        status: response.status,
        details: parsed.details,
        ...(parsed.requestId ? { requestId: parsed.requestId } : {}),
      });
    }

    if (!isRecord(body) || !("data" in body)) {
      throw new ApiError({
        code: "UNKNOWN_ERROR",
        message: "The API returned an unexpected response.",
        status: response.status,
      });
    }

    const meta = isRecord(body.meta) ? (body.meta as ApiMeta) : {};
    return { data: body.data as T, meta };
  }

  return {
    baseUrl,
    request,
    async requestData<T>(
      path: string,
      options?: ApiRequestOptions,
    ): Promise<T> {
      const envelope = await request<T>(path, options);
      return envelope.data;
    },
  };
}

export function getErrorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error) return error.message;
  return "Something went wrong. Please try again.";
}

export function getFieldErrors(error: unknown): Record<string, string> {
  if (!(error instanceof ApiError)) return {};
  const result: Record<string, string> = {};
  for (const detail of error.details) {
    if (detail.field && !result[detail.field]) {
      result[detail.field] = detail.message;
    }
  }
  return result;
}
