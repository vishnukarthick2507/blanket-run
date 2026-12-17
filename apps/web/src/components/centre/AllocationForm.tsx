"use client";

import {
  AllocationCreateSchema,
  VerifiedConditionSchema,
  type VerifiedCondition,
} from "@blanket-run/shared";
import { useRef, useState, type FormEvent } from "react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { SelectField, TextField } from "@/components/ui/Field";
import { createIdempotencyKey, getErrorMessage } from "@/lib/api/client";
import { getDataProvider } from "@/lib/data";
import {
  availableForAllocation,
  remainingToAllocate,
  validateAllocation,
} from "@/lib/domain/workflow";
import {
  VERIFIED_CONDITION_LABELS,
  ITEM_TYPE_LABELS,
} from "@/lib/domain/status";
import { useMutation } from "@/lib/hooks/useResource";
import type { InventoryBalance, ShelterRequest } from "@/lib/types";

/**
 * Reserves verified stock against an approved shelter request.
 * Uses POST /v1/requests/{requestId}/allocations with an Idempotency-Key.
 */
export function AllocationForm({
  request,
  centreId,
  centreName,
  balances,
  onAllocated,
}: {
  request: ShelterRequest;
  centreId: string;
  centreName: string;
  balances: InventoryBalance[];
  onAllocated: () => void;
}) {
  const remaining = remainingToAllocate(request);
  const [condition, setCondition] = useState<VerifiedCondition>("GOOD");
  const [quantity, setQuantity] = useState(String(remaining));
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const idempotencyKey = useRef(createIdempotencyKey());
  const mutation = useMutation();

  const available = availableForAllocation(balances, centreId, {
    itemType: request.itemType,
    condition,
  });

  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    const parsed = AllocationCreateSchema.safeParse({
      centreId,
      itemType: request.itemType,
      condition,
      quantity: Number(quantity),
    });
    if (!parsed.success) {
      setError("Enter a whole number of items to reserve.");
      return;
    }
    const issues = validateAllocation(request, parsed.data, balances);
    if (issues.length > 0) {
      setError(issues[0]?.message ?? "The allocation is not valid.");
      return;
    }
    const allocation = await mutation.run(() =>
      getDataProvider().createAllocation(
        request.requestId,
        parsed.data,
        idempotencyKey.current,
      ),
    );
    if (allocation) {
      setDone(true);
      onAllocated();
    }
  };

  if (done) {
    return (
      <Alert tone="success" title="Stock reserved">
        The reservation is recorded and an open delivery task is ready for a
        volunteer.
      </Alert>
    );
  }

  if (remaining === 0) {
    return null;
  }

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      {mutation.error ? (
        <Alert tone="error" title="Allocation failed">
          {getErrorMessage(mutation.error)}
        </Alert>
      ) : null}
      {error ? <Alert tone="error">{error}</Alert> : null}

      <div className="flex flex-wrap gap-2 text-xs text-ink-500">
        <span className="rounded-full bg-cream-100 px-2.5 py-1 font-medium text-ink-700">
          {ITEM_TYPE_LABELS[request.itemType]} · {remaining} still needed
        </span>
        <span className="rounded-full bg-cream-100 px-2.5 py-1 font-medium text-ink-700">
          {centreName} · {available} available
        </span>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <SelectField
          label="Condition"
          name="condition"
          value={condition}
          onChange={(event) =>
            setCondition(VerifiedConditionSchema.parse(event.target.value))
          }
        >
          {(["GOOD", "USABLE"] as const).map((option) => (
            <option key={option} value={option}>
              {VERIFIED_CONDITION_LABELS[option]}
            </option>
          ))}
        </SelectField>
        <TextField
          label="Quantity to reserve"
          name="quantity"
          type="number"
          inputMode="numeric"
          min={1}
          max={remaining}
          step={1}
          value={quantity}
          onChange={(event) => setQuantity(event.target.value)}
        />
        <div className="flex items-end">
          <Button type="submit" disabled={mutation.pending} className="w-full">
            {mutation.pending ? "Reserving…" : "Reserve stock"}
          </Button>
        </div>
      </div>
    </form>
  );
}
