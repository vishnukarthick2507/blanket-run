"use client";

import { Card } from "@/components/ui/Card";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/Feedback";
import { PageHeader } from "@/components/ui/PageHeader";
import { TaskList } from "@/components/volunteer/TaskCard";
import { useAuth } from "@/lib/auth/AuthContext";
import { getDataProvider } from "@/lib/data";
import { ACTIVE_TASK_STATUSES } from "@/lib/domain/workflow";
import { useResource } from "@/lib/hooks/useResource";
import type { DeliveryTask } from "@/lib/types";

export default function DeliveryProgressPage() {
  const { session } = useAuth();
  const { data, error, loading, reload } = useResource<
    DeliveryTask[]
  >(async () => {
    const assigned = await getDataProvider().listTasks({
      scope: "assigned",
      pageSize: 100,
    });
    return assigned.items.filter((task) =>
      ACTIVE_TASK_STATUSES.includes(task.status),
    );
  }, [session?.userId]);

  const tasks = data ?? [];

  return (
    <>
      <PageHeader
        eyebrow="Delivery progress"
        title="Deliveries in progress"
        description="Follow each active delivery through pickup, handover, and shelter receipt confirmation."
      />

      {loading ? (
        <LoadingState label="Loading deliveries in progress…" />
      ) : error ? (
        <ErrorState error={error} onRetry={reload} />
      ) : (
        <Card>
          <TaskList
            tasks={tasks}
            hrefBase="/volunteer/assigned"
            showShelter
            empty={
              <EmptyState
                title="No deliveries in progress"
                description="When you claim a task, its progress will be tracked here until the shelter confirms receipt."
                actionLabel="Browse open tasks"
                actionHref="/volunteer/tasks"
              />
            }
          />
        </Card>
      )}
    </>
  );
}
