import { createRemoteJWKSet, jwtVerify } from "jose";
import type { StoredSession } from "./storage";

/**
 * Resolves Cognito configuration from environment variables,
 * preferring server-side env vars over NEXT_PUBLIC_ fallbacks,
 * matching the original route logic.
 */
export function resolveCognitoConfig(
  env: NodeJS.ProcessEnv = process.env,
): { region: string; userPoolId: string; clientId: string } | null {
  const region =
    env.COGNITO_REGION?.trim() ||
    env.NEXT_PUBLIC_COGNITO_REGION?.trim() ||
    "ap-south-1";
  const userPoolId =
    env.COGNITO_USER_POOL_ID?.trim() ||
    env.NEXT_PUBLIC_COGNITO_USER_POOL_ID?.trim();
  const clientId =
    env.COGNITO_CLIENT_ID?.trim() || env.NEXT_PUBLIC_COGNITO_CLIENT_ID?.trim();

  if (!userPoolId || !clientId) return null;

  return { region, userPoolId, clientId };
}

/**
 * Verifies a Cognito ID token and returns minimal payload fields.
 * Throws on invalid signature, wrong issuer, wrong audience, expired token,
 * or wrong token_use. Does NOT return any secret values.
 */
export async function verifyIdToken(
  token: string,
  env: NodeJS.ProcessEnv = process.env,
): Promise<{
  userId: string;
  name?: string | undefined;
  email?: string | undefined;
  role?: unknown;
  expiresAt: number;
}> {
  const config = resolveCognitoConfig(env);
  if (!config) {
    throw new Error("COGNITO_NOT_CONFIGURED");
  }

  const { region, userPoolId, clientId } = config;
  const issuer = `https://cognito-idp.${region}.amazonaws.com/${userPoolId}`;
  const jwksUrl = `${issuer}/.well-known/jwks.json`;
  const jwks = createRemoteJWKSet(new URL(jwksUrl));

  try {
    const { payload } = await jwtVerify(token, jwks, {
      issuer,
      audience: clientId,
    });

    // Verify token purpose: must be an ID token.
    if (payload.token_use !== "id") {
      throw new Error("INVALID_TOKEN_USE");
    }

    // Verify expiry explicitly (jose also checks, but be explicit).
    if (typeof payload.exp !== "number" || payload.exp * 1000 <= Date.now()) {
      throw new Error("TOKEN_EXPIRED");
    }

    const email = payload.email as string | undefined;
    const name = typeof payload.name === "string" ? payload.name : undefined;
    return {
      userId: payload.sub as string,
      ...(name !== undefined ? { name } : {}),
      ...(email !== undefined ? { email } : {}),
      role: payload["custom:role"],
      expiresAt: payload.exp * 1000,
    };
  } catch (err) {
    // Re-throw with descriptive type for the route to map to status codes.
    const message =
      err instanceof Error ? err.message : "Unknown verification error";
    throw new Error(message);
  }
}
