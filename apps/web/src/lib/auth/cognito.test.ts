import { describe, expect, it, vi } from "vitest";
import {
  cognitoRefreshSession,
  cognitoSignIn,
  cognitoSignOut,
  decodeJwtPayload,
  isCognitoConfigured,
  isSessionExpired,
  sessionFromTokens,
} from "@/lib/auth/cognito";
import type { StoredSession } from "@/lib/auth/storage";

function base64Url(value: unknown): string {
  const json = JSON.stringify(value);
  return Buffer.from(json, "utf8").toString("base64url");
}

function token(payload: Record<string, unknown>): string {
  return `${base64Url({ alg: "none", typ: "JWT" })}.${base64Url(payload)}.sig`;
}

const env = {
  NEXT_PUBLIC_COGNITO_CLIENT_ID: "client-123",
  NEXT_PUBLIC_COGNITO_REGION: "ap-south-1",
} as unknown as NodeJS.ProcessEnv;

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

describe("Cognito token handling", () => {
  it("maps ID token claims and token expiry into a stored session", () => {
    const idToken = token({
      sub: "sub-1",
      email: "donor@example.test",
      name: "Asha",
      "custom:role": "DONOR",
      exp: 1000,
    });
    const session = sessionFromTokens(
      {
        IdToken: idToken,
        AccessToken: "access-1",
        RefreshToken: "refresh-1",
        ExpiresIn: 3600,
      },
      1_000_000,
    );
    expect(session).toMatchObject({
      token: idToken,
      accessToken: "access-1",
      refreshToken: "refresh-1",
      userId: "sub-1",
      email: "donor@example.test",
      name: "Asha",
      role: "DONOR",
      expiresAt: 4_600_000,
    });
  });

  it("rejects tokens without a known role instead of assigning a fallback", () => {
    expect(() =>
      sessionFromTokens({
        IdToken: token({
          sub: "sub-1",
          email: "user@example.test",
          "custom:role": "UNKNOWN",
        }),
        AccessToken: "access",
      }),
    ).toThrow(/no valid role/i);
    expect(() =>
      sessionFromTokens({
        IdToken: token({ sub: "sub-1", email: "user@example.test" }),
        AccessToken: "access",
      }),
    ).toThrow(/no valid role/i);
  });

  it("rejects malformed tokens and missing tokens", () => {
    expect(() => decodeJwtPayload("not-a-jwt")).toThrow();
    expect(() => sessionFromTokens({})).toThrow(/valid tokens/i);
    expect(() => decodeJwtPayload(token({ sub: "x" }))).not.toThrow();
  });

  it("detects expired sessions with a safety skew", () => {
    const base = {
      token: "t",
      userId: "u",
      name: "U",
      email: "u@example.test",
      role: "DONOR" as const,
    };
    expect(isSessionExpired({ ...base, expiresAt: 5_000 }, 30_000, 1_000)).toBe(
      true,
    );
    expect(
      isSessionExpired({ ...base, expiresAt: 100_000 }, 30_000, 1_000),
    ).toBe(false);
  });
});

describe("Cognito API calls", () => {
  it("signs in with USER_PASSWORD_AUTH and returns the mapped session", async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse({
        AuthenticationResult: {
          IdToken: token({
            sub: "sub-1",
            email: "donor@example.test",
            "custom:role": "DONOR",
          }),
          AccessToken: "access-1",
          RefreshToken: "refresh-1",
          ExpiresIn: 3600,
        },
      }),
    );
    const session = await cognitoSignIn("donor@example.test", "Secret123", {
      env,
      fetchImpl: fetchImpl as unknown as typeof fetch,
      now: () => 10_000,
    });
    expect(session.role).toBe("DONOR");
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(url).toBe("https://cognito-idp.ap-south-1.amazonaws.com/");
    expect(init.method).toBe("POST");
    expect(JSON.parse(String(init.body))).toEqual({
      AuthFlow: "USER_PASSWORD_AUTH",
      ClientId: "client-123",
      AuthParameters: {
        USERNAME: "donor@example.test",
        PASSWORD: "Secret123",
      },
    });
  });

  it("does not invent a session when sign-in fails", async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse({ __type: "NotAuthorizedException" }, 400),
    );
    await expect(
      cognitoSignIn("donor@example.test", "wrong", {
        env,
        fetchImpl: fetchImpl as unknown as typeof fetch,
      }),
    ).rejects.toMatchObject({ status: 401 });
  });

  it("refreshes with REFRESH_TOKEN_AUTH and keeps the account scope", async () => {
    const current: StoredSession = {
      token: "old",
      userId: "sub-1",
      name: "Asha",
      email: "donor@example.test",
      role: "DONOR",
      refreshToken: "refresh-1",
      orgId: "org-1",
      centreId: "centre-1",
    };
    const fetchImpl = vi.fn(async () =>
      jsonResponse({
        AuthenticationResult: {
          IdToken: token({
            sub: "sub-1",
            email: "donor@example.test",
            "custom:role": "DONOR",
          }),
          AccessToken: "access-2",
          ExpiresIn: 3600,
        },
      }),
    );
    const refreshed = await cognitoRefreshSession(current, {
      env,
      fetchImpl: fetchImpl as unknown as typeof fetch,
      now: () => 10_000,
    });
    expect(refreshed.refreshToken).toBe("refresh-1");
    expect(refreshed.orgId).toBe("org-1");
    expect(refreshed.centreId).toBe("centre-1");
    const [, init] = fetchImpl.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(JSON.parse(String(init.body))).toMatchObject({
      AuthFlow: "REFRESH_TOKEN_AUTH",
    });
  });

  it("calls GlobalSignOut when an access token is available", async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({}));
    await cognitoSignOut("access-1", {
      env,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    const [, init] = fetchImpl.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(JSON.parse(String(init.body))).toEqual({ AccessToken: "access-1" });
  });

  it("reports Cognito configuration from environment variables", () => {
    expect(isCognitoConfigured()).toBe(false);
    const previous = process.env.NEXT_PUBLIC_COGNITO_CLIENT_ID;
    process.env.NEXT_PUBLIC_COGNITO_CLIENT_ID = "configured-client";
    try {
      expect(isCognitoConfigured()).toBe(true);
    } finally {
      if (previous === undefined)
        delete process.env.NEXT_PUBLIC_COGNITO_CLIENT_ID;
      else process.env.NEXT_PUBLIC_COGNITO_CLIENT_ID = previous;
    }
  });
});
