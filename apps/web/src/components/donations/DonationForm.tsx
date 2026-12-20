"use client";

import {
  DonationConditionSchema,
  DonationSubmissionSchema,
  ItemTypeSchema,
  type DonationSubmission,
} from "@blanket-run/shared";
import { ArrowRight, Camera, PackagePlus } from "lucide-react";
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
    | "itemType"
    | "quantity"
    | "condition"
    | "preferredCentreId"
    | "notes"
    | "photo",
    string
  >
>;

const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
type PhotoContentType = (typeof PHOTO_TYPES)[number];
const MAX_PHOTO_BYTES = 5 * 1024 * 1024;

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
  const [photo, setPhoto] = useState<File | null>(null);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [created, setCreated] = useState<Donation | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<unknown>(null);
  const idempotencyKey = useRef(createIdempotencyKey());
  const mutation = useMutation();

  const resetForm = () => {
    setItemType("BLANKET");
    setQuantity("10");
    setCondition("NEW");
    setPreferredCentreId(centres[0]?.centreId ?? "");
    setNotes("");
    setPhoto(null);
    setErrors({});
    setCreated(null);
    setUploadError(null);
    setUploading(false);
    mutation.reset();
    idempotencyKey.current = createIdempotencyKey();
  };

  const uploadEvidence = async (donationId: string, file: File) => {
    const contentType = file.type as PhotoContentType;
    setUploadError(null);
    setUploading(true);
    try {
      const provider = getDataProvider();
      const presigned = await provider.presignUpload({
        purpose: "DONATION_EVIDENCE",
        contentType,
        sizeBytes: file.size,
        donationId,
      });
      // Let the browser set Content-Length from the file body; set only the
      // declared content type that was signed into the URL.
      const upload = await fetch(presigned.uploadUrl, {
        method: "PUT",
        headers: { "content-type": contentType },
        body: file,
      });
      if (!upload.ok) {
        throw new Error(
          `Photo storage rejected the upload (${upload.status}).`,
        );
      }
      await provider.confirmUpload({
        purpose: "DONATION_EVIDENCE",
        objectKey: presigned.objectKey,
        contentType,
        sizeBytes: file.size,
        donationId,
      });
    } catch (caught) {
      setUploadError(caught);
    } finally {
      setUploading(false);
    }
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
    if (photo) {
      if (!PHOTO_TYPES.includes(photo.type as PhotoContentType)) {
        setErrors({ photo: "Choose a JPG, PNG, or WebP photograph." });
        return;
      }
      if (photo.size > MAX_PHOTO_BYTES) {
        setErrors({ photo: "The photograph must be 5 MB or smaller." });
        return;
      }
    } else if (!mock) {
      setErrors({
        photo:
          "Add at least one photograph so centre staff can verify the items.",
      });
      return;
    }
    setErrors({});
    const donation = await mutation.run(() =>
      getDataProvider().createDonation(parsed.data, idempotencyKey.current),
    );
    if (donation) {
      setCreated(donation);
      if (photo && !mock) await uploadEvidence(donation.donationId, photo);
    }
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
        {uploading ? (
          <Alert tone="info" title="Uploading photograph">
            Your pledge is saved. The photograph is uploading now.
          </Alert>
        ) : null}
        {uploadError ? (
          <Alert tone="error" title="Photograph was not uploaded">
            Your pledge is saved, but the photograph upload failed:{" "}
            {getErrorMessage(uploadError)} You can retry the upload now.
            {photo ? (
              <div className="mt-3">
                <Button
                  type="button"
                  variant="secondary"
                  disabled={uploading}
                  onClick={() => void uploadEvidence(created.donationId, photo)}
                >
                  Retry photograph upload
                </Button>
              </div>
            ) : null}
          </Alert>
        ) : null}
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

      <div className="space-y-2">
        <label
          htmlFor="donation-photo"
          className="block text-sm font-semibold text-forest-900"
        >
          Donation photograph{mock ? " (preview does not upload files)" : ""}
        </label>
        <input
          id="donation-photo"
          name="photo"
          type="file"
          accept="image/jpeg,image/png,image/webp"
          capture="environment"
          onChange={(event) => {
            setPhoto(event.target.files?.[0] ?? null);
            setErrors((current) => {
              const next = { ...current };
              delete next.photo;
              return next;
            });
          }}
          aria-invalid={Boolean(errors.photo ?? serverFieldErrors.photo)}
          className="block w-full rounded-xl border border-cream-300 bg-white px-3.5 py-2.5 text-sm text-ink-900 file:mr-3 file:rounded-full file:border-0 file:bg-forest-700 file:px-4 file:py-1.5 file:text-xs file:font-semibold file:text-cream-50 hover:border-forest-300"
        />
        <p className="flex items-start gap-2 text-xs leading-5 text-ink-500">
          <Camera aria-hidden className="mt-0.5 size-3.5 shrink-0" />
          {mock
            ? "Demo mode does not store photographs. In API mode, add a JPG, PNG, or WebP image up to 5 MB."
            : "Add a clear JPG, PNG, or WebP photograph up to 5 MB. Centre staff use it to verify your donation."}
        </p>
        {(errors.photo ?? serverFieldErrors.photo) ? (
          <p className="text-xs font-medium text-red-700">
            {errors.photo ?? serverFieldErrors.photo}
          </p>
        ) : null}
      </div>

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
