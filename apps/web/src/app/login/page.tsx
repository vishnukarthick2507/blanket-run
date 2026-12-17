import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthShell } from "@/components/auth/AuthShell";
import { LoginForm } from "@/components/auth/LoginForm";
import { LoadingState } from "@/components/ui/Feedback";

export const metadata: Metadata = { title: "Sign in" };

export default function LoginPage() {
  return (
    <AuthShell
      title="Welcome back"
      description="Sign in to manage your donations, stock, requests, deliveries, or platform reviews."
    >
      <Suspense fallback={<LoadingState label="Loading sign in…" />}>
        <LoginForm />
      </Suspense>
    </AuthShell>
  );
}
