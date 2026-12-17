"use client";

import { CheckCircle2 } from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { getErrorMessage } from "@/lib/api/client";
import { getDataProvider } from "@/lib/data";
import { useMutation } from "@/lib/hooks/useResource";

/**
 * Approves a submitted shelter request. Uses the documented
 * POST /v1/requests/{requestId}/approve endpoint.
 */
export function ApproveRequestButton({
  requestId,
  onApproved,
}: {
  requestId: string;
  onApproved: () => void;
}) {
  const mutation = useMutation();

  const approve = async () => {
    const updated = await mutation.run(() =>
      getDataProvider().approveRequest(requestId),
    );
    if (updated) onApproved();
  };

  return (
    <div className="space-y-2">
      {mutation.error ? (
        <Alert tone="error" title="Request not approved">
          {getErrorMessage(mutation.error)}
        </Alert>
      ) : null}
      <Button
        size="sm"
        onClick={() => void approve()}
        disabled={mutation.pending}
      >
        <CheckCircle2 aria-hidden className="size-4" />
        {mutation.pending ? "Approving…" : "Approve request"}
      </Button>
    </div>
  );
}
