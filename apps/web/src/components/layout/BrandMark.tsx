import Link from "next/link";
import { cn } from "@/lib/utils";

export function BrandMark({
  href = "/",
  inverted = false,
  className,
}: {
  href?: string;
  inverted?: boolean;
  className?: string;
}) {
  return (
    <Link
      href={href}
      className={cn("inline-flex items-center gap-2.5 rounded-lg", className)}
      aria-label="Blanket Run home"
    >
      <span
        aria-hidden
        className={cn(
          "flex size-9 items-center justify-center rounded-xl shadow-sm",
          inverted
            ? "bg-cream-100 text-forest-800"
            : "bg-forest-700 text-cream-50",
        )}
      >
        <svg
          viewBox="0 0 24 24"
          className="size-5"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M4 7.5c2.4 0 2.4 2 4.8 2s2.4-2 4.8-2 2.4 2 4.8 2c.6 0 1.1-.1 1.6-.4" />
          <path d="M4 12.5c2.4 0 2.4 2 4.8 2s2.4-2 4.8-2 2.4 2 4.8 2c.6 0 1.1-.1 1.6-.4" />
          <path d="M5 18h14" />
        </svg>
      </span>
      <span className="flex flex-col leading-none">
        <span
          className={cn(
            "font-display text-lg font-semibold tracking-tight",
            inverted ? "text-cream-50" : "text-forest-900",
          )}
        >
          Blanket Run
        </span>
        <span
          className={cn(
            "mt-0.5 text-[10px] font-semibold uppercase tracking-[0.18em]",
            inverted ? "text-cream-200/80" : "text-ink-500",
          )}
        >
          Donation network
        </span>
      </span>
    </Link>
  );
}
