import type { Tone } from "@/lib/domain/status";
import { cn, formatDateTime } from "@/lib/utils";

export interface TimelineItem {
  id: string;
  title: string;
  description?: string | undefined;
  time?: string | undefined;
  tone?: Tone | undefined;
}

const DOT: Record<Tone, string> = {
  neutral: "bg-ink-400",
  green: "bg-forest-500",
  amber: "bg-amber-brand-500",
  red: "bg-red-600",
  blue: "bg-sky-600",
};

export function Timeline({ items }: { items: TimelineItem[] }) {
  return (
    <ol className="relative space-y-5">
      {items.map((item, index) => (
        <li key={item.id} className="relative flex gap-4">
          <div className="flex flex-col items-center">
            <span
              className={cn(
                "mt-1.5 size-2.5 shrink-0 rounded-full ring-4 ring-cream-50",
                DOT[item.tone ?? "green"],
              )}
            />
            {index < items.length - 1 ? (
              <span className="mt-1 w-px flex-1 bg-cream-300" />
            ) : null}
          </div>
          <div className="min-w-0 pb-1">
            <div className="flex flex-col gap-0.5 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4">
              <p className="text-sm font-semibold text-forest-900">
                {item.title}
              </p>
              {item.time ? (
                <time
                  dateTime={item.time}
                  className="shrink-0 text-xs text-ink-500"
                >
                  {formatDateTime(item.time)}
                </time>
              ) : null}
            </div>
            {item.description ? (
              <p className="mt-1 text-sm leading-6 text-ink-500">
                {item.description}
              </p>
            ) : null}
          </div>
        </li>
      ))}
    </ol>
  );
}
