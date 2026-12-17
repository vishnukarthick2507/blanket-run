import Link from "next/link";
import type { ButtonHTMLAttributes, MouseEventHandler, ReactNode } from "react";
import { cn } from "@/lib/utils";

type Variant = "primary" | "secondary" | "ghost" | "amber" | "danger";
type Size = "sm" | "md" | "lg";

const VARIANTS: Record<Variant, string> = {
  primary:
    "bg-forest-700 text-cream-50 hover:bg-forest-800 active:bg-forest-900 shadow-sm border border-forest-700",
  secondary:
    "bg-white text-forest-800 border border-cream-300 hover:border-forest-300 hover:bg-cream-50",
  ghost:
    "bg-transparent text-forest-700 hover:bg-forest-50 border border-transparent",
  amber:
    "bg-amber-brand-500 text-white hover:bg-amber-brand-600 shadow-sm border border-amber-brand-500",
  danger: "bg-red-700 text-white hover:bg-red-800 border border-red-700",
};

const SIZES: Record<Size, string> = {
  sm: "h-9 px-3.5 text-sm",
  md: "h-11 px-5 text-sm",
  lg: "h-12 px-6 text-base",
};

export function buttonClasses(
  variant: Variant = "primary",
  size: Size = "md",
  extra?: string,
): string {
  return cn(
    "inline-flex items-center justify-center gap-2 rounded-full font-semibold tracking-tight transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-55 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-brand-500",
    VARIANTS[variant],
    SIZES[size],
    extra,
  );
}

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  children: ReactNode;
}

export function Button({
  variant = "primary",
  size = "md",
  className,
  type = "button",
  children,
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      className={buttonClasses(variant, size, className)}
      {...rest}
    >
      {children}
    </button>
  );
}

interface ButtonLinkProps {
  href: string;
  variant?: Variant;
  size?: Size;
  className?: string;
  children: ReactNode;
  onClick?: MouseEventHandler<HTMLAnchorElement>;
  target?: "_blank" | "_self";
  rel?: string;
  title?: string;
  "aria-label"?: string;
  prefetch?: boolean | null;
}

export function ButtonLink({
  href,
  variant = "primary",
  size = "md",
  className,
  children,
  onClick,
  target,
  rel,
  title,
  prefetch,
  "aria-label": ariaLabel,
}: ButtonLinkProps) {
  return (
    <Link
      href={href}
      className={buttonClasses(variant, size, className)}
      {...(onClick ? { onClick } : {})}
      {...(target ? { target } : {})}
      {...(rel ? { rel } : {})}
      {...(title ? { title } : {})}
      {...(ariaLabel ? { "aria-label": ariaLabel } : {})}
      {...(prefetch !== undefined ? { prefetch } : {})}
    >
      {children}
    </Link>
  );
}
