import type { Role } from "@/lib/types";

/**
 * Session storage helpers. Tokens are kept in the browser only after a
 * successful sign-in. Frontend role checks are for navigation only. Backend
 * authorisation stays authoritative.
 */
export interface StoredSession {
  token: string;
  userId: string;
  name: string;
  email: string;
  role: Role;
  orgId?: string;
  centreId?: string;
  centreName?: string;
  shelterId?: string;
  shelterName?: string;
  /** Cognito ID token is `token`; access token is used only for sign-out. */
  accessToken?: string;
  refreshToken?: string;
  expiresAt?: number;
}

const STORAGE_KEY = "blanket-run.session";

export function getStoredToken(): string | null {
  return readStoredSession()?.token ?? null;
}

export function readStoredSession(): StoredSession | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredSession>;
    if (
      typeof parsed.userId !== "string" ||
      typeof parsed.email !== "string" ||
      typeof parsed.name !== "string" ||
      typeof parsed.role !== "string"
    ) {
      return null;
    }
    if (
      parsed.expiresAt !== undefined &&
      typeof parsed.expiresAt !== "number"
    ) {
      return null;
    }
    if (
      parsed.refreshToken !== undefined &&
      typeof parsed.refreshToken !== "string"
    ) {
      return null;
    }
    if (
      parsed.accessToken !== undefined &&
      typeof parsed.accessToken !== "string"
    ) {
      return null;
    }
    return parsed as StoredSession;
  } catch {
    return null;
  }
}

export function writeStoredSession(session: StoredSession): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
}

export function clearStoredSession(): void {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(STORAGE_KEY);
}
