"use client";

import { LoginSchema } from "@blanket-run/shared";
import { LogIn } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { TextField } from "@/components/ui/Field";
import { getErrorMessage, getFieldErrors } from "@/lib/api/client";
import { useAuth } from "@/lib/auth/AuthContext";
import { isCognitoConfigured } from "@/lib/auth/cognito";
import { DEMO_ACCOUNT_SAFE } from "@/lib/auth/demo-accounts";
import { ROLE_HOME, ROLE_LABELS } from "@/lib/domain/status";
import { useMutation } from "@/lib/hooks/useResource";

type FieldErrors = { email?: string; password?: string };

function safeNext(next: string | null): string | null {
  if (!next) return null;
  if (!next.startsWith("/") || next.startsWith("//")) return null;
  return next;
}

export function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextParam = safeNext(searchParams.get("next"));
  const demoRole = searchParams.get("demo");
  const { session, ready, source, signIn, enterDemoRole } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<FieldErrors>({});
  const mutation = useMutation();

  useEffect(() => {
    if (demoRole && source === "mock") {
      const account = DEMO_ACCOUNT_SAFE.find((a) => a.role === demoRole);
      if (account) {
        void enterDemoRole(account.role)
          .then((s) => router.replace(nextParam ?? ROLE_HOME[s.role]))
          .catch(() => {});
      }
    }
  }, [demoRole, source, enterDemoRole, nextParam, router]);

  useEffect(() => {
    if (ready && session) {
      router.replace(nextParam ?? ROLE_HOME[session.role]);
    }
  }, [ready, session, router, nextParam]);

  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const parsed = LoginSchema.safeParse({ email, password });
    if (!parsed.success) {
      const next: FieldErrors = {};
      for (const issue of parsed.error.issues) {
        const field = issue.path[0] as keyof FieldErrors | undefined;
        if (field && !next[field]) next[field] = issue.message;
      }
      setErrors(next);
      return;
    }
    setErrors({});
    const signedIn = await mutation.run(() =>
      signIn(parsed.data.email, parsed.data.password),
    );
    if (signedIn) {
      router.replace(nextParam ?? ROLE_HOME[signedIn.role]);
    }
  };

  const serverFieldErrors = getFieldErrors(mutation.error);

  return (
    <div className="space-y-6">
      <form onSubmit={onSubmit} noValidate className="space-y-5">
        {mutation.error ? (
          <Alert tone="error" title="Could not sign in">
            {getErrorMessage(mutation.error)}
          </Alert>
        ) : null}

        <TextField
          label="Email address"
          name="email"
          type="email"
          autoComplete="email"
          required
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          error={errors.email ?? serverFieldErrors.email}
        />
        <TextField
          label="Password"
          name="password"
          type="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          error={errors.password ?? serverFieldErrors.password}
        />
        <Button
          type="submit"
          className="w-full"
          size="lg"
          disabled={mutation.pending}
        >
          <LogIn aria-hidden className="size-4" />
          {mutation.pending ? "Signing in…" : "Sign in"}
        </Button>
      </form>

      <p className="text-center text-sm text-ink-500">
        New to Blanket Run?{" "}
        <Link
          href="/register"
          className="font-semibold text-forest-700 underline decoration-forest-200 underline-offset-4 hover:text-forest-900"
        >
          Create an account
        </Link>
      </p>

      {source === "api" && !isCognitoConfigured() ? (
        <Alert tone="info" title="Cognito is not configured">
          Set NEXT_PUBLIC_COGNITO_CLIENT_ID and NEXT_PUBLIC_COGNITO_REGION to
          sign in with a Cognito account.
        </Alert>
      ) : null}

      <section
        aria-label="Explore Demo Accounts"
        className="rounded-2xl border border-dashed border-amber-brand-300 bg-amber-brand-50/60 p-4"
      >
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-forest-900">
            Explore Demo Accounts
          </h2>
          <span className="rounded-full bg-white px-2.5 py-0.5 text-[11px] font-semibold text-amber-brand-600">
            Demo only
          </span>
        </div>
        <p className="mt-1 text-xs leading-5 text-ink-500">
          Try the application with pre-seeded demo data. Demo accounts use
          synthetic records and are resettable.
        </p>
        <ul className="mt-3 space-y-1.5">
          {DEMO_ACCOUNT_SAFE.map((account) => (
            <li key={account.email}>
              <button
                type="button"
                onClick={() => {
                  setEmail(account.email);
                  setErrors({});
                  mutation.reset();
                }}
                className="flex w-full items-center justify-between gap-3 rounded-xl border border-transparent bg-white/80 px-3 py-2.5 text-left transition-colors hover:border-amber-brand-300 hover:bg-white"
              >
                <span className="min-w-0">
                  <span className="block truncate text-sm font-semibold text-forest-900">
                    Try {ROLE_LABELS[account.role]} Demo
                  </span>
                  <span className="block truncate text-xs text-ink-500">
                    {account.description}
                  </span>
                </span>
                <span className="shrink-0 text-xs font-semibold text-amber-brand-600">
                  Try Demo
                </span>
              </button>
            </li>
          ))}
        </ul>
      </section>

      {source === "mock" ? (
        <Alert tone="info" title="Mock mode">
          Using development demo data. No Cognito authentication.
        </Alert>
      ) : null}
    </div>
  );
}
