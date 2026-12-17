"use client";

import {
  RegistrationSchema,
  type RegistrationInput,
} from "@blanket-run/shared";
import { CheckCircle2, UserPlus } from "lucide-react";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { SelectField, TextField } from "@/components/ui/Field";
import { getErrorMessage, getFieldErrors } from "@/lib/api/client";
import { getDataProvider, isMockDataSource } from "@/lib/data";
import { useMutation } from "@/lib/hooks/useResource";
import type { OrganisationType } from "@/lib/types";

type FieldErrors = Partial<Record<keyof RegistrationInput | "city", string>>;

const ROLE_OPTIONS: Array<{ value: RegistrationInput["role"]; label: string }> =
  [
    { value: "DONOR", label: "Donor — pledge blankets and jackets" },
    { value: "VOLUNTEER", label: "Volunteer — claim and deliver tasks" },
    {
      value: "SHELTER_STAFF",
      label: "Shelter staff — request items and confirm receipts",
    },
    {
      value: "CENTRE_STAFF",
      label: "Collection centre staff — receive and verify donations",
    },
    {
      value: "NGO_ADMIN",
      label: "NGO admin — manage an approved organisation",
    },
  ];

const ORG_TYPE_BY_ROLE: Partial<
  Record<RegistrationInput["role"], OrganisationType>
> = {
  NGO_ADMIN: "NGO",
  CENTRE_STAFF: "COLLECTION_CENTRE",
  SHELTER_STAFF: "SHELTER",
};

export function RegisterForm() {
  const [values, setValues] = useState({
    name: "",
    email: "",
    password: "",
    role: "DONOR" as RegistrationInput["role"],
    organisationName: "",
    city: "",
  });
  const [errors, setErrors] = useState<FieldErrors>({});
  const [done, setDone] = useState<{
    organisationSubmitted: boolean;
    mock: boolean;
  } | null>(null);
  const mutation = useMutation();

  const needsOrganisation = values.role in ORG_TYPE_BY_ROLE;

  const update = (field: keyof typeof values, value: string) => {
    setValues((current) => ({ ...current, [field]: value }));
    setErrors((current) => ({ ...current, [field]: undefined }));
  };

  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setDone(null);
    const payload: Record<string, unknown> = {
      name: values.name,
      email: values.email,
      password: values.password,
      role: values.role,
    };
    if (needsOrganisation) {
      payload.organisationName = values.organisationName;
      if (values.city.trim()) payload.city = values.city;
    }
    const parsed = RegistrationSchema.safeParse(payload);
    const next: FieldErrors = {};
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        const field = issue.path[0] as keyof FieldErrors | undefined;
        if (field && !next[field]) next[field] = issue.message;
      }
    }
    if (needsOrganisation && values.city.trim().length < 2) {
      next.city = "Enter the city where your organisation operates.";
    }
    if (Object.keys(next).length > 0 || !parsed.success) {
      setErrors(next);
      return;
    }
    setErrors({});
    const data = parsed.data;
    const orgType = ORG_TYPE_BY_ROLE[data.role];
    const mock = isMockDataSource();
    const result = await mutation.run(async () => {
      // API mode has no Cognito session yet. Do not call an authenticated
      // endpoint anonymously or pretend that an account was created.
      if (!mock) return { organisationSubmitted: false, mock };
      if (orgType && data.organisationName) {
        // Demo only: store a pending organisation record for the admin review
        // screen. No account, membership, or approval is granted.
        await getDataProvider().createOrganisation({
          name: data.organisationName,
          type: orgType,
          city: values.city.trim(),
          contactEmail: data.email,
        });
        return { organisationSubmitted: true, mock };
      }
      return { organisationSubmitted: false, mock };
    });
    if (result) setDone(result);
  };

  const serverFieldErrors = getFieldErrors(mutation.error);

  if (done) {
    return (
      <div className="space-y-5">
        <Alert
          tone={done.organisationSubmitted ? "success" : "info"}
          title={
            done.organisationSubmitted
              ? "Organisation submitted for approval (demo)"
              : done.mock
                ? "Account creation needs Amazon Cognito"
                : "Registration is not connected yet"
          }
        >
          {done.organisationSubmitted
            ? "The demo store now lists your organisation as pending review. Registration does not create an account, approve the organisation, or grant any membership. Creating the sign-in account needs the Amazon Cognito integration, which is not connected yet."
            : done.mock
              ? "No account or permission was created. The /v1 API contract has no public account creation endpoint, and Amazon Cognito is not connected yet. Use a demo account to explore the dashboards."
              : "Nothing was saved. Account creation and organisation submission need Amazon Cognito sign-in. An organisation must be reviewed and approved separately before it can operate."}
          {done.mock
            ? " In this development preview, use a demo account to explore the dashboards."
            : ""}
        </Alert>
        <div className="flex flex-wrap gap-3">
          <Link
            href="/login"
            className="inline-flex h-11 items-center justify-center rounded-full bg-forest-700 px-5 text-sm font-semibold text-cream-50 hover:bg-forest-800"
          >
            Go to sign in
          </Link>
          <Button variant="secondary" onClick={() => setDone(null)}>
            Register another
          </Button>
        </div>
        <p className="flex items-start gap-2 text-xs leading-5 text-ink-500">
          <CheckCircle2
            aria-hidden
            className="mt-0.5 size-3.5 shrink-0 text-forest-600"
          />
          Roles are never granted automatically. Platform admin access is
          assigned only by the platform operators.
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-5">
      {mutation.error ? (
        <Alert tone="error" title="Registration not completed">
          {getErrorMessage(mutation.error)}
        </Alert>
      ) : null}

      <TextField
        label="Full name"
        name="name"
        autoComplete="name"
        required
        value={values.name}
        onChange={(event) => update("name", event.target.value)}
        error={errors.name ?? serverFieldErrors.name}
      />
      <TextField
        label="Email address"
        name="email"
        type="email"
        autoComplete="email"
        required
        value={values.email}
        onChange={(event) => update("email", event.target.value)}
        error={errors.email ?? serverFieldErrors.email}
      />
      <TextField
        label="Password"
        name="password"
        type="password"
        autoComplete="new-password"
        required
        hint="At least 8 characters."
        value={values.password}
        onChange={(event) => update("password", event.target.value)}
        error={errors.password ?? serverFieldErrors.password}
      />
      <SelectField
        label="I want to join as"
        name="role"
        required
        value={values.role}
        onChange={(event) => update("role", event.target.value)}
        error={errors.role ?? serverFieldErrors.role}
      >
        {ROLE_OPTIONS.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </SelectField>
      <p className="rounded-xl border border-cream-200 bg-cream-50 px-4 py-3 text-xs leading-5 text-ink-500">
        Public registration never grants platform admin access or automatic
        verification privileges. Organisation roles stay pending until platform
        staff review the organisation, approve it, and assign an authorised
        membership. Centre staff need an assigned centre and shelter staff must
        belong to an approved shelter.
      </p>

      {needsOrganisation ? (
        <div className="space-y-5 rounded-2xl border border-cream-200 bg-cream-50 p-4">
          <p className="text-xs leading-5 text-ink-500">
            Organisation accounts need approval before they can operate.
            Platform staff review every submission.
          </p>
          <TextField
            label="Organisation name"
            name="organisationName"
            required
            value={values.organisationName}
            onChange={(event) => update("organisationName", event.target.value)}
            error={
              errors.organisationName ?? serverFieldErrors.organisationName
            }
          />
          <TextField
            label="City"
            name="city"
            required
            value={values.city}
            onChange={(event) => update("city", event.target.value)}
            error={errors.city}
          />
        </div>
      ) : null}

      <Button
        type="submit"
        className="w-full"
        size="lg"
        disabled={mutation.pending}
      >
        <UserPlus aria-hidden className="size-4" />
        {mutation.pending ? "Submitting…" : "Create account"}
      </Button>
      <p className="text-center text-sm text-ink-500">
        Already have an account?{" "}
        <Link
          href="/login"
          className="font-semibold text-forest-700 underline decoration-forest-200 underline-offset-4 hover:text-forest-900"
        >
          Sign in
        </Link>
      </p>
    </form>
  );
}
