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

export default function AvailableTasksPage() {
  const { session } = useAuth();
  const { items, error, loading, loadingMore, hasMore, loadMore, reload } =
    usePaginatedResource<DeliveryTask>(
      (nextToken) =>
        getDataProvider().listTasks({
          scope: "open",
          pageSize: 20,
          ...(nextToken ? { nextToken } : {}),
        }),
      [session?.userId],
    );

  return (
    <>
      <PageHeader
        eyebrow="Available delivery tasks"
        title="Open tasks"
        description="Only one volunteer can claim a task. Open tasks show the pickup centre and delivery area, not private shelter details."
      />

      {loading ? (
        <LoadingState label="Loading open tasks…" />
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
            empty={
              <EmptyState
                title="No open tasks right now"
                description="New tasks appear when a collection centre reserves stock for an approved shelter request."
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
