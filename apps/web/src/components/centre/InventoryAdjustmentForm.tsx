"use client";

import {
  InventoryAdjustmentSchema,
  ItemTypeSchema,
  VerifiedConditionSchema,
} from "@blanket-run/shared";
import { SlidersHorizontal } from "lucide-react";
import { useRef, useState, type FormEvent } from "react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { SelectField, TextField } from "@/components/ui/Field";
import { createIdempotencyKey, getErrorMessage } from "@/lib/api/client";
import { getDataProvider, isMockDataSource } from "@/lib/data";
import {
  ITEM_TYPE_LABELS,
  VERIFIED_CONDITION_LABELS,
} from "@/lib/domain/status";
import { useMutation } from "@/lib/hooks/useResource";

/**
 * Manual stock adjustment. Not in the documented API contract yet; in API mode
 * the provider returns a NOT_IMPLEMENTED error that names the proposed endpoint.
 */
export function InventoryAdjustmentForm({
  centreId,
  onAdjusted,
}: {
  centreId: string;
  onAdjusted: () => void;
}) {
  const [itemType, setItemType] = useState<"BLANKET" | "JACKET">("BLANKET");
  const [condition, setCondition] = useState<"GOOD" | "USABLE" | "DAMAGED">(
    "GOOD",
  );
  const [quantityDelta, setQuantityDelta] = useState("-1");
  const [reason, setReason] = useState("");
  const [errors, setErrors] = useState<{
    quantityDelta?: string;
    reason?: string;
  }>({});
  const [done, setDone] = useState<string | null>(null);
  const idempotencyKey = useRef(createIdempotencyKey());
  const mutation = useMutation();

  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setDone(null);
    const parsed = InventoryAdjustmentSchema.safeParse({
      itemType,
      condition,
      quantityDelta: Number(quantityDelta),
      reason,
    });
    if (!parsed.success) {
      const next: typeof errors = {};
      for (const issue of parsed.error.issues) {
        if (issue.path[0] === "quantityDelta")
          next.quantityDelta = issue.message;
        if (issue.path[0] === "reason") next.reason = issue.message;
      }
      setErrors(next);
      return;
    }
    setErrors({});
    const updated = await mutation.run(() =>
      getDataProvider().adjustInventory(
        centreId,
        parsed.data,
        idempotencyKey.current,
      ),
    );
    if (updated) {
      setDone(
        "Stock adjusted. The change is recorded in the ledger with your reason.",
      );
      setReason("");
      idempotencyKey.current = createIdempotencyKey();
      onAdjusted();
    }
  };

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      {!isMockDataSource() ? (
        <Alert tone="info" title="Awaiting backend approval">
          Manual adjustments use a proposed endpoint that is not in the API
          contract yet.
        </Alert>
      ) : null}
      {mutation.error ? (
        <Alert tone="error" title="Adjustment failed">
          {getErrorMessage(mutation.error)}
        </Alert>
      ) : null}
      {done ? <Alert tone="success">{done}</Alert> : null}

      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField
          label="Item type"
          name="itemType"
          value={itemType}
          onChange={(event) =>
            setItemType(ItemTypeSchema.parse(event.target.value))
          }
        >
          {ItemTypeSchema.options.map((option) => (
            <option key={option} value={option}>
              {ITEM_TYPE_LABELS[option]}
            </option>
          ))}
        </SelectField>
        <SelectField
          label="Condition"
          name="condition"
          value={condition}
          onChange={(event) =>
            setCondition(VerifiedConditionSchema.parse(event.target.value))
          }
        >
          {VerifiedConditionSchema.options.map((option) => (
            <option key={option} value={option}>
              {VERIFIED_CONDITION_LABELS[option]}
            </option>
          ))}
        </SelectField>
        <TextField
          label="Quantity change"
          name="quantityDelta"
          type="number"
          step={1}
          hint="Use a negative number to reduce available stock."
          value={quantityDelta}
          onChange={(event) => setQuantityDelta(event.target.value)}
          error={errors.quantityDelta}
        />
        <TextField
          label="Reason"
          name="reason"
          required
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          error={errors.reason}
        />
      </div>
      <Button type="submit" variant="secondary" disabled={mutation.pending}>
        <SlidersHorizontal aria-hidden className="size-4" />
        {mutation.pending ? "Recording adjustment…" : "Record adjustment"}
      </Button>
    </form>
  );
}
