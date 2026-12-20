import type { Metadata } from "next";
import { AuthShell } from "@/components/auth/AuthShell";
import { RegisterForm } from "@/components/auth/RegisterForm";

export const metadata: Metadata = { title: "Create an account" };

import Link from "next/link";

export default function RegisterPage() {
  return (
    <AuthShell
      title="Create your account"
      description="Join as a donor or volunteer, or register your collection centre or shelter for approval."
    >
      <RegisterForm />
      <p className="mt-4 text-center text-sm text-ink-500">
        Just exploring?{" "}
        <Link
          href="/login?demo=DONOR"
          className="font-semibold text-forest-700 underline decoration-forest-200 underline-offset-4 hover:text-forest-900"
        >
          Try a demo account
        </Link>
      </p>
    </AuthShell>
  );
}
