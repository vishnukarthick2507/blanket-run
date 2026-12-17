"use client";

import { TaskReceiptSchema, type TaskReceiptInput } from "@blanket-run/shared";
import { CheckCircle2 } from "lucide-react";
import { useRef, useState, type FormEvent } from "react";
import { Alert } from "@/components/ui/Alert";
import { Button, ButtonLink } from "@/components/ui/Button";
import { TextareaField, TextField } from "@/components/ui/Field";
import { createIdempotencyKey, getErrorMessage } from "@/lib/api/client";
import { getDataProvider } from "@/lib/data";
import { validateTaskReceipt } from "@/lib/domain/workflow";
import { useMutation } from "@/lib/hooks/useResource";
import type { DeliveryTask } from "@/lib/types";

interface FormErrors {
  receivedQuantity?: string;
  missingQuantity?: string;
  damagedQuantity?: string;
  notes?: string;
  form?: string;
}

export function ReceiptConfirmForm({
  task,
  onConfirmed,
}: {
  task: DeliveryTask;
  onConfirmed: () => void;
}) {
  const [receivedQuantity, setReceivedQuantity] = useState(
    String(task.expectedQuantity),
  );
  const [missingQuantity, setMissingQuantity] = useState("0");
  const [damagedQuantity, setDamagedQuantity] = useState("0");
  const [notes, setNotes] = useState("");
  const [errors, setErrors] = useState<FormErrors>({});
  const [outcome, setOutcome] = useState<DeliveryTask | null>(null);
  const idempotencyKey = useRef(createIdempotencyKey());
  const mutation = useMutation();

  const receivedNumber = Number(receivedQuantity);
  const missingNumber = Number(missingQuantity);
  const damagedNumber = Number(damagedQuantity);
  const hasShortfall =
    Number.isFinite(receivedNumber) &&
    ((Number.isFinite(missingNumber) && missingNumber > 0) ||
      (Number.isFinite(damagedNumber) && damagedNumber > 0) ||
      receivedNumber < task.expectedQuantity);

  const onReceivedChange = (value: string) => {
    setReceivedQuantity(value);
    const parsed = Number(value);
    if (
      value !== "" &&
      Number.isFinite(parsed) &&
      parsed >= 0 &&
      parsed <= task.expectedQuantity
    ) {
      setMissingQuantity(String(task.expectedQuantity - parsed));
    }
  };

  const applyIssues = (issues: Array<{ field: string; message: string }>) => {
    const next: FormErrors = {};
    for (const issue of issues) {
      if (
        issue.field === "receivedQuantity" ||
        issue.field === "missingQuantity" ||
        issue.field === "damagedQuantity" ||
        issue.field === "notes"
      ) {
        if (!next[issue.field]) next[issue.field] = issue.message;
      } else if (!next.form) {
        next.form = issue.message;
      }
    }
    return next;
  };

  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const payload: TaskReceiptInput = {
      receivedQuantity: receivedNumber,
      missingQuantity: missingNumber,
      damagedQuantity: damagedNumber,
      ...(notes.trim() ? { notes: notes.trim() } : {}),
    };
    const parsed = TaskReceiptSchema.safeParse(payload);
    if (!parsed.success) {
      setErrors(
        applyIssues(
          parsed.error.issues.map((issue) => ({
            field: String(issue.path[0] ?? "form"),
            message: issue.message,
          })),
        ),
      );
      return;
    }
    const issues = validateTaskReceipt(task, parsed.data);
    if (issues.length > 0) {
      setErrors(applyIssues(issues));
      return;
    }
    if (hasShortfall && notes.trim().length < 3) {
      setErrors({
        notes: "Add a short note to explain the missing or damaged items.",
      });
      return;
    }
    setErrors({});
    const confirmed = await mutation.run(() =>
      getDataProvider().confirmReceipt(
        task.taskId,
        parsed.data,
        idempotencyKey.current,
      ),
    );
    if (confirmed) {
      setOutcome(confirmed);
      onConfirmed();
    }
  };

  if (outcome) {
    const missing = outcome.missingQuantity ?? 0;
    const damaged = outcome.damagedQuantity ?? 0;
    return (
      <div className="space-y-4">
        <Alert tone="success" title="Receipt confirmed">
          You confirmed receipt of {outcome.receivedQuantity ?? 0} of{" "}
          {task.expectedQuantity} item(s). The delivery is complete.
        </Alert>
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="rounded-xl border border-forest-200 bg-forest-50 p-4">
            <p className="text-xs font-semibold uppercase tracking-[0.08em] text-forest-700">
              Received
            </p>
            <p className="mt-1 font-display text-2xl font-semibold text-forest-900">
              {outcome.receivedQuantity ?? 0}
            </p>
          </div>
          <div className="rounded-xl border border-amber-brand-200 bg-amber-brand-50 p-4">
            <p className="text-xs font-semibold uppercase tracking-[0.08em] text-amber-brand-600">
              Missing
            </p>
            <p className="mt-1 font-display text-2xl font-semibold text-forest-900">
              {missing}
            </p>
          </div>
          <div className="rounded-xl border border-red-200 bg-red-50 p-4">
            <p className="text-xs font-semibold uppercase tracking-[0.08em] text-red-700">
              Damaged
            </p>
            <p className="mt-1 font-display text-2xl font-semibold text-forest-900">
              {damaged}
            </p>
          </div>
        </div>
        {missing > 0 || damaged > 0 ? (
          <Alert tone="warning" title="Short or damaged receipt recorded">
            {missing > 0
              ? `${missing} missing item(s) stay out of available stock. `
              : ""}
            {damaged > 0
              ? `${damaged} damaged item(s) are recorded and will not become usable stock. `
              : ""}
            Items do not return to the collection centre&apos;s available stock
            until centre staff physically receive and verify them.
          </Alert>
        ) : null}
        <div className="flex flex-wrap gap-3">
          <ButtonLink href="/shelter/receipts" variant="secondary">
            Back to receipts
          </ButtonLink>
          <ButtonLink href={`/shelter/requests/${task.requestId}`}>
            View request
          </ButtonLink>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-5">
      {mutation.error ? (
        <Alert tone="error" title="Receipt not confirmed">
          {getErrorMessage(mutation.error)}
        </Alert>
      ) : null}
      {errors.form ? <Alert tone="error">{errors.form}</Alert> : null}

      <div className="rounded-xl border border-cream-200 bg-cream-50 px-4 py-3 text-sm text-ink-700">
        Expected quantity:{" "}
        <strong className="font-semibold text-forest-900">
          {task.expectedQuantity}
        </strong>{" "}
        {task.itemType.toLowerCase()}(s). Count the items before you confirm.
        Received and missing quantities must add up to the expected quantity.
      </div>

      <div className="grid gap-5 sm:grid-cols-3">
        <TextField
          label="Quantity received"
          name="receivedQuantity"
          type="number"
          inputMode="numeric"
          min={0}
          max={task.expectedQuantity}
          step={1}
          required
          value={receivedQuantity}
          onChange={(event) => onReceivedChange(event.target.value)}
          error={errors.receivedQuantity}
        />
        <TextField
          label="Quantity missing"
          name="missingQuantity"
          type="number"
          inputMode="numeric"
          min={0}
          max={task.expectedQuantity}
          step={1}
          required
          value={missingQuantity}
          onChange={(event) => setMissingQuantity(event.target.value)}
          error={errors.missingQuantity}
        />
        <TextField
          label="Quantity damaged"
          name="damagedQuantity"
          type="number"
          inputMode="numeric"
          min={0}
          max={task.expectedQuantity}
          step={1}
          required
          value={damagedQuantity}
          onChange={(event) => setDamagedQuantity(event.target.value)}
          error={errors.damagedQuantity}
        />
      </div>

      {hasShortfall ? (
        <Alert tone="warning" title="Short or damaged receipt">
          Missing and damaged items are recorded on the delivery. They do not
          return to available stock without a physical return and verification
          by centre staff. Add a note so the centre and volunteer understand
          what happened.
        </Alert>
      ) : null}

      <TextareaField
        label={
          hasShortfall
            ? "Shortfall or damage note (required)"
            : "Receipt notes (optional)"
        }
        name="notes"
        rows={3}
        maxLength={500}
        required={hasShortfall}
        value={notes}
        onChange={(event) => setNotes(event.target.value)}
        error={errors.notes}
      />

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={mutation.pending}>
          <CheckCircle2 aria-hidden className="size-4" />
          {mutation.pending ? "Confirming receipt…" : "Confirm receipt"}
        </Button>
        <p className="text-xs text-ink-500">
          This completes the delivery. It cannot be undone from the browser.
        </p>
      </div>
    </form>
  );
}
