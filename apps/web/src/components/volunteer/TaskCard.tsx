import { ChevronRight, MapPin, Package } from "lucide-react";
import Link from "next/link";
import { TaskStatusBadge } from "@/components/donations/DonationStatusBadge";
import {
  ITEM_TYPE_LABELS,
  VERIFIED_CONDITION_LABELS,
} from "@/lib/domain/status";
import type { DeliveryTask } from "@/lib/types";
import { formatDateTime, pluralise } from "@/lib/utils";

export function TaskList({
  tasks,
  hrefBase = "/volunteer/tasks",
  empty,
  showShelter = false,
}: {
  tasks: DeliveryTask[];
  hrefBase?: string;
  empty: React.ReactNode;
  showShelter?: boolean;
}) {
  if (tasks.length === 0) return <>{empty}</>;
  return (
    <ul className="divide-y divide-cream-100">
      {tasks.map((task) => (
        <li key={task.taskId}>
          <Link
            href={`${hrefBase}/${task.taskId}`}
            className="group flex flex-col gap-3 px-5 py-4 transition-colors hover:bg-cream-50 sm:flex-row sm:items-center sm:justify-between sm:px-6"
          >
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <p className="font-semibold text-forest-900">
                  {task.quantity}{" "}
                  {pluralise(
                    task.quantity,
                    ITEM_TYPE_LABELS[task.itemType].toLowerCase(),
                  )}
                </p>
                <TaskStatusBadge status={task.status} />
                <span className="rounded-full border border-cream-300 bg-white px-2.5 py-1 text-xs font-semibold text-ink-700">
                  {VERIFIED_CONDITION_LABELS[task.condition]}
                </span>
              </div>
              <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-500">
                <span className="inline-flex items-center gap-1">
                  <Package aria-hidden className="size-3.5" />
                  Pickup: {task.centreName}
                </span>
                <span className="inline-flex items-center gap-1">
                  <MapPin aria-hidden className="size-3.5" />
                  Deliver to: {task.deliveryArea ?? "Area shared after claim"}
                </span>
              </p>
              <p className="mt-1 text-xs text-ink-500">
                {showShelter && task.shelterName
                  ? `Shelter: ${task.shelterName} · `
                  : ""}
                {task.volunteerName
                  ? `Volunteer: ${task.volunteerName} · `
                  : ""}
                Updated {formatDateTime(task.updatedAt)}
              </p>
            </div>
            <span className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-forest-700 group-hover:text-forest-900">
              Open task
              <ChevronRight aria-hidden className="size-4" />
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
