"use client";

import {
  DonationConditionSchema,
  DonationSubmissionSchema,
  ItemTypeSchema,
  type DonationSubmission,
} from "@blanket-run/shared";
import { ArrowRight, PackagePlus } from "lucide-react";
import { useRef, useState, type FormEvent } from "react";
import { Alert } from "@/components/ui/Alert";
import { Button, ButtonLink } from "@/components/ui/Button";
import { SelectField, TextareaField, TextField } from "@/components/ui/Field";
import {
  createIdempotencyKey,
  getErrorMessage,
  getFieldErrors,
} from "@/lib/api/client";
import { getDataProvider, isMockDataSource } from "@/lib/data";
import { listDemoCentres } from "@/lib/data/mock";
import { useMutation } from "@/lib/hooks/useResource";
import type { Donation } from "@/lib/types";

type FieldErrors = Partial<
  Record<
    "itemType" | "quantity" | "condition" | "preferredCentreId" | "notes",
    string
  >
>;

export function DonationForm() {
  const mock = isMockDataSource();
  const centres = mock ? listDemoCentres() : [];
  const [itemType, setItemType] =
    useState<DonationSubmission["itemType"]>("BLANKET");
  const [quantity, setQuantity] = useState("10");
  const [condition, setCondition] =
    useState<DonationSubmission["condition"]>("NEW");
  const [preferredCentreId, setPreferredCentreId] = useState(
    centres[0]?.centreId ?? "",
  );
  const [notes, setNotes] = useState("");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [created, setCreated] = useState<Donation | null>(null);
  const idempotencyKey = useRef(createIdempotencyKey());
  const mutation = useMutation();

  const resetForm = () => {
    setItemType("BLANKET");
    setQuantity("10");
    setCondition("NEW");
    setPreferredCentreId(centres[0]?.centreId ?? "");
    setNotes("");
    setErrors({});
    setCreated(null);
    mutation.reset();
    idempotencyKey.current = createIdempotencyKey();
  };

  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const parsed = DonationSubmissionSchema.safeParse({
      itemType,
      quantity: Number(quantity),
      condition,
      ...(preferredCentreId ? { preferredCentreId } : {}),
      ...(notes.trim() ? { notes: notes.trim() } : {}),
    });
    if (!parsed.success) {
      const next: FieldErrors = {};
      for (const issue of parsed.error.issues) {
        const field = issue.path[0] as keyof FieldErrors | undefined;
        if (field && !next[field]) {
          next[field] =
            field === "quantity"
              ? "Enter a whole number between 1 and 10,000."
              : issue.message;
        }
      }
      setErrors(next);
      return;
    }
    setErrors({});
    const donation = await mutation.run(() =>
      getDataProvider().createDonation(parsed.data, idempotencyKey.current),
    );
    if (donation) setCreated(donation);
  };

  const serverFieldErrors = getFieldErrors(mutation.error);

  if (created) {
    return (
      <div className="space-y-5">
        <Alert tone="success" title="Pledge submitted">
          Your pledge of {created.quantity} {created.itemType.toLowerCase()}
          {created.quantity === 1 ? "" : "s"} is now pending verification. It
          does not count as stock until a collection centre receives and
          verifies the items.
        </Alert>
        <dl className="grid gap-4 rounded-2xl border border-cream-200 bg-cream-50 p-5 sm:grid-cols-3">
          <div>
            <dt className="text-xs font-semibold uppercase tracking-[0.08em] text-ink-500">
              Reference
            </dt>
            <dd className="mt-1 font-mono text-sm text-forest-900">
              {created.donationId}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-semibold uppercase tracking-[0.08em] text-ink-500">
              Status
            </dt>
            <dd className="mt-1 text-sm font-semibold text-forest-900">
              Pending verification
            </dd>
          </div>
          <div>
            <dt className="text-xs font-semibold uppercase tracking-[0.08em] text-ink-500">
              Centre
            </dt>
            <dd className="mt-1 text-sm font-medium text-forest-900">
              {created.centreName ?? "To be assigned"}
            </dd>
          </div>
        </dl>
        <div className="flex flex-wrap gap-3">
          <ButtonLink href={`/donor/donations/${created.donationId}`}>
            View donation
            <ArrowRight aria-hidden className="size-4" />
          </ButtonLink>
          <ButtonLink
            href={`/donor/donations/${created.donationId}/tracking`}
            variant="secondary"
          >
            Track status
          </ButtonLink>
          <Button variant="ghost" onClick={resetForm}>
            Submit another
          </Button>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-5">
      {mutation.error ? (
        <Alert tone="error" title="Pledge not submitted">
          {getErrorMessage(mutation.error)}
        </Alert>
      ) : null}

      <div className="grid gap-5 sm:grid-cols-2">
        <SelectField
          label="Item type"
          name="itemType"
          required
          value={itemType}
          onChange={(event) =>
            setItemType(ItemTypeSchema.parse(event.target.value))
          }
          error={errors.itemType ?? serverFieldErrors.itemType}
        >
          <option value="BLANKET">Blanket</option>
          <option value="JACKET">Jacket</option>
        </SelectField>
        <TextField
          label="Quantity"
          name="quantity"
          type="number"
          inputMode="numeric"
          min={1}
          max={10000}
          step={1}
          required
          value={quantity}
          onChange={(event) => setQuantity(event.target.value)}
          error={errors.quantity ?? serverFieldErrors.quantity}
        />
      </div>

      <SelectField
        label="Item condition"
        name="condition"
        required
        hint="Collection-centre staff set the final verified condition after inspection."
        value={condition}
        onChange={(event) =>
          setCondition(DonationConditionSchema.parse(event.target.value))
        }
        error={errors.condition ?? serverFieldErrors.condition}
      >
        <option value="NEW">New</option>
        <option value="GENTLY_USED">Gently used</option>
      </SelectField>

      {mock ? (
        <SelectField
          label="Preferred collection centre"
          name="preferredCentreId"
          value={preferredCentreId}
          onChange={(event) => setPreferredCentreId(event.target.value)}
          hint="Demo centre records only. No real partner centres are listed."
          error={
            errors.preferredCentreId ?? serverFieldErrors.preferredCentreId
          }
        >
          {centres.map((centre) => (
            <option key={centre.centreId} value={centre.centreId}>
              {centre.name}
            </option>
          ))}
        </SelectField>
      ) : (
        <TextField
          label="Preferred collection centre ID (optional)"
          name="preferredCentreId"
          value={preferredCentreId}
          onChange={(event) => setPreferredCentreId(event.target.value)}
          hint="The centre list endpoint is not in the contract yet."
          error={
            errors.preferredCentreId ?? serverFieldErrors.preferredCentreId
          }
        />
      )}

      <TextareaField
        label="Notes for the centre (optional)"
        name="notes"
        maxLength={500}
        rows={3}
        hint={`${notes.length}/500 characters. Do not include personal details of other people.`}
        value={notes}
        onChange={(event) => setNotes(event.target.value)}
        error={errors.notes ?? serverFieldErrors.notes}
      />

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={mutation.pending}>
          <PackagePlus aria-hidden className="size-4" />
          {mutation.pending ? "Submitting pledge…" : "Submit pledge"}
        </Button>
        <p className="text-xs text-ink-500">
          No payment is needed. Stock does not change at this step.
        </p>
      </div>
    </form>
  );
}
