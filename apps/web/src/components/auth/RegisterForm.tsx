"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { TextField } from "@/components/ui/Field";
import { getErrorMessage, getFieldErrors } from "@/lib/api/client";
import { useAuth } from "@/lib/auth/AuthContext";
import { cognitoConfirmSignUp, cognitoSignUp, isCognitoConfigured } from "@/lib/auth/cognito";
import { ROLE_HOME } from "@/lib/domain/status";

type FieldErrors = Partial<Record<"name" | "email" | "password" | "code", string>>;

export function RegisterForm() {
  const { signIn } = useAuth();
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmationCode, setConfirmationCode] = useState("");
  const [phase, setPhase] = useState<"register" | "confirm">("register");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [busy, setBusy] = useState(false);

  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrors({});
    if (!isCognitoConfigured()) {
      setErrors({ email: "Account registration is not configured right now." });
      return;
    }
    setBusy(true);
    try {
      // Public self-registration always creates a Donor account.
      // Staff roles remain invitation/admin controlled on the backend.
      await cognitoSignUp(email.trim(), password, name.trim(), "DONOR");
      setPhase("confirm");
    } catch (err) {
      const fieldErrors = getFieldErrors(err);
      setErrors({ ...fieldErrors, email: fieldErrors.email ?? getErrorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  const onConfirm = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrors({});
    setBusy(true);
    try {
      await cognitoConfirmSignUp(email.trim(), confirmationCode, { requestedRole: "DONOR" });
      const session = await signIn(email.trim(), password);
      router.replace(ROLE_HOME[session.role]);
    } catch (err) {
      const fieldErrors = getFieldErrors(err);
      setErrors({ ...fieldErrors, code: fieldErrors.code ?? getErrorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  if (phase === "confirm") {
    return (
      <form onSubmit={onConfirm} noValidate className="space-y-5">
        <Alert tone="info" title="Verify your email">
          Enter the confirmation code sent to {email} to activate your account.
        </Alert>
        <TextField label="Email confirmation code" name="code" type="text" autoComplete="one-time-code" required value={confirmationCode} onChange={(event) => setConfirmationCode(event.target.value)} error={errors.code} />
        {errors.code ? <Alert tone="error" title="Could not verify email">{errors.code}</Alert> : null}
        <Button type="submit" className="w-full" disabled={busy}>
          {busy ? "Verifying…" : "Verify email and continue"}
        </Button>
        <button type="button" onClick={() => { setPhase("register"); setConfirmationCode(""); setErrors({}); }} className="w-full text-sm font-medium text-forest-700 underline underline-offset-4">
          Back to account details
        </button>
      </form>
    );
  }

  return (
    <div className="space-y-5">
      <form onSubmit={onSubmit} noValidate className="space-y-5">
        {Object.values(errors).some(Boolean) ? (
          <Alert tone="error" title="Could not create account">
            {Object.values(errors).filter(Boolean).join(" ")}
          </Alert>
        ) : null}
        <TextField label="Full name" name="name" autoComplete="name" required value={name} onChange={(event) => setName(event.target.value)} error={errors.name} />
        <TextField label="Email address" name="email" type="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} error={errors.email} />
        <TextField label="Password" name="password" type="password" autoComplete="new-password" required value={password} onChange={(event) => setPassword(event.target.value)} error={errors.password} />
        <p className="text-xs leading-5 text-ink-500">
          New public accounts start with Donor access. Staff access is provided separately by invitation.
        </p>
        <Button type="submit" className="w-full" disabled={busy}>
          {busy ? "Creating account…" : "Create account"}
        </Button>
      </form>
      <p className="text-center text-sm text-ink-500">
        Already have an account?{" "}
        <Link href="/login" className="font-semibold text-forest-700 underline underline-offset-4">Sign in</Link>
      </p>
    </div>
  );
}
