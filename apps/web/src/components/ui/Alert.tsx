import { AlertTriangle, CheckCircle2, Info, XCircle } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

type AlertTone = "info" | "success" | "warning" | "error";

const STYLES: Record<AlertTone, { box: string; icon: ReactNode }> = {
  info: {
    box: "border-sky-200 bg-sky-50 text-sky-900",
    icon: <Info aria-hidden className="size-4 shrink-0" />,
  },
  success: {
    box: "border-forest-200 bg-forest-50 text-forest-800",
    icon: <CheckCircle2 aria-hidden className="size-4 shrink-0" />,
  },
  warning: {
    box: "border-amber-brand-200 bg-amber-brand-50 text-amber-brand-600",
    icon: <AlertTriangle aria-hidden className="size-4 shrink-0" />,
  },
  error: {
    box: "border-red-200 bg-red-50 text-red-800",
    icon: <XCircle aria-hidden className="size-4 shrink-0" />,
  },
};

export function Alert({
  tone = "info",
  title,
  children,
  className,
}: {
  tone?: AlertTone;
  title?: string;
  children?: ReactNode;
  className?: string;
}) {
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={cn(
        "flex items-start gap-2.5 rounded-xl border px-4 py-3 text-sm",
        STYLES[tone].box,
        className,
      )}
    >
      <span className="mt-0.5">{STYLES[tone].icon}</span>
      <div className="min-w-0">
        {title ? <p className="font-semibold">{title}</p> : null}
        {children ? (
          <div className={title ? "mt-1" : undefined}>{children}</div>
        ) : null}
      </div>
    </div>
  );
}
