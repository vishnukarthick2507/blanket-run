import type { ReactNode } from "react";
import type { Tone } from "@/lib/domain/status";
import { cn } from "@/lib/utils";

const TONES: Record<Tone, string> = {
  neutral: "bg-cream-100 text-ink-700 border-cream-300",
  green: "bg-forest-50 text-forest-700 border-forest-200",
  amber: "bg-amber-brand-50 text-amber-brand-600 border-amber-brand-200",
  red: "bg-red-50 text-red-800 border-red-200",
  blue: "bg-sky-50 text-sky-800 border-sky-200",
};

export function Badge({
  tone = "neutral",
  children,
  className,
}: {
  tone?: Tone;
  children: ReactNode;
  className?: string | undefined;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold whitespace-nowrap",
        TONES[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

export function StatusBadge({
  label,
  tone = "neutral",
  className,
}: {
  label: string;
  tone?: Tone;
  className?: string | undefined;
}) {
  return (
    <Badge tone={tone} className={className}>
      <span
        aria-hidden
        className="inline-block size-1.5 rounded-full bg-current"
      />
      {label}
    </Badge>
  );
}
