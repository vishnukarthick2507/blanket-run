import { Timeline, type TimelineItem } from "@/components/ui/Timeline";
import type { DonationEvent, DonationStatus } from "@/lib/types";
import { DONATION_STAGES, donationStageIndex } from "@/lib/domain/workflow";
import { cn } from "@/lib/utils";

const EVENT_TONES: Record<DonationEvent["type"], TimelineItem["tone"]> = {
  SUBMITTED: "neutral",
  RECEIVED: "blue",
  VERIFIED: "green",
  AVAILABLE: "green",
  REJECTED: "red",
  ALLOCATED: "amber",
  DELIVERED: "green",
  CANCELLED: "neutral",
};

export function DonationEventsTimeline({
  events,
}: {
  events: DonationEvent[];
}) {
  if (events.length === 0) {
    return (
      <p className="text-sm text-ink-500">
        No history events have been recorded yet.
      </p>
    );
  }
  return (
    <Timeline
      items={events.map((event) => ({
        id: event.eventId,
        title: event.type
          .replaceAll("_", " ")
          .toLowerCase()
          .replace(/^./, (char) => char.toUpperCase()),
        description: event.description,
        time: event.createdAt,
        tone: EVENT_TONES[event.type],
      }))}
    />
  );
}

export function DonationProgress({
  status,
  cancelledOrRejected,
}: {
  status: DonationStatus;
  cancelledOrRejected?: string | undefined;
}) {
  const completed = donationStageIndex(status);
  const stopped = status === "REJECTED" || status === "CANCELLED";

  return (
    <div>
      {stopped && cancelledOrRejected ? (
        <div className="mb-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {cancelledOrRejected}
        </div>
      ) : null}
      <ol className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {DONATION_STAGES.map((stage, index) => {
          const isDone = !stopped && index < completed;
          const isCurrent =
            !stopped &&
            index === completed - 1 &&
            completed < DONATION_STAGES.length;
          return (
            <li
              key={stage}
              className={cn(
                "rounded-xl border px-4 py-3",
                isDone
                  ? "border-forest-200 bg-forest-50"
                  : "border-cream-200 bg-white",
              )}
            >
              <div className="flex items-center gap-2.5">
                <span
                  className={cn(
                    "flex size-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold",
                    isDone
                      ? "bg-forest-600 text-cream-50"
                      : "bg-cream-100 text-ink-500",
                  )}
                >
                  {isDone ? "✓" : index + 1}
                </span>
                <p
                  className={cn(
                    "text-sm font-semibold",
                    isDone ? "text-forest-900" : "text-ink-500",
                  )}
                >
                  {stage}
                </p>
              </div>
              {isCurrent ? (
                <p className="mt-1.5 pl-8.5 text-xs text-forest-700">
                  Current stage
                </p>
              ) : null}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
