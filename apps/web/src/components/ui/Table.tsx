import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export function Table({
  head,
  children,
  caption,
  className,
}: {
  head: ReactNode;
  children: ReactNode;
  caption?: string;
  className?: string;
}) {
  return (
    <div className={cn("overflow-x-auto", className)}>
      <table className="w-full min-w-[640px] border-collapse text-left text-sm">
        {caption ? <caption className="sr-only">{caption}</caption> : null}
        <thead>
          <tr className="border-b border-cream-200 text-xs font-semibold uppercase tracking-[0.08em] text-ink-500">
            {head}
          </tr>
        </thead>
        <tbody className="divide-y divide-cream-100">{children}</tbody>
      </table>
    </div>
  );
}

export function Th({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <th
      className={cn(
        "whitespace-nowrap px-4 py-3 font-semibold first:pl-5 last:pr-5",
        className,
      )}
    >
      {children}
    </th>
  );
}

export function Td({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <td
      className={cn(
        "px-4 py-3.5 align-middle text-ink-700 first:pl-5 last:pr-5",
        className,
      )}
    >
      {children}
    </td>
  );
}
