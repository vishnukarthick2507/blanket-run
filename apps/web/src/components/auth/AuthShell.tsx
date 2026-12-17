import { CheckCircle2 } from "lucide-react";
import type { ReactNode } from "react";
import { BrandMark } from "@/components/layout/BrandMark";

const POINTS = [
  "Pledge blankets and jackets and follow each one.",
  "Stock becomes available only after receipt and verification.",
  "Shelters confirm receipt before a delivery is complete.",
];

export function AuthShell({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <div className="grid min-h-screen bg-cream-50 lg:grid-cols-[0.95fr_1.05fr]">
      <aside className="relative hidden flex-col justify-between overflow-hidden bg-forest-800 p-10 text-cream-50 lg:flex xl:p-14">
        <div
          aria-hidden
          className="pointer-events-none absolute -bottom-28 -left-20 size-[24rem] rounded-full border border-white/10"
        />
        <div
          aria-hidden
          className="pointer-events-none absolute -bottom-16 -left-8 size-[18rem] rounded-full border border-white/10"
        />
        <BrandMark inverted />
        <div className="relative max-w-md">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-amber-brand-300">
            Community donation coordination
          </p>
          <p className="mt-4 font-display text-3xl font-semibold leading-tight text-cream-50 xl:text-4xl">
            Warmth reaches further when we work together.
          </p>
          <ul className="mt-8 space-y-3.5">
            {POINTS.map((point) => (
              <li
                key={point}
                className="flex gap-3 text-sm leading-6 text-cream-100/85"
              >
                <CheckCircle2
                  aria-hidden
                  className="mt-0.5 size-4.5 shrink-0 text-amber-brand-300"
                />
                {point}
              </li>
            ))}
          </ul>
        </div>
        <p className="relative text-xs text-cream-200/60">
          Development preview. Sample organisations are demo data, not confirmed
          partners.
        </p>
      </aside>

      <main
        id="main"
        className="flex flex-col justify-center px-4 py-10 sm:px-8 lg:px-14"
      >
        <div className="mx-auto w-full max-w-md">
          <div className="lg:hidden">
            <BrandMark />
          </div>
          <div className="mt-8 lg:mt-0">
            <h1 className="font-display text-3xl font-semibold text-forest-900">
              {title}
            </h1>
            <p className="mt-2 text-sm leading-6 text-ink-500">{description}</p>
          </div>
          <div className="mt-8">{children}</div>
        </div>
      </main>
    </div>
  );
}
