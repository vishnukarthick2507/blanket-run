"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { UserCheck } from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { getErrorMessage } from "@/lib/api/client";
import { useAuth } from "@/lib/auth/AuthContext";
import { getDataProvider } from "@/lib/data";
import { ROLE_HOME, ROLE_LABELS } from "@/lib/domain/status";
import type { InvitationRecord, Role } from "@/lib/types";

export function PendingInvitationsBanner() {
  const { session, source } = useAuth();
  const router = useRouter();
  const [invitations, setInvitations] = useState<InvitationRecord[]>([]);
  const [busyOrg, setBusyOrg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (source !== "api" || !session) return;
    let active = true;
    getDataProvider()
      .listMyInvitations()
      .then((items) => {
        if (active) setInvitations(items);
      })
      .catch(() => {
        // Ignore if user has no invitations or endpoint unavailable.
      });
    return () => {
      active = false;
    };
  }, [session, source]);

  if (invitations.length === 0) return null;

  const onAccept = async (inv: InvitationRecord) => {
    setError(null);
    setBusyOrg(inv.orgId);
    try {
      await getDataProvider().acceptInvitation(inv.orgId);
      // Refresh the Cognito session so the new custom:role and org scope take effect.
      await fetch("/api/auth/refresh", { method: "POST", cache: "no-store" });
      setInvitations((cur) => cur.filter((item) => item.orgId !== inv.orgId));
      const target = ROLE_HOME[inv.role as Role] ?? "/";
      router.replace(target);
      router.refresh();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setBusyOrg(null);
    }
  };

  return (
    <div className="space-y-3">
      {error ? (
        <Alert tone="error" title="Could not accept invitation">
          {error}
        </Alert>
      ) : null}
      {invitations.map((inv) => (
        <Alert
          key={inv.orgId}
          tone="info"
          title={`Staff invitation from ${inv.orgName}`}
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span>
              You have been invited to join <strong>{inv.orgName}</strong> as{" "}
              <strong>{ROLE_LABELS[inv.role] ?? inv.role}</strong>.
            </span>
            <Button
              size="sm"
              disabled={busyOrg === inv.orgId}
              onClick={() => onAccept(inv)}
            >
              <UserCheck aria-hidden className="size-4" />
              {busyOrg === inv.orgId ? "Accepting…" : "Accept invitation"}
            </Button>
          </div>
        </Alert>
      ))}
    </div>
  );
}
