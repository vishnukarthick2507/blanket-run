"use client";

import { ReceiveDonationSchema } from "@blanket-run/shared";
import { PackageCheck } from "lucide-react";
import { useRef, useState, type FormEvent } from "react";
import { Alert } from "@/components/ui/Alert";
import { Button, ButtonLink } from "@/components/ui/Button";
import { TextareaField, TextField } from "@/components/ui/Field";
import {
  createIdempotencyKey,
  getErrorMessage,
  getFieldErrors,
} from "@/lib/api/client";
import { validateReceive } from "@/lib/domain/workflow";
import { getDataProvider } from "@/lib/data";
import { useMutation } from "@/lib/hooks/useResource";
import type { Donation } from "@/lib/types";

export function ReceiveDonationForm({
  donation,
  onReceived,
}: {
  donation: Donation;
  onReceived: () => void;
}) {
  const [receivedQuantity, setReceivedQuantity] = useState(
    String(donation.quantity),
  );
  const [notes, setNotes] = useState("");
  const [errors, setErrors] = useState<{
    receivedQuantity?: string;
    notes?: string;
    form?: string;
  }>({});
  const [done, setDone] = useState(false);
  const idempotencyKey = useRef(createIdempotencyKey());
  const mutation = useMutation();

  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const parsed = ReceiveDonationSchema.safeParse({
      receivedQuantity: Number(receivedQuantity),
      ...(notes.trim() ? { notes: notes.trim() } : {}),
    });
    if (!parsed.success) {
      setErrors({
        receivedQuantity: "Enter the number of items physically received.",
      });
      return;
    }
    const issues = validateReceive(donation, parsed.data);
    if (issues.length > 0) {
      const next: typeof errors = {};
      for (const issue of issues) {
        if (issue.field === "receivedQuantity")
          next.receivedQuantity = issue.message;
        else next.form = issue.message;
      }
      setErrors(next);
      return;
    }
    setErrors({});
    const updated = await mutation.run(() =>
      getDataProvider().receiveDonation(
        donation.donationId,
        parsed.data,
        idempotencyKey.current,
      ),
    );
    if (updated) {
      setDone(true);
      onReceived();
    }
  };

  const serverFieldErrors = getFieldErrors(mutation.error);

  if (done) {
    return (
      <div className="space-y-4">
        <Alert tone="success" title="Physical receipt recorded">
          {receivedQuantity} item(s) are recorded as received. Receipt and
          verification are separate facts, so stock is unchanged until
          verification is complete.
        </Alert>
        <div className="flex flex-wrap gap-3">
          <ButtonLink href="/centre/verify">
            Go to verification queue
          </ButtonLink>
          <ButtonLink href="/centre/receive" variant="secondary">
            Back to receive queue
          </ButtonLink>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-5">
      {mutation.error ? (
        <Alert tone="error" title="Receipt not recorded">
          {getErrorMessage(mutation.error)}
        </Alert>
      ) : null}
      {errors.form ? <Alert tone="error">{errors.form}</Alert> : null}

      <div className="rounded-xl border border-cream-200 bg-cream-50 px-4 py-3 text-sm text-ink-700">
        The donor pledged{" "}
        <strong className="font-semibold text-forest-900">
          {donation.quantity}
        </strong>{" "}
        {donation.itemType.toLowerCase()}(s). Count the items that actually
        arrived.
      </div>

      <TextField
        label="Quantity physically received"
        name="receivedQuantity"
        type="number"
        inputMode="numeric"
        min={1}
        max={10000}
        step={1}
        required
        value={receivedQuantity}
        onChange={(event) => setReceivedQuantity(event.target.value)}
        error={errors.receivedQuantity ?? serverFieldErrors.receivedQuantity}
      />
      <TextareaField
        label="Receipt notes (optional)"
        name="notes"
        rows={3}
        maxLength={500}
        value={notes}
        onChange={(event) => setNotes(event.target.value)}
        error={errors.notes ?? serverFieldErrors.notes}
      />
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={mutation.pending}>
          <PackageCheck aria-hidden className="size-4" />
          {mutation.pending ? "Recording receipt…" : "Record physical receipt"}
        </Button>
        <p className="text-xs text-ink-500">This does not add stock yet.</p>
      </div>
    </form>
  );
}
