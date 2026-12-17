"use client";

import { ShieldAlert } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { ButtonLink } from "@/components/ui/Button";
import { Card, CardBody } from "@/components/ui/Card";
import { LoadingState } from "@/components/ui/Feedback";
import { useAuth } from "@/lib/auth/AuthContext";
import { ROLE_HOME, ROLE_LABELS } from "@/lib/domain/status";
import type { Role } from "@/lib/types";

/**
 * Client-side route guard for user experience and navigation only.
 * Backend authorisation stays authoritative for every request.
 */
export function RoleGuard({
  allowed,
  children,
}: {
  allowed: Role[];
  children: ReactNode;
}) {
  const { session, ready } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const roleAllowed = session ? allowed.includes(session.role) : false;

  useEffect(() => {
    if (ready && !session) {
      router.replace(`/login?next=${encodeURIComponent(pathname)}`);
    }
  }, [ready, session, router, pathname]);

  if (!ready || !session) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-cream-50 px-6">
        <div className="w-full max-w-md">
          <LoadingState
            label={ready ? "Redirecting to sign in…" : "Checking your session…"}
          />
        </div>
      </div>
    );
  }

  if (!roleAllowed) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-cream-50 px-4 py-16">
        <Card className="w-full max-w-lg">
          <CardBody className="flex flex-col items-center gap-4 py-10 text-center">
            <span className="flex size-12 items-center justify-center rounded-full bg-amber-brand-50 text-amber-brand-600">
              <ShieldAlert aria-hidden className="size-6" />
            </span>
            <div>
              <h1 className="text-2xl font-semibold text-forest-900">
                This area is not available for your role
              </h1>
              <p className="mt-2 text-sm leading-6 text-ink-500">
                You are signed in as {ROLE_LABELS[session.role]}. This area is
                for {allowed.map((role) => ROLE_LABELS[role]).join(" / ")}{" "}
                accounts. The server checks every request, so signing in with
                another account is the only way to open this dashboard.
              </p>
            </div>
            <div className="flex flex-wrap justify-center gap-2">
              <ButtonLink href={ROLE_HOME[session.role]}>
                Go to my dashboard
              </ButtonLink>
              <ButtonLink href="/" variant="secondary">
                Back to home
              </ButtonLink>
            </div>
          </CardBody>
        </Card>
      </div>
    );
  }

  return <>{children}</>;
}
