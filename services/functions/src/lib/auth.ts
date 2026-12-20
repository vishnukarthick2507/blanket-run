// Authentication: verify Cognito JWTs and extract the principal.
// The payload verifier is injectable so tests can exercise invalid/expired
// tokens without a live Cognito user pool.

import { createRemoteJWKSet, jwtVerify, type JWTPayload } from "jose";

import type { AppConfig } from "./config.js";
import { UnauthorizedError } from "./errors.js";

export interface Principal {
  userId: string; // Cognito sub
  email?: string;
  role?: string;
  groups: string[];
  tokenUse: "access" | "id";
}

export interface TokenVerifier {
  verify(token: string): Promise<Principal>;
}

export type JwtPayloadVerifier = (token: string) => Promise<JWTPayload>;

export class CognitoTokenVerifier implements TokenVerifier {
  private jwks: ReturnType<typeof createRemoteJWKSet> | null = null;

  constructor(
    private readonly config: AppConfig,
    private readonly payloadVerifier?: JwtPayloadVerifier,
  ) {}

  private getJwks() {
    if (!this.jwks) {
      this.jwks = createRemoteJWKSet(new URL(this.config.cognitoJwksUrl));
    }
    return this.jwks;
  }

  async verify(token: string): Promise<Principal> {
    if (!token) throw new UnauthorizedError("Missing access token.");
    if (!this.config.cognitoIssuer || !this.config.cognitoJwksUrl) {
      throw new UnauthorizedError("Authentication is not configured.");
    }
    let payload: JWTPayload;
    try {
      if (this.payloadVerifier) {
        payload = await this.payloadVerifier(token);
      } else {
        const result = await jwtVerify(token, this.getJwks(), {
          issuer: this.config.cognitoIssuer,
        });
        payload = result.payload;
      }
    } catch {
      throw new UnauthorizedError("Invalid or expired token.");
    }

    const sub = payload.sub;
    if (!sub) throw new UnauthorizedError("Token has no subject.");

    const clientId = payload.client_id ?? payload.aud;
    if (
      this.config.cognitoClientId &&
      clientId !== this.config.cognitoClientId
    ) {
      throw new UnauthorizedError("Token audience mismatch.");
    }

    const tokenUse = payload.token_use;
    if (tokenUse !== "access" && tokenUse !== "id") {
      throw new UnauthorizedError("Invalid token use.");
    }

    const principal: Principal = {
      userId: sub,
      groups: Array.isArray(payload["cognito:groups"])
        ? (payload["cognito:groups"] as string[])
        : [],
      tokenUse: tokenUse as "access" | "id",
    };
    if (typeof payload.email === "string") principal.email = payload.email;
    if (typeof payload["custom:role"] === "string")
      principal.role = payload["custom:role"] as string;
    return principal;
  }
}

// Test-friendly verifier that accepts a pre-shared secret-less token format:
// "test:<userId>:<role>" — only used when COGNITO is not configured (dev/test).
export class DevTokenVerifier implements TokenVerifier {
  async verify(token: string): Promise<Principal> {
    if (process.env.STAGE === "prod") {
      throw new UnauthorizedError(
        "Development tokens are not allowed in production.",
      );
    }
    if (!token.startsWith("test:")) {
      throw new UnauthorizedError("Invalid dev token.");
    }
    const parts = token.split(":");
    const userId = parts[1];
    const role = parts[2];
    if (!userId) throw new UnauthorizedError("Invalid dev token.");
    const principal: Principal = { userId, groups: [], tokenUse: "access" };
    if (role) principal.role = role;
    return principal;
  }
}

export function createVerifier(config: AppConfig): TokenVerifier {
  const isProd = config.stage === "prod";
  if (isProd) {
    if (
      !config.cognitoUserPoolId ||
      !config.cognitoIssuer ||
      !config.cognitoJwksUrl ||
      !config.cognitoClientId
    ) {
      throw new UnauthorizedError(
        "Authentication is not configured for this environment.",
      );
    }
  }
  if (config.cognitoUserPoolId && config.cognitoJwksUrl) {
    return new CognitoTokenVerifier(config);
  }
  if (isProd) {
    throw new UnauthorizedError(
      "Authentication is not configured for this environment.",
    );
  }
  return new DevTokenVerifier();
}
