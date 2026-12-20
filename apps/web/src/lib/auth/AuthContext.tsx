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
import { DEMO_ACCOUNTS } from "@/lib/auth/demo-accounts";
import {
  clearStoredSession,
  readStoredSession,
  writeStoredSession,
  type StoredSession,
} from "@/lib/auth/storage";
import { resolveDataSource } from "@/lib/data";
import { mockStore } from "@/lib/data/mock/store";
import type { DataSource } from "@/lib/data/provider";
import type { Role } from "@/lib/types";

export interface LocalRegisteredAccount {
  email: string;
  password: string;
  name: string;
  role: Role;
  orgId?: string;
}

const LOCAL_ACCOUNTS_KEY = "blanket_run_local_accounts_v1";

export function readLocalAccounts(): LocalRegisteredAccount[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(LOCAL_ACCOUNTS_KEY);
    return raw ? (JSON.parse(raw) as LocalRegisteredAccount[]) : [];
  } catch {
    return [];
  }
}

export function saveLocalAccount(account: LocalRegisteredAccount): void {
  if (typeof window === "undefined") return;
  const existing = readLocalAccounts().filter(
    (item) => item.email.toLowerCase() !== account.email.toLowerCase(),
  );
  window.localStorage.setItem(
    LOCAL_ACCOUNTS_KEY,
    JSON.stringify([...existing, { ...account, email: account.email.trim().toLowerCase() }]),
  );
}

interface AuthContextValue {
  session: StoredSession | null;
  ready: boolean;
  source: DataSource;
  signIn: (email: string, password: string) => Promise<StoredSession>;
  signOut: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function applyMockActor(session: StoredSession | null): void {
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
      const normalised = email.trim().toLowerCase();

      // 1. Check built-in Demo Accounts first (works in both mock and api mode)
      const demoAccount = DEMO_ACCOUNTS.find(
        (candidate) =>
          candidate.email.toLowerCase() === normalised &&
          candidate.password === password,
      );

      if (demoAccount) {
        const next: StoredSession = {
          token: `demo-session-${demoAccount.role.toLowerCase()}`,
          userId: `user-demo-${demoAccount.role.toLowerCase()}`,
          name: demoAccount.name,
          email: demoAccount.email,
          role: demoAccount.role,
          ...(demoAccount.orgId ? { orgId: demoAccount.orgId } : {}),
          ...(demoAccount.centreId ? { centreId: demoAccount.centreId } : {}),
          ...(demoAccount.centreName ? { centreName: demoAccount.centreName } : {}),
          ...(demoAccount.shelterId ? { shelterId: demoAccount.shelterId } : {}),
          ...(demoAccount.shelterName ? { shelterName: demoAccount.shelterName } : {}),
        };
        writeStoredSession(next);
        applyMockActor(next);
        setSession(next);
        return next;
      }

      // 2. Check locally registered custom accounts
      const customAccount = readLocalAccounts().find(
        (candidate) =>
          candidate.email.toLowerCase() === normalised &&
          candidate.password === password,
      );

      if (customAccount) {
        const next: StoredSession = {
          token: `local-session-${Date.now()}`,
          userId: `user-local-${normalised}`,
          name: customAccount.name,
          email: customAccount.email,
          role: customAccount.role,
          ...(customAccount.orgId ? { orgId: customAccount.orgId } : {}),
        };
        writeStoredSession(next);
        applyMockActor(next);
        setSession(next);
        return next;
      }

      throw new ApiError({
        code: "UNAUTHENTICATED",
        message:
          "Email or password is not correct. Use a demo account or create a new account first.",
        status: 401,
      });
    },
    [],
  );

  const signOut = useCallback(() => {
    clearStoredSession();
    applyMockActor(null);
    setSession(null);
  }, []);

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
