"use client";

import { OrganisationReviewSchema } from "@blanket-run/shared";
import { useState, type FormEvent } from "react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { SelectField, TextareaField } from "@/components/ui/Field";
import { getErrorMessage } from "@/lib/api/client";
import { getDataProvider } from "@/lib/data";
import { useMutation } from "@/lib/hooks/useResource";
import type { Organisation } from "@/lib/types";

export function OrganisationReviewForm({
  organisation,
  onReviewed,
}: {
  organisation: Organisation;
  onReviewed: () => void;
}) {
  const [decision, setDecision] = useState<"APPROVE" | "REJECT">("APPROVE");
  const [reason, setReason] = useState("");
  const [errors, setErrors] = useState<{ reason?: string }>({});
  const [done, setDone] = useState<string | null>(null);
  const mutation = useMutation();

  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const parsed = OrganisationReviewSchema.safeParse({ decision, reason });
    if (!parsed.success) {
      setErrors({
        reason: "Add a short reason for the decision (at least 3 characters).",
      });
      return;
    }
    setErrors({});
    const updated = await mutation.run(() =>
      getDataProvider().reviewOrganisation(organisation.orgId, parsed.data),
    );
    if (updated) {
      setDone(
        updated.approvalStatus === "APPROVED"
          ? `${updated.name} is approved.`
          : `${updated.name} was rejected.`,
      );
      setReason("");
      onReviewed();
    }
  };

  if (done) {
    return <Alert tone="success">{done}</Alert>;
  }

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      {mutation.error ? (
        <Alert tone="error" title="Review not recorded">
          {getErrorMessage(mutation.error)}
        </Alert>
      ) : null}
      <div className="grid gap-4 sm:grid-cols-[0.35fr_0.65fr]">
        <SelectField
          label="Decision"
          name="decision"
          value={decision}
          onChange={(event) =>
            setDecision(event.target.value as "APPROVE" | "REJECT")
          }
        >
          <option value="APPROVE">Approve organisation</option>
          <option value="REJECT">Reject organisation</option>
        </SelectField>
        <TextareaField
          label="Reason (recorded in the audit history)"
          name="reason"
          rows={2}
          required
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          error={errors.reason}
        />
      </div>
      <Button
        type="submit"
        variant={decision === "REJECT" ? "danger" : "primary"}
        disabled={mutation.pending}
      >
        {mutation.pending
          ? "Saving review…"
          : decision === "APPROVE"
            ? "Approve organisation"
            : "Reject organisation"}
      </Button>
      <p className="text-xs text-ink-500">
        Review decisions are recorded with your name, role, timestamp, and
        reason.
      </p>
    </form>
  );
}
