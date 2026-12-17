"use client";

import { Card } from "@/components/ui/Card";
import { ListFooter } from "@/components/ui/DetailList";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/Feedback";
import { PageHeader } from "@/components/ui/PageHeader";
import { TaskList } from "@/components/volunteer/TaskCard";
import { useAuth } from "@/lib/auth/AuthContext";
import { getDataProvider } from "@/lib/data";
import { usePaginatedResource } from "@/lib/hooks/useResource";
import type { DeliveryTask } from "@/lib/types";

export default function AssignedTasksPage() {
  const { session } = useAuth();
  const { items, error, loading, loadingMore, hasMore, loadMore, reload } =
    usePaginatedResource<DeliveryTask>(
      (nextToken) =>
        getDataProvider().listTasks({
          scope: "assigned",
          pageSize: 20,
          ...(nextToken ? { nextToken } : {}),
        }),
      [session?.userId],
    );

  return (
    <>
      <PageHeader
        eyebrow="My assigned tasks"
        title="Tasks you have claimed"
        description="Open a task to view pickup and delivery details, and to record each confirmation."
      />

      {loading ? (
        <LoadingState label="Loading your tasks…" />
      ) : error && items.length === 0 ? (
        <ErrorState error={error} onRetry={reload} />
      ) : (
        <Card>
          {error ? (
            <div className="px-5 pt-5 sm:px-6">
              <ErrorState
                error={error}
                title="Could not load more tasks"
                onRetry={loadMore}
              />
            </div>
          ) : null}
          <TaskList
            tasks={items}
            hrefBase="/volunteer/assigned"
            showShelter
            empty={
              <EmptyState
                title="You have not claimed a task yet"
                description="Open tasks are waiting for a volunteer. Claim one and it will appear here."
                actionLabel="Browse open tasks"
                actionHref="/volunteer/tasks"
              />
            }
          />
          {items.length > 0 ? (
            <ListFooter
              count={items.length}
              itemLabel="task"
              hasMore={hasMore}
              loadingMore={loadingMore}
              onLoadMore={loadMore}
            />
          ) : null}
        </Card>
      )}
    </>
  );
}
