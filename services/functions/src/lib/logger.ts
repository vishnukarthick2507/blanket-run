// Structured logging with redaction of sensitive fields.

export interface LogContext {
  requestId?: string;
  userId?: string;
  [key: string]: unknown;
}

const SENSITIVE = new Set([
  "password",
  "token",
  "accessToken",
  "idToken",
  "refreshToken",
  "authorization",
]);

function redact(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(redact);
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    const obj = value as Record<string, unknown>;
    for (const k of Object.keys(obj)) {
      out[k] = SENSITIVE.has(k) ? "[REDACTED]" : redact(obj[k]);
    }
    return out;
  }
  return value;
}

export function log(
  level: "info" | "warn" | "error",
  message: string,
  context: LogContext = {},
): void {
  const entry = {
    level,
    message,
    timestamp: new Date().toISOString(),
    ...(redact(context) as Record<string, unknown>),
  };
  if (level === "error") console.error(JSON.stringify(entry));
  else if (level === "warn") console.warn(JSON.stringify(entry));
  else console.log(JSON.stringify(entry));
}
