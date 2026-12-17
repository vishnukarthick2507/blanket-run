"use client";

import {
  VerifiedConditionSchema,
  VerifyDonationSchema,
  type VerifiedCondition,
} from "@blanket-run/shared";
import { ClipboardCheck } from "lucide-react";
import { useRef, useState, type FormEvent } from "react";
import { Alert } from "@/components/ui/Alert";
import { Button, ButtonLink } from "@/components/ui/Button";
import { SelectField, TextareaField, TextField } from "@/components/ui/Field";
import {
  createIdempotencyKey,
  getErrorMessage,
  getFieldErrors,
} from "@/lib/api/client";
import { validateVerify } from "@/lib/domain/workflow";
import { VERIFIED_CONDITION_LABELS } from "@/lib/domain/status";
import { getDataProvider } from "@/lib/data";
import { useMutation } from "@/lib/hooks/useResource";
import type { Donation } from "@/lib/types";

type Decision = "ACCEPT" | "REJECT";

interface FormErrors {
  receivedQuantity?: string;
  verifiedQuantity?: string;
  rejectedQuantity?: string;
  condition?: string;
  notes?: string;
  form?: string;
}

export function VerifyDonationForm({
  donation,
  onVerified,
}: {
  donation: Donation;
  onVerified: () => void;
}) {
  const received = donation.receivedQuantity ?? 0;
  const [decision, setDecision] = useState<Decision>("ACCEPT");
  const [verifiedQuantity, setVerifiedQuantity] = useState(String(received));
  const [rejectedQuantity, setRejectedQuantity] = useState("0");
  const [condition, setCondition] = useState<VerifiedCondition>("GOOD");
  const [notes, setNotes] = useState("");
  const [errors, setErrors] = useState<FormErrors>({});
  const [outcome, setOutcome] = useState<{
    accepted: number;
    rejected: number;
  } | null>(null);
  const idempotencyKey = useRef(createIdempotencyKey());
  const availabilityKey = useRef(createIdempotencyKey());
  const mutation = useMutation();

  const verifiedInput = decision === "REJECT" ? 0 : Number(verifiedQuantity);
  const rejectedInput =
    decision === "REJECT" ? received : Number(rejectedQuantity);
  const verifiedPreview = Number.isFinite(verifiedInput)
    ? Math.min(Math.max(verifiedInput, 0), received)
    : 0;
  const rejectedPreview = Number.isFinite(rejectedInput)
    ? Math.max(rejectedInput, 0)
    : 0;
  const totalPreview =
    decision === "REJECT" ? received : verifiedPreview + rejectedPreview;
  const totalsMismatch =
    decision === "ACCEPT" &&
    Number.isFinite(verifiedInput) &&
    Number.isFinite(rejectedInput) &&
    verifiedInput + rejectedInput !== received;

  const applyFieldErrors = (
    issues: Array<{ field: string; message: string }>,
  ) => {
    const next: FormErrors = {};
    for (const issue of issues) {
      if (
        issue.field === "receivedQuantity" ||
        issue.field === "verifiedQuantity" ||
        issue.field === "rejectedQuantity" ||
        issue.field === "condition" ||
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
    const payload = {
      receivedQuantity: received,
      verifiedQuantity: decision === "REJECT" ? 0 : Number(verifiedQuantity),
      rejectedQuantity:
        decision === "REJECT" ? received : Number(rejectedQuantity),
      condition: decision === "REJECT" ? ("DAMAGED" as const) : condition,
      decision,
      ...(notes.trim() ? { notes: notes.trim() } : {}),
    };
    const parsed = VerifyDonationSchema.safeParse(payload);
    if (!parsed.success) {
      setErrors(
        applyFieldErrors(
          parsed.error.issues.map((issue) => ({
            field: String(issue.path[0] ?? "form"),
            message: issue.message,
          })),
        ),
      );
      return;
    }
    const issues = validateVerify(donation, parsed.data);
    if (issues.length > 0) {
      setErrors(applyFieldErrors(issues));
      return;
    }
    setErrors({});
    const updated = await mutation.run(async () => {
      const provider = getDataProvider();
      const verified = await provider.verifyDonation(
        donation.donationId,
        parsed.data,
        idempotencyKey.current,
      );
      // Verification persists VERIFIED. The explicit availability transition
      // posts accepted good/usable stock to inventory.
      if (verified.status === "VERIFIED") {
        return provider.makeDonationAvailable(
          verified.donationId,
          availabilityKey.current,
        );
      }
      return verified;
    });
    if (updated) {
      setOutcome({
        accepted: updated.verifiedQuantity ?? 0,
        rejected: updated.rejectedQuantity ?? 0,
      });
      onVerified();
    }
  };

  const serverFieldErrors = getFieldErrors(mutation.error);

  if (outcome) {
    return (
      <div className="space-y-4">
        <Alert
          tone={outcome.accepted > 0 ? "success" : "warning"}
          title="Verification recorded"
        >
          {outcome.accepted > 0
            ? `${outcome.accepted} item(s) were accepted and posted to available stock. ${outcome.rejected} item(s) were rejected and did not enter stock.`
            : "The donation was rejected. No items entered stock."}
        </Alert>
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="rounded-xl border border-cream-200 bg-cream-50 p-4">
            <p className="text-xs font-semibold uppercase tracking-[0.08em] text-ink-500">
              Received
            </p>
            <p className="mt-1 font-display text-3xl font-semibold text-forest-900">
              {received}
            </p>
          </div>
          <div className="rounded-xl border border-forest-200 bg-forest-50 p-4">
            <p className="text-xs font-semibold uppercase tracking-[0.08em] text-forest-700">
              Accepted into stock
            </p>
            <p className="mt-1 font-display text-3xl font-semibold text-forest-900">
              {outcome.accepted}
            </p>
          </div>
          <div className="rounded-xl border border-amber-brand-200 bg-amber-brand-50 p-4">
            <p className="text-xs font-semibold uppercase tracking-[0.08em] text-amber-brand-600">
              Rejected
            </p>
            <p className="mt-1 font-display text-3xl font-semibold text-forest-900">
              {outcome.rejected}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-3">
          <ButtonLink href="/centre/inventory">View inventory</ButtonLink>
          <ButtonLink href="/centre/verify" variant="secondary">
            Back to verification queue
          </ButtonLink>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-5">
      {mutation.error ? (
        <Alert tone="error" title="Verification not recorded">
          {getErrorMessage(mutation.error)}
        </Alert>
      ) : null}
      {errors.form ? <Alert tone="error">{errors.form}</Alert> : null}

      <div className="rounded-xl border border-cream-200 bg-cream-50 px-4 py-3 text-sm text-ink-700">
        Physically received:{" "}
        <strong className="font-semibold text-forest-900">{received}</strong>{" "}
        {donation.itemType.toLowerCase()}(s). Accepted and rejected quantities
        must add up to this number.
      </div>

      <fieldset className="space-y-2">
        <legend className="text-sm font-semibold text-forest-900">
          Decision
        </legend>
        <div className="grid gap-3 sm:grid-cols-2">
          {(
            [
              {
                value: "ACCEPT",
                title: "Accept verified items",
                body: "Accept all or some of the received items into stock. Any remainder is recorded as rejected.",
              },
              {
                value: "REJECT",
                title: "Reject all items",
                body: "No items enter stock. All received items are recorded as rejected or damaged.",
              },
            ] as const
          ).map((option) => (
            <label
              key={option.value}
              className={`flex cursor-pointer gap-3 rounded-xl border p-4 transition-colors ${
                decision === option.value
                  ? "border-forest-500 bg-forest-50"
                  : "border-cream-300 bg-white hover:border-forest-300"
              }`}
            >
              <input
                type="radio"
                name="decision"
                value={option.value}
                checked={decision === option.value}
                onChange={() => {
                  setDecision(option.value);
                  setErrors({});
                  if (option.value === "REJECT") {
                    setVerifiedQuantity("0");
                    setRejectedQuantity(String(received));
                    setCondition("DAMAGED");
                  } else {
                    setVerifiedQuantity(String(received));
                    setRejectedQuantity("0");
                    setCondition("GOOD");
                  }
                }}
                className="mt-1 size-4 accent-forest-700"
              />
              <span>
                <span className="block text-sm font-semibold text-forest-900">
                  {option.title}
                </span>
                <span className="mt-0.5 block text-xs leading-5 text-ink-500">
                  {option.body}
                </span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      {decision === "ACCEPT" ? (
        <>
          <div className="grid gap-5 sm:grid-cols-2">
            <TextField
              label="Verified quantity (accepted)"
              name="verifiedQuantity"
              type="number"
              inputMode="numeric"
              min={0}
              max={received}
              step={1}
              required
              value={verifiedQuantity}
              onChange={(event) => setVerifiedQuantity(event.target.value)}
              error={
                errors.verifiedQuantity ?? serverFieldErrors.verifiedQuantity
              }
            />
            <TextField
              label="Rejected quantity"
              name="rejectedQuantity"
              type="number"
              inputMode="numeric"
              min={0}
              max={received}
              step={1}
              required
              value={rejectedQuantity}
              onChange={(event) => setRejectedQuantity(event.target.value)}
              error={
                errors.rejectedQuantity ?? serverFieldErrors.rejectedQuantity
              }
            />
          </div>
          <SelectField
            label="Verified condition"
            name="condition"
            required
            hint="Damaged items cannot be accepted into stock. Reject them instead."
            value={condition}
            onChange={(event) =>
              setCondition(VerifiedConditionSchema.parse(event.target.value))
            }
            error={errors.condition ?? serverFieldErrors.condition}
          >
            {VerifiedConditionSchema.options
              .filter((option) => option !== "DAMAGED")
              .map((option) => (
                <option key={option} value={option}>
                  {VERIFIED_CONDITION_LABELS[option]}
                </option>
              ))}
          </SelectField>
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-forest-200 bg-forest-50 px-4 py-3">
              <p className="text-xs font-semibold uppercase tracking-[0.08em] text-forest-700">
                Will enter stock
              </p>
              <p className="mt-1 font-display text-2xl font-semibold text-forest-900">
                {verifiedPreview}
              </p>
            </div>
            <div className="rounded-xl border border-amber-brand-200 bg-amber-brand-50 px-4 py-3">
              <p className="text-xs font-semibold uppercase tracking-[0.08em] text-amber-brand-600">
                Will be rejected
              </p>
              <p className="mt-1 font-display text-2xl font-semibold text-forest-900">
                {rejectedPreview}
              </p>
            </div>
            <div className="rounded-xl border border-cream-200 bg-cream-50 px-4 py-3">
              <p className="text-xs font-semibold uppercase tracking-[0.08em] text-ink-500">
                Accounted total
              </p>
              <p className="mt-1 font-display text-2xl font-semibold text-forest-900">
                {totalPreview} / {received}
              </p>
            </div>
          </div>
          {totalsMismatch ? (
            <Alert tone="warning" title="Quantities do not match">
              Verified and rejected quantities must add up to the received
              quantity ({received}).
            </Alert>
          ) : null}
        </>
      ) : (
        <Alert tone="warning">
          All {received} received item(s) will be rejected and recorded as
          damaged or rejected. Rejected items never increase stock.
        </Alert>
      )}

      <TextareaField
        label="Verification notes (optional)"
        name="notes"
        rows={3}
        maxLength={500}
        hint="Example: 15 items rejected because of tears and stains."
        value={notes}
        onChange={(event) => setNotes(event.target.value)}
        error={errors.notes ?? serverFieldErrors.notes}
      />

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={mutation.pending}>
          <ClipboardCheck aria-hidden className="size-4" />
          {mutation.pending ? "Recording verification…" : "Record verification"}
        </Button>
        <p className="text-xs text-ink-500">
          Verification records accepted items. Accepted good or usable items are
          then posted to available stock.
        </p>
      </div>
    </form>
  );
}
