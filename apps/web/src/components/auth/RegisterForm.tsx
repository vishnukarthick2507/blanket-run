"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { SelectField, TextField } from "@/components/ui/Field";
import { getErrorMessage, getFieldErrors } from "@/lib/api/client";
import { useAuth } from "@/lib/auth/AuthContext";
import {
  cognitoConfirmSignUp,
  cognitoSignUp,
  isCognitoConfigured,
} from "@/lib/auth/cognito";
import { DEMO_ACCOUNT_SAFE } from "@/lib/auth/demo-accounts";
import { ROLE_HOME } from "@/lib/domain/status";
import { ROLE_LABELS } from "@/lib/domain/status";
import type { Role } from "@/lib/types";

type FieldErrors = Partial<
  Record<"name" | "email" | "password" | "role" | "code", string>
>;

const PUBLIC_ROLE_OPTIONS: Array<{ value: Role; label: string }> = [
  { value: "DONOR", label: "Donor — pledge blankets and jackets" },
  { value: "VOLUNTEER", label: "Volunteer — claim and deliver tasks" },
];

const STAFF_ROLES: Role[] = [
  "SHELTER_STAFF",
  "CENTRE_STAFF",
  "NGO_ADMIN",
  "PLATFORM_ADMIN",
];

export function RegisterForm() {
  const { signIn } = useAuth();
  const router = useRouter();

  const [values, setValues] = useState({
    name: "",
    email: "",
    password: "",
    role: "DONOR" as Role,
  });
  const [errors, setErrors] = useState<FieldErrors>({});
  const [phase, setPhase] = useState<"register" | "confirm">("register");
  const [confirmationCode, setConfirmationCode] = useState("");
  const [registeredEmail, setRegisteredEmail] = useState("");
  const [registeredRole, setRegisteredRole] = useState<"DONOR" | "VOLUNTEER">(
    "DONOR",
  );
  const [busy, setBusy] = useState(false);

  const isStaffRole = STAFF_ROLES.includes(values.role);

  const update = <K extends keyof typeof values>(
    field: K,
    value: (typeof values)[K],
  ) => {
    setValues((cur) => ({ ...cur, [field]: value }));
    setErrors((cur) => ({ ...cur, [field]: undefined }));
  };

  const onSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrors({});
    if (!isCognitoConfigured()) {
      setErrors({ email: "Cognito is not configured for this environment." });
      return;
    }
    if (values.role !== "DONOR" && values.role !== "VOLUNTEER") {
      setErrors({
        role: "Public registration only supports DONOR or VOLUNTEER roles.",
      });
      return;
    }

    setBusy(true);
    try {
      await cognitoSignUp(
        values.email,
        values.password,
        values.name,
        values.role,
      );
      setPhase("confirm");
      setRegisteredEmail(values.email);
      setRegisteredRole(values.role === "VOLUNTEER" ? "VOLUNTEER" : "DONOR");
    } catch (err) {
      const fieldErrors = getFieldErrors(err);
      setErrors({
        ...fieldErrors,
        email: fieldErrors.email ?? getErrorMessage(err),
      });
    } finally {
      setBusy(false);
    }
  };

  const onConfirm = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrors({});
    setBusy(true);
    try {
      await cognitoConfirmSignUp(registeredEmail, confirmationCode, {
        requestedRole: registeredRole,
      });
      const session = await signIn(registeredEmail, values.password);
      router.replace(ROLE_HOME[session.role]);
    } catch (err) {
      const fieldErrors = getFieldErrors(err);
      setErrors({
        ...fieldErrors,
        code: fieldErrors.code ?? getErrorMessage(err),
      });
    } finally {
      setBusy(false);
    }
  };

  if (phase === "confirm") {
    return (
      <form onSubmit={onConfirm} noValidate className="space-y-5">
        <Alert tone="info" title="Confirm your email">
          A confirmation code has been sent to {registeredEmail}. Enter it below
          to activate your account.
        </Alert>
        {errors.code ? (
          <Alert tone="error" title="Confirmation failed">
            {errors.code}
          </Alert>
        ) : null}
        <TextField
          label="Confirmation code"
          name="code"
          type="text"
          required
          value={confirmationCode}
          onChange={(e) => setConfirmationCode(e.target.value)}
          error={errors.code}
        />
        <Button type="submit" disabled={busy}>
          {busy ? "Confirming…" : "Confirm and sign in"}
        </Button>
      </form>
    );
  }

  return (
    <div className="space-y-6">
      <form onSubmit={onSubmit} noValidate className="space-y-5">
        <TextField
          label="Full name"
          name="name"
          required
          value={values.name}
          onChange={(e) => update("name", e.target.value)}
          error={errors.name}
        />
        <TextField
          label="Email address"
          name="email"
          type="email"
          required
          value={values.email}
          onChange={(e) => update("email", e.target.value)}
          error={errors.email}
        />
        <TextField
          label="Password"
          name="password"
          type="password"
          required
          value={values.password}
          onChange={(e) => update("password", e.target.value)}
          error={errors.password}
        />
        <SelectField
          label="I want to join as"
          name="role"
          required
          value={values.role}
          onChange={(e) => update("role", e.target.value as Role)}
          error={errors.role}
        >
          {PUBLIC_ROLE_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
          <option value="SHELTER_STAFF" disabled>
            Shelter Staff (invitation required)
          </option>
          <option value="CENTRE_STAFF" disabled>
            Centre Staff (invitation required)
          </option>
          <option value="NGO_ADMIN" disabled>
            NGO Admin (invitation required)
          </option>
          <option value="PLATFORM_ADMIN" disabled>
            Platform Admin (trusted process only)
          </option>
        </SelectField>

        {isStaffRole ? (
          <Alert tone="info" title="Staff registration requires invitation">
            {values.role === "PLATFORM_ADMIN"
              ? "Administrator accounts are created through a trusted administrative process."
              : "Staff accounts require an invitation or administrator approval."}
          </Alert>
        ) : null}

        <Button type="submit" disabled={busy || isStaffRole}>
          {busy ? "Creating account…" : "Create account"}
        </Button>
      </form>

      <p className="text-center text-sm text-ink-500">
        Already have an account?{" "}
        <Link
          href="/login"
          className="font-semibold text-forest-700 underline decoration-forest-200 underline-offset-4 hover:text-forest-900"
        >
          Sign in
        </Link>
      </p>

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
                  router.push(`/login?demo=${account.role}`);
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
    </div>
  );
}
