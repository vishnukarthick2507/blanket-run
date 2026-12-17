"use client";

import {
  ShelterRequestSchema,
  type ShelterRequest as ShelterRequestInput,
} from "@blanket-run/shared";
import { ArrowRight, ClipboardPlus } from "lucide-react";
import { useRef, useState, type FormEvent } from "react";
import { Alert } from "@/components/ui/Alert";
import { Button, ButtonLink } from "@/components/ui/Button";
import { SelectField, TextareaField, TextField } from "@/components/ui/Field";
import {
  createIdempotencyKey,
  getErrorMessage,
  getFieldErrors,
} from "@/lib/api/client";
import { getDataProvider } from "@/lib/data";
import { useMutation } from "@/lib/hooks/useResource";
import type { ShelterRequest } from "@/lib/types";
import { dateInputToIso, formatDate, todayIsoDate } from "@/lib/utils";

type FieldErrors = Partial<
  Record<
    "itemType" | "quantity" | "urgency" | "neededBy" | "deliveryArea" | "notes",
    string
  >
>;

export function ShelterRequestForm() {
  const [itemType, setItemType] =
    useState<ShelterRequestInput["itemType"]>("BLANKET");
  const [quantity, setQuantity] = useState("20");
  const [urgency, setUrgency] =
    useState<ShelterRequestInput["urgency"]>("NORMAL");
  const [neededBy, setNeededBy] = useState("");
  const [deliveryArea, setDeliveryArea] = useState("");
  const [notes, setNotes] = useState("");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [created, setCreated] = useState<ShelterRequest | null>(null);
  const idempotencyKey = useRef(createIdempotencyKey());
  const mutation = useMutation();

  const reset = () => {
    setItemType("BLANKET");
    setQuantity("20");
    setUrgency("NORMAL");
    setNeededBy("");
    setDeliveryArea("");
    setNotes("");
    setErrors({});
    setCreated(null);
    mutation.reset();
    idempotencyKey.current = createIdempotencyKey();
  };

  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const payload: Record<string, unknown> = {
      itemType,
      quantity: Number(quantity),
      urgency,
    };
    if (neededBy) payload.neededBy = dateInputToIso(neededBy);
    if (deliveryArea.trim()) payload.deliveryArea = deliveryArea.trim();
    if (notes.trim()) payload.notes = notes.trim();
    const parsed = ShelterRequestSchema.safeParse(payload);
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
    const request = await mutation.run(() =>
      getDataProvider().createRequest(parsed.data, idempotencyKey.current),
    );
    if (request) setCreated(request);
  };

  const serverFieldErrors = getFieldErrors(mutation.error);

  if (created) {
    return (
      <div className="space-y-5">
        <Alert tone="success" title="Request submitted">
          Your request for {created.quantity} {created.itemType.toLowerCase()}
          (s) is submitted for review. Stock is allocated only after approval
          and only from available verified inventory.
        </Alert>
        <dl className="grid gap-4 rounded-2xl border border-cream-200 bg-cream-50 p-5 sm:grid-cols-3">
          <div>
            <dt className="text-xs font-semibold uppercase tracking-[0.08em] text-ink-500">
              Reference
            </dt>
            <dd className="mt-1 font-mono text-sm text-forest-900">
              {created.requestId}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-semibold uppercase tracking-[0.08em] text-ink-500">
              Status
            </dt>
            <dd className="mt-1 text-sm font-semibold text-forest-900">
              Submitted
            </dd>
          </div>
          <div>
            <dt className="text-xs font-semibold uppercase tracking-[0.08em] text-ink-500">
              Needed by
            </dt>
            <dd className="mt-1 text-sm font-medium text-forest-900">
              {formatDate(created.neededBy)}
            </dd>
          </div>
        </dl>
        <div className="flex flex-wrap gap-3">
          <ButtonLink href={`/shelter/requests/${created.requestId}`}>
            View request
            <ArrowRight aria-hidden className="size-4" />
          </ButtonLink>
          <ButtonLink href="/shelter/requests" variant="secondary">
            My requests
          </ButtonLink>
          <Button variant="ghost" onClick={reset}>
            Create another
          </Button>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-5">
      {mutation.error ? (
        <Alert tone="error" title="Request not submitted">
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
            setItemType(event.target.value as ShelterRequestInput["itemType"])
          }
          error={errors.itemType ?? serverFieldErrors.itemType}
        >
          <option value="BLANKET">Blanket</option>
          <option value="JACKET">Jacket</option>
        </SelectField>
        <TextField
          label="Quantity needed"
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

      <div className="grid gap-5 sm:grid-cols-2">
        <SelectField
          label="Urgency"
          name="urgency"
          required
          value={urgency}
          onChange={(event) =>
            setUrgency(event.target.value as ShelterRequestInput["urgency"])
          }
          error={errors.urgency ?? serverFieldErrors.urgency}
        >
          <option value="LOW">Low</option>
          <option value="NORMAL">Normal</option>
          <option value="HIGH">High</option>
          <option value="URGENT">Urgent</option>
        </SelectField>
        <TextField
          label="Needed by (optional)"
          name="neededBy"
          type="date"
          min={todayIsoDate()}
          value={neededBy}
          onChange={(event) => setNeededBy(event.target.value)}
          error={errors.neededBy ?? serverFieldErrors.neededBy}
        />
      </div>

      <TextField
        label="Delivery area (optional)"
        name="deliveryArea"
        hint="A general area such as a city or district. Full shelter details are shared only with the assigned volunteer."
        value={deliveryArea}
        onChange={(event) => setDeliveryArea(event.target.value)}
        error={errors.deliveryArea ?? serverFieldErrors.deliveryArea}
      />

      <TextareaField
        label="Notes for the reviewer (optional)"
        name="notes"
        rows={3}
        maxLength={500}
        hint="This note is visible to reviewers and your shelter team. Collection centre staff do not see it."
        value={notes}
        onChange={(event) => setNotes(event.target.value)}
        error={errors.notes ?? serverFieldErrors.notes}
      />

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={mutation.pending}>
          <ClipboardPlus aria-hidden className="size-4" />
          {mutation.pending ? "Submitting request…" : "Submit request"}
        </Button>
        <p className="text-xs text-ink-500">
          Requests are for blankets and jackets only.
        </p>
      </div>
    </form>
  );
}
