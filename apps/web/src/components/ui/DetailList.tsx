import { Loader2 } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/Button";

export interface DetailItem {
  label: string;
  value: ReactNode;
}

export function DetailList({
  items,
  columns = 2,
}: {
  items: DetailItem[];
  columns?: 2 | 3;
}) {
  return (
    <dl
      className={`grid gap-x-6 gap-y-4 ${columns === 3 ? "sm:grid-cols-3" : "sm:grid-cols-2"}`}
    >
      {items.map((item) => (
        <div key={item.label} className="min-w-0">
          <dt className="text-xs font-semibold uppercase tracking-[0.08em] text-ink-500">
            {item.label}
          </dt>
          <dd className="mt-1 break-words text-sm font-medium text-forest-900">
            {item.value}
          </dd>
        </div>
      ))}
    </dl>
  );
}

export function ListFooter({
  count,
  itemLabel,
  hasMore,
  loadingMore,
  onLoadMore,
}: {
  count: number;
  itemLabel: string;
  hasMore: boolean;
  loadingMore: boolean;
  onLoadMore: () => void;
}) {
  return (
    <div className="flex flex-col items-center justify-between gap-3 border-t border-cream-200 px-5 py-4 text-sm text-ink-500 sm:flex-row sm:px-6">
      <p>
        Showing {count} {itemLabel}
        {count === 1 ? "" : "s"}
      </p>
      {hasMore ? (
        <Button
          variant="secondary"
          size="sm"
          onClick={onLoadMore}
          disabled={loadingMore}
        >
          {loadingMore ? (
            <Loader2 aria-hidden className="size-4 animate-spin" />
          ) : null}
          Load more
        </Button>
      ) : null}
    </div>
  );
}
