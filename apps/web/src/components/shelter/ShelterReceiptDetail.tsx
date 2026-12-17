"use client";

import { Alert } from "@/components/ui/Alert";
import { ButtonLink } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { DetailList } from "@/components/ui/DetailList";
import { ErrorState, LoadingState } from "@/components/ui/Feedback";
import { PageHeader } from "@/components/ui/PageHeader";
import { TaskStatusBadge } from "@/components/donations/DonationStatusBadge";
import { Timeline } from "@/components/ui/Timeline";
import { ReceiptConfirmForm } from "@/components/shelter/ReceiptConfirmForm";
import { getDataProvider } from "@/lib/data";
import {
  ITEM_TYPE_LABELS,
  VERIFIED_CONDITION_LABELS,
} from "@/lib/domain/status";
import { useResource } from "@/lib/hooks/useResource";
import type { DeliveryTask } from "@/lib/types";
import { formatDateTime, pluralise } from "@/lib/utils";

export function ShelterReceiptDetail({ taskId }: { taskId: string }) {
  const {
    data: task,
    error,
    loading,
    reload,
  } = useResource<DeliveryTask>(
    () => getDataProvider().getTask(taskId),
    [taskId],
  );

  if (loading) return <LoadingState label="Loading delivery…" />;
  if (error || !task) {
    return (
      <ErrorState
        error={error ?? new Error("Delivery not found.")}
        title="We could not open this delivery"
        onRetry={reload}
      />
    );
  }

  const label = ITEM_TYPE_LABELS[task.itemType].toLowerCase();
  const canConfirm = task.status === "AWAITING_RECEIPT_CONFIRMATION";

  return (
    <>
      <PageHeader
        backHref="/shelter/receipts"
        backLabel="Delivery receipts"
        eyebrow="Delivery receipt confirmation"
        title={`${task.quantity} ${pluralise(task.quantity, label)} from ${task.centreName}`}
        description={`Delivery task ${task.taskId}`}
        actions={<TaskStatusBadge status={task.status} />}
      />

      <div className="grid gap-6 lg:grid-cols-[0.9fr_1.1fr]">
        <Card className="self-start">
          <CardHeader title="Delivery details" />
          <CardBody>
            <DetailList
              items={[
                { label: "Item type", value: ITEM_TYPE_LABELS[task.itemType] },
                {
                  label: "Verified condition",
                  value: VERIFIED_CONDITION_LABELS[task.condition],
                },
                { label: "Expected quantity", value: task.expectedQuantity },
                { label: "Collection centre", value: task.centreName },
                {
                  label: "Volunteer",
                  value: task.volunteerName ?? "Not assigned",
                },
                {
                  label: "Delivery area",
                  value: task.deliveryArea ?? "Not given",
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
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="Confirm receipt"
            description="Only the destination shelter can confirm receipt. This completes the delivery."
          />
          <CardBody>
            {canConfirm ? (
              <ReceiptConfirmForm task={task} onConfirmed={reload} />
            ) : (
              <div className="space-y-4">
                <Alert tone={task.status === "COMPLETED" ? "success" : "info"}>
                  {task.status === "COMPLETED"
                    ? `Receipt was confirmed for ${task.receivedQuantity ?? 0} of ${task.expectedQuantity} item(s). Missing: ${task.missingQuantity ?? 0}. Damaged: ${task.damagedQuantity ?? 0}.`
                    : "This delivery is not awaiting receipt confirmation, so there is nothing to confirm right now."}
                </Alert>
                <div className="flex flex-wrap gap-3">
                  <ButtonLink href="/shelter/receipts" variant="secondary">
                    Back to receipts
                  </ButtonLink>
                  <ButtonLink href={`/shelter/requests/${task.requestId}`}>
                    View request
                  </ButtonLink>
                </div>
              </div>
            )}
          </CardBody>
        </Card>
      </div>

      <Card>
        <CardHeader title="Delivery history" />
        <CardBody>
          <Timeline
            items={task.events.map((event) => ({
              id: event.eventId,
              title:
                event.type === "RECEIPT_CONFIRMED"
                  ? "Receipt confirmed"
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
                  : event.type === "COMPLETED"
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
