"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

import { ApiError } from "@/lib/api/client";
import { notImplementedMessage } from "@/lib/api/proposed-endpoints";
import { DEMO_ACCOUNT_SAFE } from "@/lib/auth/demo-accounts";
import {
  clearStoredSession,
  readStoredSession,
  writeStoredSession,
  type StoredSession,
} from "@/lib/auth/storage";
import { resolveDataSource } from "@/lib/data";
import { mockStore } from "@/lib/data/mock/store";
import type { DataSource } from "@/lib/data/provider";

interface AuthContextValue {
  session: StoredSession | null;
  ready: boolean;
  source: DataSource;
  signIn: (email: string, password: string) => Promise<StoredSession>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function applyMockActor(session: StoredSession | null): void {
  if (resolveDataSource() !== "mock") return;
  mockStore.setActor(
    session
      ? {
          userId: session.userId,
          name: session.name,
          email: session.email,
          role: session.role,
          ...(session.orgId ? { orgId: session.orgId } : {}),
          ...(session.centreId ? { centreId: session.centreId } : {}),
          ...(session.centreName ? { centreName: session.centreName } : {}),
          ...(session.shelterId ? { shelterId: session.shelterId } : {}),
          ...(session.shelterName ? { shelterName: session.shelterName } : {}),
        }
      : null,
  );
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<StoredSession | null>(null);
  const [ready, setReady] = useState(false);
  const source = resolveDataSource();

  useEffect(() => {
    const stored = readStoredSession();
    setSession(stored);
    applyMockActor(stored);
    setReady(true);
  }, []);

  const signIn = useCallback(
    async (email: string, password: string): Promise<StoredSession> => {
      if (source === "api") {
        const res = await fetch("/api/auth/login", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ email: email.trim(), password }),
        });
        if (!res.ok) {
          const data = (await res.json().catch(() => ({}))) as {
            message?: string;
          };
          throw new ApiError({
            code: "UNAUTHENTICATED",
            message: data.message ?? "Email or password is not correct.",
            status: res.status,
          });
        }
        const data = (await res.json()) as {
          userId: string;
          name: string;
          email: string;
          role: StoredSession["role"];
          orgId?: string;
          centreId?: string;
          centreName?: string;
          shelterId?: string;
          shelterName?: string;
          expiresAt?: number;
        };
        const next: StoredSession = {
          token: "", // token lives in HttpOnly cookie; never in JS
          userId: data.userId,
          name: data.name,
          email: data.email,
          role: data.role,
          ...(data.orgId ? { orgId: data.orgId } : {}),
          ...(data.centreId ? { centreId: data.centreId } : {}),
          ...(data.centreName ? { centreName: data.centreName } : {}),
          ...(data.shelterId ? { shelterId: data.shelterId } : {}),
          ...(data.shelterName ? { shelterName: data.shelterName } : {}),
          ...(data.expiresAt ? { expiresAt: data.expiresAt } : {}),
        };
        writeStoredSession(next);
        applyMockActor(next);
        setSession(next);
        return next;
      }
      // Mock mode: server-side demo login (password verified on server).
      const res = await fetch("/api/auth/demo-login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: email.trim(), password }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as {
          message?: string;
        };
        throw new ApiError({
          code: "UNAUTHENTICATED",
          message: data.message ?? "Demo login failed.",
          status: res.status,
        });
      }
      const data = (await res.json()) as StoredSession;
      const next: StoredSession = {
        token: "", // token lives in HttpOnly cookie; never in JS
        userId: data.userId,
        name: data.name,
        email: data.email,
        role: data.role,
        ...(data.orgId ? { orgId: data.orgId } : {}),
        ...(data.centreId ? { centreId: data.centreId } : {}),
        ...(data.centreName ? { centreName: data.centreName } : {}),
        ...(data.shelterId ? { shelterId: data.shelterId } : {}),
        ...(data.shelterName ? { shelterName: data.shelterName } : {}),
        ...(data.expiresAt ? { expiresAt: data.expiresAt } : {}),
      };
      writeStoredSession(next);
      applyMockActor(next);
      setSession(next);
      return next;
    },
    [source],
  );

  const signOut = useCallback(async () => {
    if (source === "api") {
      try {
        await fetch("/api/auth/logout", { method: "POST" });
      } catch {
        // Always clear local state even if the server request fails.
      }
    }
    clearStoredSession();
    applyMockActor(null);
    setSession(null);
  }, [source]);

  const value = useMemo<AuthContextValue>(
    () => ({ session, ready, source, signIn, signOut }),
    [session, ready, source, signIn, signOut],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used inside AuthProvider.");
  }
  return context;
}
