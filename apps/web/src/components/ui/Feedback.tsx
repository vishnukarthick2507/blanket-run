import { AlertCircle, Inbox, Loader2, RefreshCw } from "lucide-react";
import type { ReactNode } from "react";
import { getErrorMessage } from "@/lib/api/client";
import { Button, ButtonLink } from "@/components/ui/Button";

export function LoadingState({ label = "Loading…" }: { label?: string }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-cream-300 bg-white/60 px-6 py-14 text-center"
    >
      <Loader2 aria-hidden className="size-6 animate-spin text-forest-500" />
      <p className="text-sm text-ink-500">{label}</p>
    </div>
  );
}

export function ErrorState({
  error,
  title = "We could not load this information",
  onRetry,
}: {
  error: unknown;
  title?: string;
  onRetry?: () => void;
}) {
  return (
    <div
      role="alert"
      className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-red-200 bg-red-50/60 px-6 py-12 text-center"
    >
      <span className="flex size-11 items-center justify-center rounded-full bg-red-100 text-red-700">
        <AlertCircle aria-hidden className="size-5" />
      </span>
      <div>
        <p className="font-semibold text-forest-900">{title}</p>
        <p className="mx-auto mt-1 max-w-xl text-sm text-ink-700">
          {getErrorMessage(error)}
        </p>
      </div>
      {onRetry ? (
        <Button variant="secondary" size="sm" onClick={onRetry}>
          <RefreshCw aria-hidden className="size-4" />
          Try again
        </Button>
      ) : null}
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  actionLabel,
  actionHref,
  children,
}: {
  icon?: ReactNode;
  title: string;
  description?: string;
  actionLabel?: string;
  actionHref?: string;
  children?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-cream-300 bg-cream-50 px-6 py-12 text-center">
      <span className="flex size-11 items-center justify-center rounded-full bg-white text-forest-500 shadow-sm">
        {icon ?? <Inbox aria-hidden className="size-5" />}
      </span>
      <div>
        <p className="font-semibold text-forest-900">{title}</p>
        {description ? (
          <p className="mx-auto mt-1 max-w-md text-sm text-ink-500">
            {description}
          </p>
        ) : null}
      </div>
      {actionLabel && actionHref ? (
        <ButtonLink href={actionHref} size="sm" variant="secondary">
          {actionLabel}
        </ButtonLink>
      ) : null}
      {children}
    </div>
  );
}
