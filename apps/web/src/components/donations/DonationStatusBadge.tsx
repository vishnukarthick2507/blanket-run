import { StatusBadge } from "@/components/ui/StatusBadge";
import {
  DONATION_STATUS,
  TASK_STATUS,
  REQUEST_STATUS,
} from "@/lib/domain/status";
import type { DonationStatus, TaskStatus, RequestStatus } from "@/lib/types";

export function DonationStatusBadge({ status }: { status: DonationStatus }) {
  const meta = DONATION_STATUS[status];
  return <StatusBadge label={meta.label} tone={meta.tone} />;
}

export function RequestStatusBadge({ status }: { status: RequestStatus }) {
  const meta = REQUEST_STATUS[status];
  return <StatusBadge label={meta.label} tone={meta.tone} />;
}

export function TaskStatusBadge({ status }: { status: TaskStatus }) {
  const meta = TASK_STATUS[status];
  return <StatusBadge label={meta.label} tone={meta.tone} />;
}
