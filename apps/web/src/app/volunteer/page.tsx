"use client";

import {
  ArrowRight,
  ClipboardCheck,
  History,
  ListChecks,
  Truck,
} from "lucide-react";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { TaskList } from "@/components/volunteer/TaskCard";
import { ButtonLink } from "@/components/ui/Button";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/Feedback";
import { PageHeader } from "@/components/ui/PageHeader";
import { StatCard } from "@/components/ui/StatCard";
import { useAuth } from "@/lib/auth/AuthContext";
import { getDataProvider } from "@/lib/data";
import { ACTIVE_TASK_STATUSES } from "@/lib/domain/workflow";
import { useResource } from "@/lib/hooks/useResource";
import type { DeliveryTask, Paginated } from "@/lib/types";

export default function VolunteerOverviewPage() {
  const { session } = useAuth();
  const { data, error, loading, reload } = useResource<{
    open: Paginated<DeliveryTask>;
    assigned: Paginated<DeliveryTask>;
  }>(async () => {
    const provider = getDataProvider();
    const [open, assigned] = await Promise.all([
      provider.listTasks({ scope: "open", pageSize: 50 }),
      provider.listTasks({ scope: "assigned", pageSize: 50 }),
    ]);
    return { open, assigned };
  }, [session?.userId]);

  const open = data?.open.items ?? [];
  const assigned = data?.assigned.items ?? [];
  const firstName = session?.name.split(" ")[0] ?? "there";
  const active = assigned.filter((task) =>
    ACTIVE_TASK_STATUSES.includes(task.status),
  );
  const completed = assigned.filter((task) => task.status === "COMPLETED");
  const awaitingReceipt = assigned.filter(
    (task) => task.status === "AWAITING_RECEIPT_CONFIRMATION",
  );

  return (
    <>
      <PageHeader
        eyebrow="Volunteer dashboard"
        title={`Welcome, ${firstName}`}
        description="Claim an open task, collect the items from the centre, and hand them over at the shelter."
        actions={
          <ButtonLink href="/volunteer/tasks">
            <ListChecks aria-hidden className="size-4" />
            Find a task
          </ButtonLink>
        }
      />

      {loading ? (
        <LoadingState label="Loading your tasks…" />
      ) : error ? (
        <ErrorState error={error} onRetry={reload} />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard
              label="Open tasks"
              value={open.length}
              icon={ListChecks}
              tone="amber"
              hint="Available for any active volunteer"
            />
            <StatCard
              label="Your active tasks"
              value={active.length}
              icon={Truck}
              tone="neutral"
              hint="Claimed, picked up, in transit, or awaiting receipt"
            />
            <StatCard
              label="Awaiting shelter receipt"
              value={awaitingReceipt.length}
              icon={ClipboardCheck}
              hint="Complete after the shelter confirms"
            />
            <StatCard
              label="Completed"
              value={completed.length}
              icon={History}
              hint="Receipt confirmed by the shelter"
            />
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader
                title="Open delivery tasks"
                description="Open tasks show the pickup centre and delivery area only."
                action={
                  <ButtonLink href="/volunteer/tasks" variant="ghost" size="sm">
                    View all
                    <ArrowRight aria-hidden className="size-4" />
                  </ButtonLink>
                }
              />
              <TaskList
                tasks={open.slice(0, 3)}
                empty={
                  <CardBody>
                    <EmptyState
                      title="No open tasks right now"
                      description="New tasks appear when a collection centre reserves stock for an approved request."
                    />
                  </CardBody>
                }
              />
            </Card>

            <Card>
              <CardHeader
                title="Your assigned tasks"
                action={
                  <ButtonLink
                    href="/volunteer/assigned"
                    variant="ghost"
                    size="sm"
                  >
                    View all
                    <ArrowRight aria-hidden className="size-4" />
                  </ButtonLink>
                }
              />
              <TaskList
                tasks={assigned.slice(0, 3)}
                hrefBase="/volunteer/assigned"
                empty={
                  <CardBody>
                    <EmptyState
                      title="No tasks assigned yet"
                      description="Claim an open task and it will appear here with the pickup and delivery details."
                    />
                  </CardBody>
                }
              />
            </Card>
          </div>
        </>
      )}
    </>
  );
}
