import type { Metadata } from "next";
import { AuthShell } from "@/components/auth/AuthShell";
import { RegisterForm } from "@/components/auth/RegisterForm";

export const metadata: Metadata = { title: "Create an account" };

export default function RegisterPage() {
  return (
    <AuthShell
      title="Create your account"
      description="Join as a donor or volunteer, or register your collection centre or shelter for approval."
    >
      <RegisterForm />
    </AuthShell>
  );
}
