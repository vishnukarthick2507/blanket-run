import { ApiError } from "@/lib/api/client";
import type { Role } from "@/lib/types";
import type { StoredSession } from "./storage";

/** Roles the backend understands. The frontend never chooses or assigns one. */
export const KNOWN_ROLES: readonly Role[] = [
  "DONOR",
  "NGO_ADMIN",
  "CENTRE_STAFF",
  "SHELTER_STAFF",
  "VOLUNTEER",
  "PLATFORM_ADMIN",
];
export function isKnownRole(value: unknown): value is Role {
  return (
    typeof value === "string" &&
    (KNOWN_ROLES as readonly string[]).includes(value)
  );
}

export interface CognitoConfig {
  region: string;
  clientId: string;
}

export function getCognitoConfig(
  env?: NodeJS.ProcessEnv,
): CognitoConfig | null {
  // Use direct references so Next.js can inline NEXT_PUBLIC_* values in the
  // browser bundle. An optional injected env keeps this helper testable.
  const clientId = (
    env?.NEXT_PUBLIC_COGNITO_CLIENT_ID ??
    process.env.NEXT_PUBLIC_COGNITO_CLIENT_ID
  )?.trim();
  if (!clientId) return null;
  const region = (
    env?.NEXT_PUBLIC_COGNITO_REGION ??
    process.env.NEXT_PUBLIC_COGNITO_REGION
  )?.trim() || "ap-south-1";
  return { region, clientId };
}

export function isCognitoConfigured(): boolean {
  return getCognitoConfig() !== null;
}

/** Check whether the session has expired (with a default safety skew). */
export function isSessionExpired(
  session: { expiresAt?: number },
  nowMs: number = Date.now(),
  skewMs: number = 60_000,
): boolean {
  if (typeof session.expiresAt !== "number") return true;
  return nowMs + skewMs >= session.expiresAt;
}

export interface CognitoAuthResult {
  AccessToken?: string;
  IdToken?: string;
  RefreshToken?: string;
  ExpiresIn?: number;
  TokenType?: string;
}

interface CognitoResponse {
  AuthenticationResult?: CognitoAuthResult;
  ChallengeName?: string;
}

interface RequestOptions {
  fetchImpl?: typeof fetch;
  env?: NodeJS.ProcessEnv;
  now?: () => number;
}

export function decodeJwtPayload(token: string): Record<string, unknown> {
  const parts = token.split(".");
  if (parts.length !== 3 || !parts[1]) {
    throw new ApiError({
      code: "UNAUTHENTICATED",
      message: "Sign-in returned an invalid token.",
      status: 401,
    });
  }
  try {
    const base64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, "=");
    const decoded =
      typeof atob === "function"
        ? atob(padded)
        : Buffer.from(padded, "base64").toString("utf8");
    const payload = JSON.parse(decoded) as unknown;
    if (
      typeof payload !== "object" ||
      payload === null ||
      Array.isArray(payload)
    ) {
      throw new Error("Invalid payload");
    }
    return payload as Record<string, unknown>;
  } catch {
    throw new ApiError({
      code: "UNAUTHENTICATED",
      message: "Sign-in returned an invalid token.",
      status: 401,
    });
  }
}

export function sessionFromTokens(
  result: CognitoAuthResult,
  nowMs: number = Date.now(),
): StoredSession {
  if (!result.IdToken || !result.AccessToken) {
    throw new ApiError({
      code: "UNAUTHENTICATED",
      message: "Sign-in response did not include valid tokens.",
      status: 401,
    });
  }
  const payload = decodeJwtPayload(result.IdToken);
  const userId = payload.sub;
  const email = payload.email;
  const role = payload["custom:role"];
  if (typeof userId !== "string" || !userId) {
    throw new ApiError({
      code: "UNAUTHENTICATED",
      message: "Sign-in token has no subject.",
      status: 401,
    });
  }
  if (typeof email !== "string" || !email) {
    throw new ApiError({
      code: "UNAUTHENTICATED",
      message: "Sign-in token has no email address.",
      status: 401,
    });
  }
  if (!isKnownRole(role)) {
    // Never assign a fallback or privileged role in the browser.
    throw new ApiError({
      code: "UNAUTHENTICATED",
      message:
        "Your account has no valid role assigned. Contact an administrator.",
      status: 401,
    });
  }
  const expiresAt =
    typeof result.ExpiresIn === "number" && result.ExpiresIn > 0
      ? nowMs + result.ExpiresIn * 1000
      : typeof payload.exp === "number"
        ? payload.exp * 1000
        : nowMs + 3600 * 1000;
  return {
    // The ID token carries email and custom:role claims needed by the API.
    token: result.IdToken,
    accessToken: result.AccessToken,
    ...(result.RefreshToken ? { refreshToken: result.RefreshToken } : {}),
    expiresAt,
    userId,
    name:
      typeof payload.name === "string" && payload.name ? payload.name : email,
    email,
    role,
  };
}

function mapCognitoError(
  type: string | undefined,
  message: string | undefined,
  fallback: string,
): string {
  const errorType = (type ?? "").split("#").pop() ?? "";
  switch (errorType) {
    case "UsernameExistsException":
      return "An account with this email already exists. Try signing in instead.";
    case "UserNotConfirmedException":
      return "Your account is not confirmed yet. Check your email for the verification code.";
    case "NotAuthorizedException":
      return "Email or password is not correct.";
    case "InvalidPasswordException":
      return message || "Password does not meet the requirements.";
    case "CodeMismatchException":
      return "The verification code is incorrect.";
    case "ExpiredCodeException":
      return "The verification code has expired. Request a new one.";
    case "LimitExceededException":
    case "TooManyRequestsException":
      return "Too many attempts. Please try again later.";
    case "UserNotFoundException":
      return "Email or password is not correct.";
    case "InvalidParameterException":
      return message || "Invalid input. Check your details and try again.";
    case "NetworkError":
      return "Could not reach the sign-in service. Check your connection and try again.";
    default:
      return message || fallback;
  }
}

async function cognitoRequest(
  config: CognitoConfig,
  target: string,
  body: Record<string, unknown>,
  fetchImpl: typeof fetch,
  errorMessage: string,
): Promise<Record<string, unknown>> {
  let response: Response;
  try {
    response = await fetchImpl(
      `https://cognito-idp.${config.region}.amazonaws.com/`,
      {
        method: "POST",
        headers: {
          "content-type": "application/x-amz-json-1.1",
          "x-amz-target": `AWSCognitoIdentityProviderService.${target}`,
        },
        body: JSON.stringify(body),
      },
    );
  } catch {
    throw new ApiError({
      code: "NETWORK_ERROR",
      message:
        "Could not reach the sign-in service. Check your connection and try again.",
      status: 0,
    });
  }
  const text = await response.text();
  let parsed: Record<string, unknown> = {};
  if (text) {
    try {
      const value = JSON.parse(text) as unknown;
      if (
        typeof value === "object" &&
        value !== null &&
        !Array.isArray(value)
      ) {
        parsed = value as Record<string, unknown>;
      }
    } catch {
      parsed = {};
    }
  }
  if (!response.ok) {
    const cognitoType =
      typeof parsed.__type === "string" ? parsed.__type : undefined;
    const cognitoMessage =
      typeof parsed.message === "string" ? parsed.message : undefined;
    const mapped = mapCognitoError(cognitoType, cognitoMessage, errorMessage);
    // During sign-in, hide user-existence details but still surface
    // account-status problems (unconfirmed, disabled) and rate limiting.
    const isSignIn = target === "InitiateAuth";
    let message = mapped;
    if (isSignIn) {
      const errorType = (cognitoType ?? "").split("#").pop() ?? "";
      if (
        errorType === "UserNotFoundException" ||
        errorType === "NotAuthorizedException"
      ) {
        message = "Email or password is not correct.";
      }
    }
    throw new ApiError({
      code: "UNAUTHENTICATED",
      message,
      status: response.status === 429 ? 429 : 401,
    });
  }
  return parsed;
}

export async function cognitoSignIn(
  email: string,
  password: string,
  options: RequestOptions = {},
): Promise<StoredSession> {
  const config = getCognitoConfig(options.env);
  if (!config) {
    throw new ApiError({
      code: "NOT_IMPLEMENTED",
      message:
        "Cognito is not configured. Set NEXT_PUBLIC_COGNITO_CLIENT_ID and NEXT_PUBLIC_COGNITO_REGION.",
      status: 501,
    });
  }
  const data = (await cognitoRequest(
    config,
    "InitiateAuth",
    {
      AuthFlow: "USER_PASSWORD_AUTH",
      ClientId: config.clientId,
      AuthParameters: { USERNAME: email, PASSWORD: password },
    },
    options.fetchImpl ?? fetch,
    "Email or password is not correct.",
  )) as CognitoResponse;
  if (data.ChallengeName) {
    throw new ApiError({
      code: "UNAUTHENTICATED",
      message:
        "This account needs an additional sign-in step that is not supported yet.",
      status: 401,
    });
  }
  if (!data.AuthenticationResult) {
    throw new ApiError({
      code: "UNAUTHENTICATED",
      message: "Sign-in did not complete. Try again.",
      status: 401,
    });
  }
  return sessionFromTokens(
    data.AuthenticationResult,
    options.now ? options.now() : Date.now(),
  );
}

export async function cognitoRefreshSession(
  current: StoredSession,
  options: RequestOptions = {},
): Promise<StoredSession> {
  if (!current.refreshToken) {
    throw new ApiError({
      code: "UNAUTHENTICATED",
      message: "Your session has expired. Sign in again.",
      status: 401,
    });
  }
  const config = getCognitoConfig(options.env);
  if (!config) {
    throw new ApiError({
      code: "NOT_IMPLEMENTED",
      message:
        "Cognito is not configured. Set NEXT_PUBLIC_COGNITO_CLIENT_ID and NEXT_PUBLIC_COGNITO_REGION.",
      status: 501,
    });
  }
  const data = (await cognitoRequest(
    config,
    "InitiateAuth",
    {
      AuthFlow: "REFRESH_TOKEN_AUTH",
      ClientId: config.clientId,
      AuthParameters: { REFRESH_TOKEN: current.refreshToken },
    },
    options.fetchImpl ?? fetch,
    "Your session has expired. Sign in again.",
  )) as CognitoResponse;
  if (!data.AuthenticationResult) {
    throw new ApiError({
      code: "UNAUTHENTICATED",
      message: "Your session has expired. Sign in again.",
      status: 401,
    });
  }
  const refreshed = sessionFromTokens(
    {
      ...data.AuthenticationResult,
      RefreshToken:
        data.AuthenticationResult.RefreshToken ?? current.refreshToken,
    },
    options.now ? options.now() : Date.now(),
  );
  if (current.userId && refreshed.userId !== current.userId) {
    throw new ApiError({
      code: "UNAUTHENTICATED",
      message: "Session refresh returned a different account. Sign in again.",
      status: 401,
    });
  }
  // Keep trusted display and scope details already loaded by the frontend.
  return {
    ...refreshed,
    name: current.name || refreshed.name,
    ...(current.orgId ? { orgId: current.orgId } : {}),
    ...(current.centreId ? { centreId: current.centreId } : {}),
    ...(current.centreName ? { centreName: current.centreName } : {}),
    ...(current.shelterId ? { shelterId: current.shelterId } : {}),
    ...(current.shelterName ? { shelterName: current.shelterName } : {}),
  };
}

export async function cognitoSignOut(
  accessToken: string | undefined,
  options: RequestOptions = {},
): Promise<void> {
  const config = getCognitoConfig(options.env);
  if (!config || !accessToken) return;
  await cognitoRequest(
    config,
    "GlobalSignOut",
    { AccessToken: accessToken },
    options.fetchImpl ?? fetch,
    "Sign-out could not revoke the remote session.",
  );
}

function createSignUpUsername(): string {
  const random =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  return `br-${random}`;
}

export async function cognitoSignUp(
  email: string,
  password: string,
  name: string,
  role: "DONOR" | "VOLUNTEER" = "DONOR",
  options: RequestOptions = {},
): Promise<void> {
  const config = getCognitoConfig(options.env);
  if (!config) {
    throw new ApiError({
      code: "NOT_IMPLEMENTED",
      message:
        "Cognito is not configured. Set NEXT_PUBLIC_COGNITO_CLIENT_ID and NEXT_PUBLIC_COGNITO_REGION.",
      status: 501,
    });
  }
  await cognitoRequest(
    config,
    "SignUp",
    {
      ClientId: config.clientId,
      // The pool uses email as an alias, so the Cognito username must not be
      // in email format. Sign-in and recovery use the email alias.
      Username: createSignUpUsername(),
      Password: password,
      UserAttributes: [
        { Name: "email", Value: email },
        { Name: "name", Value: name },
      ],
      ClientMetadata: { requestedRole: role },
    },
    options.fetchImpl ?? fetch,
    "Sign-up failed. Check your details and try again.",
  );
}

export async function cognitoConfirmSignUp(
  email: string,
  code: string,
  options: RequestOptions & {
    requestedRole?: "DONOR" | "VOLUNTEER";
  } = {},
): Promise<void> {
  const config = getCognitoConfig(options.env);
  if (!config) {
    throw new ApiError({
      code: "NOT_IMPLEMENTED",
      message:
        "Cognito is not configured. Set NEXT_PUBLIC_COGNITO_CLIENT_ID and NEXT_PUBLIC_COGNITO_REGION.",
      status: 501,
    });
  }
  await cognitoRequest(
    config,
    "ConfirmSignUp",
    {
      ClientId: config.clientId,
      Username: email,
      ConfirmationCode: code,
      ClientMetadata: {
        requestedRole: options.requestedRole ?? "DONOR",
      },
    },
    options.fetchImpl ?? fetch,
    "Confirmation code is invalid or expired.",
  );
}

export async function cognitoResendConfirmationCode(
  email: string,
  options: RequestOptions = {},
): Promise<void> {
  const config = getCognitoConfig(options.env);
  if (!config) {
    throw new ApiError({
      code: "NOT_IMPLEMENTED",
      message:
        "Cognito is not configured. Set NEXT_PUBLIC_COGNITO_CLIENT_ID and NEXT_PUBLIC_COGNITO_REGION.",
      status: 501,
    });
  }
  await cognitoRequest(
    config,
    "ResendConfirmationCode",
    {
      ClientId: config.clientId,
      Username: email,
    },
    options.fetchImpl ?? fetch,
    "Could not resend the confirmation code.",
  );
}

export async function cognitoForgotPassword(
  email: string,
  options: RequestOptions = {},
): Promise<void> {
  const config = getCognitoConfig(options.env);
  if (!config) {
    throw new ApiError({
      code: "NOT_IMPLEMENTED",
      message:
        "Cognito is not configured. Set NEXT_PUBLIC_COGNITO_CLIENT_ID and NEXT_PUBLIC_COGNITO_REGION.",
      status: 501,
    });
  }
  await cognitoRequest(
    config,
    "ForgotPassword",
    {
      ClientId: config.clientId,
      Username: email,
    },
    options.fetchImpl ?? fetch,
    "Could not start password recovery.",
  );
}

export async function cognitoConfirmForgotPassword(
  email: string,
  code: string,
  newPassword: string,
  options: RequestOptions = {},
): Promise<void> {
  const config = getCognitoConfig(options.env);
  if (!config) {
    throw new ApiError({
      code: "NOT_IMPLEMENTED",
      message:
        "Cognito is not configured. Set NEXT_PUBLIC_COGNITO_CLIENT_ID and NEXT_PUBLIC_COGNITO_REGION.",
      status: 501,
    });
  }
  await cognitoRequest(
    config,
    "ConfirmForgotPassword",
    {
      ClientId: config.clientId,
      Username: email,
      ConfirmationCode: code,
      Password: newPassword,
    },
    options.fetchImpl ?? fetch,
    "Password reset failed. The code may be invalid or expired.",
  );
}
