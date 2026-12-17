"use client";

import { Card } from "@/components/ui/Card";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/Feedback";
import { PageHeader } from "@/components/ui/PageHeader";
import { TaskList } from "@/components/volunteer/TaskCard";
import { useAuth } from "@/lib/auth/AuthContext";
import { getDataProvider } from "@/lib/data";
import { nextVolunteerAction } from "@/lib/domain/workflow";
import { useResource } from "@/lib/hooks/useResource";
import type { DeliveryTask } from "@/lib/types";

/** Tasks that are waiting for the volunteer's next confirmation action. */
export default function PickupDeliveryConfirmPage() {
  const { session } = useAuth();
  const { data, error, loading, reload } = useResource<
    DeliveryTask[]
  >(async () => {
    const assigned = await getDataProvider().listTasks({
      scope: "assigned",
      pageSize: 100,
    });
    return assigned.items.filter((task) => nextVolunteerAction(task) !== null);
  }, [session?.userId]);

  const tasks = data ?? [];

  return (
    <>
      <PageHeader
        eyebrow="Pickup and delivery confirmation"
        title="Next confirmations"
        description="Confirm pickup at the centre, then confirm the handover when the items reach the shelter. The shelter confirms receipt to complete the delivery."
      />

      {loading ? (
        <LoadingState label="Loading confirmation queue…" />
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
                title="No confirmations are waiting"
                description="Claimed tasks that need a pickup or handover confirmation will appear here."
                actionLabel="View my tasks"
                actionHref="/volunteer/assigned"
              />
            }
          />
        </Card>
      )}
    </>
  );
}
