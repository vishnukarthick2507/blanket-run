"use client";

import {
  TaskStatusUpdateSchema,
  type TaskStatusUpdateInput,
} from "@blanket-run/shared";
import { CheckCircle2, Lock } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Alert } from "@/components/ui/Alert";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { DetailList } from "@/components/ui/DetailList";
import { ErrorState, LoadingState } from "@/components/ui/Feedback";
import { TextareaField } from "@/components/ui/Field";
import { PageHeader } from "@/components/ui/PageHeader";
import { TaskStatusBadge } from "@/components/donations/DonationStatusBadge";
import { Timeline } from "@/components/ui/Timeline";
import { getErrorMessage } from "@/lib/api/client";
import { getDataProvider } from "@/lib/data";
import {
  ITEM_TYPE_LABELS,
  TASK_STATUS,
  VERIFIED_CONDITION_LABELS,
} from "@/lib/domain/status";
import {
  TASK_ACTION_LABELS,
  nextVolunteerAction,
  taskCanBeClaimed,
} from "@/lib/domain/workflow";
import { useMutation, useResource } from "@/lib/hooks/useResource";
import type { DeliveryTask } from "@/lib/types";
import { formatDateTime, pluralise } from "@/lib/utils";

export function VolunteerTaskDetail({ taskId }: { taskId: string }) {
  const {
    data: task,
    error,
    loading,
    reload,
  } = useResource<DeliveryTask>(
    () => getDataProvider().getTask(taskId),
    [taskId],
  );
  const [notes, setNotes] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [evidenceFile, setEvidenceFile] = useState<File | null>(null);
  const [uploadingEvidence, setUploadingEvidence] = useState(false);
  const [uploadedEvidenceId, setUploadedEvidenceId] = useState<string | null>(
    null,
  );
  const mutation = useMutation();

  if (loading) return <LoadingState label="Loading delivery task…" />;
  if (error || !task) {
    return (
      <ErrorState
        error={error ?? new Error("Task not found.")}
        title="We could not open this task"
        onRetry={reload}
      />
    );
  }

  const isOpen = taskCanBeClaimed(task);
  const nextAction = isOpen ? null : nextVolunteerAction(task);
  const label = ITEM_TYPE_LABELS[task.itemType].toLowerCase();

  const onClaim = async () => {
    setNotice(null);
    setValidationError(null);
    const claimed = await mutation.run(() =>
      getDataProvider().claimTask(task.taskId),
    );
    if (claimed) {
      setNotice(
        "Task claimed. Pick up the items from the collection centre, then confirm pickup.",
      );
      reload();
    }
  };

  const runStatusUpdate = async (status: TaskStatusUpdateInput["status"]) => {
    setNotice(null);
    setValidationError(null);
    const trimmed = notes.trim();
    if ((status === "FAILED" || status === "RETURNED") && trimmed.length < 3) {
      setValidationError(
        "Add a short note so the centre and shelter understand what happened.",
      );
      return;
    }
    const parsed = TaskStatusUpdateSchema.safeParse({
      status,
      ...(trimmed ? { notes: trimmed } : {}),
    });
    if (!parsed.success) {
      setValidationError("Choose a valid task update.");
      return;
    }
    const updated = await mutation.run(() =>
      getDataProvider().updateTaskStatus(task.taskId, parsed.data),
    );
    if (updated) {
      setNotes("");
      setNotice(
        status === "AWAITING_RECEIPT_CONFIRMATION"
          ? "Handover confirmed. The shelter will confirm receipt to complete the delivery."
          : status === "IN_TRANSIT"
            ? "Delivery started. The shelter must confirm receipt to complete the delivery."
            : status === "RETURNED"
              ? "Return recorded. Items stay reserved until centre staff verify the physical return."
              : `${TASK_ACTION_LABELS[status]} recorded.`,
      );
      reload();
    }
  };

  const onSubmitStatus = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (nextAction) await runStatusUpdate(nextAction);
  };

  const onUploadEvidence = async () => {
    if (!evidenceFile) return;
    setNotice(null);
    setValidationError(null);
    const allowedTypes = new Set([
      "image/jpeg",
      "image/png",
      "image/webp",
      "application/pdf",
    ]);
    if (!allowedTypes.has(evidenceFile.type)) {
      setValidationError("Upload a JPEG, PNG, WebP image or PDF.");
      return;
    }
    if (evidenceFile.size > 5 * 1024 * 1024) {
      setValidationError("File must be 5 MB or smaller.");
      return;
    }
    setUploadingEvidence(true);
    try {
      const provider = getDataProvider();
      const purpose =
        task.status === "RETURNED" ? "RETURN_EVIDENCE" : "DELIVERY_EVIDENCE";
      const contentType = evidenceFile.type as
        "image/jpeg" | "image/png" | "image/webp" | "application/pdf";
      const presigned = await provider.presignUpload({
        purpose,
        contentType,
        sizeBytes: evidenceFile.size,
        taskId: task.taskId,
      });
      const putRes = await fetch(presigned.uploadUrl, {
        method: "PUT",
        headers: presigned.requiredHeaders,
        body: evidenceFile,
      });
      if (!putRes.ok) {
        throw new Error(`Upload failed (${putRes.status}).`);
      }
      const confirmed = await provider.confirmUpload({
        purpose,
        objectKey: presigned.objectKey,
        contentType,
        sizeBytes: evidenceFile.size,
        taskId: task.taskId,
      });
      setUploadedEvidenceId(confirmed.evidenceId);
      setEvidenceFile(null);
      setNotice("Delivery evidence uploaded and verified.");
      reload();
    } catch (err) {
      setValidationError(getErrorMessage(err));
    } finally {
      setUploadingEvidence(false);
    }
  };

  return (
    <>
      <PageHeader
        backHref={isOpen ? "/volunteer/tasks" : "/volunteer/assigned"}
        backLabel={isOpen ? "Available tasks" : "My assigned tasks"}
        eyebrow="Delivery task"
        title={`${task.quantity} ${pluralise(task.quantity, label)} · ${task.deliveryArea ?? "Delivery"}`}
        description={`Task ${task.taskId}`}
        actions={<TaskStatusBadge status={task.status} />}
      />

      {notice ? <Alert tone="success">{notice}</Alert> : null}
      {mutation.error ? (
        <Alert tone="error" title="Task could not be updated">
          {getErrorMessage(mutation.error)}
        </Alert>
      ) : null}
      {validationError ? <Alert tone="error">{validationError}</Alert> : null}

      <div className="grid gap-6 lg:grid-cols-[0.9fr_1.1fr]">
        <Card className="self-start">
          <CardHeader title="Task details" />
          <CardBody className="space-y-5">
            <DetailList
              items={[
                { label: "Item type", value: ITEM_TYPE_LABELS[task.itemType] },
                { label: "Quantity", value: task.quantity },
                {
                  label: "Verified condition",
                  value: VERIFIED_CONDITION_LABELS[task.condition],
                },
                { label: "Pickup centre", value: task.centreName },
                {
                  label: "Pickup address",
                  value:
                    task.centreAddress ?? "Shared by the centre after claim",
                },
                {
                  label: "Delivery area",
                  value: task.deliveryArea ?? "Shared after claim",
                },
                {
                  label: "Shelter",
                  value: task.shelterName ?? "Shared after claim",
                },
                { label: "Request", value: task.requestId },
                ...(task.receivedQuantity !== undefined
                  ? [
                      {
                        label: "Received quantity",
                        value: task.receivedQuantity,
                      },
                      {
                        label: "Missing quantity",
                        value: task.missingQuantity ?? 0,
                      },
                      {
                        label: "Damaged quantity",
                        value: task.damagedQuantity ?? 0,
                      },
                    ]
                  : []),
                {
                  label: "Last updated",
                  value: formatDateTime(task.updatedAt),
                },
              ]}
            />
            <div className="rounded-xl border border-cream-200 bg-cream-50 p-4 text-sm leading-6 text-ink-500">
              {TASK_STATUS[task.status].description ??
                "Choose the next valid step for this delivery."}
            </div>
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title={isOpen ? "Claim this task" : "Next step"}
            description={
              isOpen
                ? "Only one volunteer can claim a task. If another volunteer claims it first, you will see a conflict message."
                : "Delivery completes only after the shelter confirms receipt."
            }
          />
          <CardBody className="space-y-4">
            {isOpen ? (
              <>
                <Alert tone="info" title="Shelter details stay private">
                  The shelter name and exact handover details are shared after
                  you claim this task.
                </Alert>
                <Button onClick={onClaim} disabled={mutation.pending} size="lg">
                  <CheckCircle2 aria-hidden className="size-4" />
                  {mutation.pending ? "Claiming…" : "Claim delivery task"}
                </Button>
              </>
            ) : nextAction ? (
              <form onSubmit={onSubmitStatus} className="space-y-4">
                <Alert tone="info">
                  {nextAction === "PICKED_UP"
                    ? "Confirm that you collected the items from the collection centre."
                    : nextAction === "IN_TRANSIT"
                      ? "Confirm that you are taking the items to the shelter."
                      : "Confirm that you handed the items over at the shelter. The shelter must still confirm receipt."}
                </Alert>
                <TextareaField
                  label="Note (optional)"
                  name="notes"
                  rows={3}
                  maxLength={500}
                  value={notes}
                  onChange={(event) => setNotes(event.target.value)}
                />
                <div className="flex flex-wrap gap-3">
                  <Button type="submit" disabled={mutation.pending}>
                    {mutation.pending
                      ? "Saving…"
                      : TASK_ACTION_LABELS[nextAction]}
                  </Button>
                  <Button
                    variant="secondary"
                    onClick={() => void runStatusUpdate("RETURNED")}
                    disabled={mutation.pending}
                  >
                    {TASK_ACTION_LABELS.RETURNED}
                  </Button>
                </div>
                <p className="text-xs text-ink-500">
                  To mark a task as failed or returned, add a short note first,
                  then choose the action.
                </p>
              </form>
            ) : (
              <div className="space-y-4">
                <Alert tone={task.status === "COMPLETED" ? "success" : "info"}>
                  {task.status === "COMPLETED"
                    ? `The shelter confirmed receipt of ${task.receivedQuantity ?? 0} of ${task.expectedQuantity} item(s). The delivery is complete.`
                    : task.status === "AWAITING_RECEIPT_CONFIRMATION"
                      ? "The items are with the shelter. Delivery completes when the shelter confirms receipt."
                      : "This task is closed. Stock stays reserved until centre staff resolve the exception."}
                </Alert>
                <ButtonLink href="/volunteer/assigned" variant="secondary">
                  Back to my tasks
                </ButtonLink>
              </div>
            )}
            {!isOpen &&
            !nextAction &&
            task.status === "AWAITING_RECEIPT_CONFIRMATION" ? (
              <p className="flex items-start gap-2 text-xs text-ink-500">
                <Lock aria-hidden className="mt-0.5 size-3.5 shrink-0" />
                Only the destination shelter can mark this delivery as complete.
              </p>
            ) : null}

            {!isOpen ? (
              <div className="border-t border-cream-200 pt-4 space-y-3">
                <p className="text-xs font-semibold uppercase tracking-[0.08em] text-ink-500">
                  Delivery evidence
                </p>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp,application/pdf"
                  aria-label="Upload delivery evidence"
                  onChange={(e) => setEvidenceFile(e.target.files?.[0] ?? null)}
                  className="block w-full text-xs text-ink-600 file:mr-3 file:rounded-full file:border-0 file:bg-forest-50 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-forest-800 hover:file:bg-forest-100"
                />
                {evidenceFile ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    disabled={uploadingEvidence}
                    onClick={() => void onUploadEvidence()}
                  >
                    {uploadingEvidence ? "Uploading…" : "Upload delivery proof"}
                  </Button>
                ) : null}
                {uploadedEvidenceId ? (
                  <p className="text-xs text-forest-700">
                    Evidence recorded ({uploadedEvidenceId}).
                  </p>
                ) : null}
              </div>
            ) : null}
          </CardBody>
        </Card>
      </div>

      <Card>
        <CardHeader title="Task history" />
        <CardBody>
          <Timeline
            items={task.events.map((event) => ({
              id: event.eventId,
              title:
                event.type === "RECEIPT_CONFIRMED"
                  ? "Shelter confirmed receipt"
                  : event.type === "SHORT_RECEIPT"
                    ? "Short receipt recorded"
                    : event.type
                        .replaceAll("_", " ")
                        .toLowerCase()
                        .replace(/^./, (char) => char.toUpperCase()),
              description: event.description,
              time: event.createdAt,
              tone:
                event.type === "SHORT_RECEIPT" ||
                event.type === "FAILED" ||
                event.type === "RETURNED"
                  ? "red"
                  : event.type === "COMPLETED" ||
                      event.type === "RECEIPT_CONFIRMED"
                    ? "green"
                    : event.type === "AWAITING_RECEIPT_CONFIRMATION"
                      ? "amber"
                      : "blue",
            }))}
          />
        </CardBody>
      </Card>
    </>
  );
}
