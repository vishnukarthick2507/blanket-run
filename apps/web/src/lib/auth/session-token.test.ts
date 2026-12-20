import { describe, it, expect, vi, beforeAll, afterAll } from "vitest";
import { generateKeyPair, exportJWK, SignJWT } from "jose";
import { verifyIdToken } from "@/lib/auth/session-token";

let privateKey: CryptoKey;
let jwksBody: string;
const env = {
  COGNITO_REGION: "ap-south-1",
  COGNITO_USER_POOL_ID: "ap-south-1_qi3gCGx1f",
  COGNITO_CLIENT_ID: "2fbhe8vbckf061veoa6f2dqql7",
} as any;

const issuer =
  "https://cognito-idp.ap-south-1.amazonaws.com/ap-south-1_qi3gCGx1f";
const audience = "2fbhe8vbckf061veoa6f2dqql7";

function makeFetch(body: string): typeof fetch {
  return vi.fn(
    async () =>
      new Response(body, { headers: { "content-type": "application/json" } }),
  );
}

beforeAll(async () => {
  const { publicKey, privateKey: pk } = await generateKeyPair("RS256", {
    modulusLength: 2048,
  });
  privateKey = pk;
  const jwk = await exportJWK(publicKey);
  jwk.kid = "test-key";
  jwk.alg = "RS256";
  jwk.use = "sig";
  jwksBody = JSON.stringify({ keys: [jwk] });
  vi.stubGlobal("fetch", makeFetch(jwksBody));
});

afterAll(() => {
  vi.unstubAllGlobals();
});

async function signToken(
  overrides: Record<string, unknown> = {},
): Promise<string> {
  const defaults: Record<string, unknown> = {
    sub: "sub-1",
    email: "donor@example.test",
    "custom:role": "DONOR",
    token_use: "id",
  };
  const claims = { ...defaults, ...overrides };
  const expSeconds =
    typeof claims.exp === "number"
      ? (claims.exp as number)
      : Math.floor(Date.now() / 1000) + 3600;
  // Remove exp from claims so SignJWT doesn't conflict with setExpirationTime.
  delete claims.exp;
  const token = await new SignJWT(claims)
    .setProtectedHeader({ alg: "RS256", kid: "test-key" })
    .setIssuer(overrides.iss ? (overrides.iss as string) : issuer)
    .setAudience(overrides.aud ? (overrides.aud as string) : audience)
    .setSubject((claims.sub as string | undefined) ?? "sub-1")
    .setExpirationTime(expSeconds)
    .sign(privateKey);
  return token;
}

describe("verifyIdToken", () => {
  it("accepts a valid ID token and returns no token values", async () => {
    const token = await signToken();
    const result = await verifyIdToken(token, env);
    expect(result.userId).toBe("sub-1");
    expect(result.email).toBe("donor@example.test");
    expect(result.role).toBe("DONOR");
    expect(typeof result.expiresAt).toBe("number");
    // Ensure no token fields leaked.
    expect((result as any).token).toBeUndefined();
    expect((result as any).accessToken).toBeUndefined();
    expect((result as any).refreshToken).toBeUndefined();
  });

  it("rejects tokens with invalid signature", async () => {
    const token = await signToken();
    // Tamper with the signature.
    const parts = token.split(".");
    parts[2] = (parts[2] as string).slice(0, -4) + "AAAA";
    const tampered = parts.join(".");
    await expect(verifyIdToken(tampered, env)).rejects.toThrow();
  });

  it("rejects tokens with wrong token_use", async () => {
    const token = await signToken({ token_use: "access" });
    await expect(verifyIdToken(token, env)).rejects.toThrow(
      "INVALID_TOKEN_USE",
    );
  });

  it("rejects expired tokens", async () => {
    const token = await signToken({
      exp: Math.floor(Date.now() / 1000) - 3600,
    });
    await expect(verifyIdToken(token, env)).rejects.toThrow();
  });

  it("rejects tokens with wrong issuer", async () => {
    const token = await signToken({
      iss: "https://cognito-idp.us-east-1.amazonaws.com/other-pool",
    });
    await expect(verifyIdToken(token, env)).rejects.toThrow();
  });

  it("rejects tokens with wrong audience", async () => {
    const token = await signToken({ aud: "wrong-client-id" });
    await expect(verifyIdToken(token, env)).rejects.toThrow();
  });

  it("throws COGNITO_NOT_CONFIGURED when env is missing", async () => {
    await expect(verifyIdToken("anything", {} as any)).rejects.toThrow(
      "COGNITO_NOT_CONFIGURED",
    );
  });
});
