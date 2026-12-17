import type { LucideIcon } from "lucide-react";

export function StatCard({
  label,
  value,
  hint,
  icon: Icon,
  tone = "green",
}: {
  label: string;
  value: string | number;
  hint?: string;
  icon: LucideIcon;
  tone?: "green" | "amber" | "neutral";
}) {
  const toneClass =
    tone === "amber"
      ? "bg-amber-brand-50 text-amber-brand-600"
      : tone === "neutral"
        ? "bg-cream-100 text-ink-700"
        : "bg-forest-50 text-forest-700";

  return (
    <div className="rounded-2xl border border-cream-200 bg-white p-5 shadow-[var(--shadow-card)]">
      <div className="flex items-start justify-between gap-3">
        <p className="text-sm font-medium text-ink-500">{label}</p>
        <span
          className={`flex size-9 items-center justify-center rounded-xl ${toneClass}`}
        >
          <Icon aria-hidden className="size-4.5" />
        </span>
      </div>
      <p className="mt-2 font-display text-3xl font-semibold text-forest-900">
        {value}
      </p>
      {hint ? <p className="mt-1 text-xs text-ink-500">{hint}</p> : null}
    </div>
  );
}
