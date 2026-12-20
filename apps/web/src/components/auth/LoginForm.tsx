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
import { ROLE_HOME } from "@/lib/domain/status";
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
  const { session, ready, source, signIn } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<FieldErrors>({});
  const mutation = useMutation();

  useEffect(() => {
    if (ready && session) router.replace(nextParam ?? ROLE_HOME[session.role]);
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
    const signedIn = await mutation.run(() => signIn(parsed.data.email, parsed.data.password));
    if (signedIn) router.replace(nextParam ?? ROLE_HOME[signedIn.role]);
  };

  const serverFieldErrors = getFieldErrors(mutation.error);

  return (
    <div className="space-y-5">
      <form onSubmit={onSubmit} noValidate className="space-y-5">
        {mutation.error ? <Alert tone="error" title="Could not sign in">{getErrorMessage(mutation.error)}</Alert> : null}
        <TextField label="Email address" name="email" type="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} error={errors.email ?? serverFieldErrors.email} />
        <TextField label="Password" name="password" type="password" autoComplete="current-password" required value={password} onChange={(event) => setPassword(event.target.value)} error={errors.password ?? serverFieldErrors.password} />
        <Button type="submit" className="w-full" size="lg" disabled={mutation.pending}>
          <LogIn aria-hidden className="size-4" />
          {mutation.pending ? "Signing in…" : "Sign in"}
        </Button>
      </form>
      <p className="text-center text-sm text-ink-500">
        New to Blanket Run?{" "}
        <Link href="/register" className="font-semibold text-forest-700 underline underline-offset-4">Create an account</Link>
      </p>
      {source === "api" && !isCognitoConfigured() ? (
        <Alert tone="info" title="Sign-in is not configured">
          Account sign-in is temporarily unavailable. Please try again later.
        </Alert>
      ) : null}
    </div>
  );
}
