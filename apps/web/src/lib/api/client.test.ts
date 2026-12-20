import { describe, expect, it, vi } from "vitest";
import {
  ApiError,
  buildQueryString,
  createApiClient,
  getErrorMessage,
  getFieldErrors,
} from "@/lib/api/client";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

describe("buildQueryString", () => {
  it("drops empty values and keeps the others", () => {
    expect(
      buildQueryString({
        scope: "open",
        status: undefined,
        nextToken: null,
        pageSize: 20,
        flag: false,
      }),
    ).toBe("?scope=open&pageSize=20&flag=false");
  });

  it("returns an empty string when there is nothing to send", () => {
    expect(buildQueryString({})).toBe("");
    expect(buildQueryString(undefined)).toBe("");
  });
});

describe("createApiClient", () => {
  it("rejects when the base URL is missing", async () => {
    const client = createApiClient({
      baseUrl: undefined,
      getToken: () => null,
    });
    await expect(client.request("/v1/me")).rejects.toMatchObject({
      code: "NOT_IMPLEMENTED",
    });
  });

  it("sends the bearer token, unwraps data, and exposes meta", async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse({
        data: { items: [1, 2], nextToken: null },
        meta: { requestId: "req_1", nextToken: "abc" },
      }),
    );
    const client = createApiClient({
      baseUrl: "https://api.example.test/",
      getToken: () => "token-123",
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });

    const envelope = await client.request<{ items: number[] }>(
      "/v1/donations",
      {
        query: { scope: "mine" },
        idempotencyKey: "idem-1",
      },
    );

    expect(envelope.data).toEqual({ items: [1, 2], nextToken: null });
    expect(envelope.meta.nextToken).toBe("abc");
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(url).toBe("https://api.example.test/v1/donations?scope=mine");
    const headers = init.headers as Headers;
    expect(headers.get("Authorization")).toBe("Bearer token-123");
    expect(headers.get("X-Idempotency-Key")).toBe("idem-1");
  });

  it("maps the documented error envelope to ApiError with field details", async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse(
        {
          error: {
            code: "VALIDATION_ERROR",
            message: "The request is invalid.",
            details: [{ field: "quantity", message: "Must be positive." }],
          },
          meta: { requestId: "req_2" },
        },
        400,
      ),
    );
    const client = createApiClient({
      baseUrl: "https://api.example.test",
      getToken: () => null,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });

    await expect(
      client.request("/v1/donations", { method: "POST", body: {} }),
    ).rejects.toMatchObject({
      code: "VALIDATION_ERROR",
      status: 400,
      requestId: "req_2",
    });

    try {
      await client.request("/v1/donations", { method: "POST", body: {} });
    } catch (error) {
      expect(error).toBeInstanceOf(ApiError);
      expect(getFieldErrors(error)).toEqual({ quantity: "Must be positive." });
      expect(getErrorMessage(error)).toBe("The request is invalid.");
    }
  });

  it("returns a network error when fetch fails", async () => {
    const fetchImpl = vi.fn(async () => {
      throw new TypeError("Failed to fetch");
    });
    const client = createApiClient({
      baseUrl: "https://api.example.test",
      getToken: () => null,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    await expect(client.request("/v1/me")).rejects.toMatchObject({
      code: "NETWORK_ERROR",
    });
  });

  it("rejects a success response without a data envelope", async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({ status: "ok" }));
    const client = createApiClient({
      baseUrl: "https://api.example.test",
      getToken: () => null,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    await expect(client.request("/v1/me")).rejects.toMatchObject({
      code: "UNKNOWN_ERROR",
    });
  });
});
