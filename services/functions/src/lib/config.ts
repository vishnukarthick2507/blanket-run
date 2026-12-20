// Runtime configuration loaded from environment variables.
// No secrets are hard-coded. Missing required values throw at startup.

export interface AppConfig {
  tableName: string;
  region: string;
  stage: string;
  cognitoUserPoolId: string;
  cognitoClientId: string;
  cognitoIssuer: string;
  cognitoJwksUrl: string;
  allowedOrigins: string[];
  evidenceBucketName: string;
}

function required(name: string): string {
  const value = process.env[name];
  if (!value || !value.trim()) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value.trim();
}

export function parseAllowedOrigins(
  raw: string | undefined,
  stage = "dev",
): string[] {
  const origins = (raw ?? "http://localhost:3000")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
    .map((origin) => {
      if (origin === "*") {
        throw new Error("Wildcard CORS origin is not allowed.");
      }
      let url: URL;
      try {
        url = new URL(origin);
      } catch {
        throw new Error(`Invalid CORS origin: ${origin}`);
      }
      if (url.protocol !== "http:" && url.protocol !== "https:") {
        throw new Error(`CORS origin must use http or https: ${origin}`);
      }
      if (url.pathname !== "/" && url.pathname !== "") {
        throw new Error(`CORS origin must not contain a path: ${origin}`);
      }
      if (
        stage === "prod" &&
        (url.hostname === "localhost" || url.hostname === "127.0.0.1")
      ) {
        throw new Error(`Localhost origin is not allowed in prod: ${origin}`);
      }
      return url.origin;
    });
  return [...new Set(origins)];
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const userPoolId = env.COGNITO_USER_POOL_ID?.trim() ?? "";
  const region = env.AWS_REGION?.trim() || "ap-south-1";
  const issuer = userPoolId
    ? `https://cognito-idp.${region}.amazonaws.com/${userPoolId}`
    : "";
  const jwksUrl = issuer ? `${issuer}/.well-known/jwks.json` : "";
  const stage = env.STAGE?.trim() || "dev";

  if (stage === "prod" && !userPoolId) {
    throw new Error(
      "Missing required environment variable: COGNITO_USER_POOL_ID",
    );
  }

  return {
    tableName: required("TABLE_NAME"),
    region,
    stage,
    cognitoUserPoolId: userPoolId,
    cognitoClientId: env.COGNITO_CLIENT_ID?.trim() || "",
    cognitoIssuer: issuer,
    cognitoJwksUrl: jwksUrl,
    allowedOrigins: parseAllowedOrigins(env.ALLOWED_ORIGINS, stage),
    evidenceBucketName: env.EVIDENCE_BUCKET_NAME?.trim() || "",
  };
}

let cached: AppConfig | null = null;

export function getConfig(): AppConfig {
  if (!cached) cached = loadConfig();
  return cached;
}

export function resetConfigCache(): void {
  cached = null;
}
