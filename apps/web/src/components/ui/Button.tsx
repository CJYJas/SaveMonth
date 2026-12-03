import type { ButtonHTMLAttributes, ReactNode } from "react";

type ButtonVariant = "primary" | "secondary" | "soft" | "ghost" | "danger";

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  children: ReactNode;
  variant?: ButtonVariant;
  compact?: boolean;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    "bg-[var(--sm-accent)] text-[var(--sm-accent-ink)] border border-transparent hover:bg-[var(--sm-accent-hover)] shadow-xs",
  secondary:
    "bg-[var(--sm-surface)] text-[var(--sm-ink)] border border-[var(--sm-border-strong)] hover:bg-[var(--sm-surface-soft)]",
  soft:
    "bg-[var(--sm-accent-soft)] text-[var(--sm-accent-soft-ink)] border border-[var(--sm-accent-border)] hover:brightness-95",
  ghost:
    "bg-transparent text-[var(--sm-ink-muted)] border border-transparent hover:bg-[var(--sm-surface-soft)] hover:text-[var(--sm-ink)]",
  danger:
    "bg-[var(--sm-red-bg)] text-[var(--sm-red-ink)] border border-[var(--sm-red-border)] hover:brightness-95",
};

/** Accessible button with >=44px touch target and subtle press motion. */
export function Button({
  children,
  variant = "secondary",
  compact = false,
  className = "",
  type = "button",
  ...rest
}: ButtonProps) {
  const sizeClass = compact
    ? "min-h-[44px] px-3 py-2 text-xs"
    : "min-h-[44px] px-4 py-2.5 text-sm";

  return (
    <button
      type={type}
      className={`sm-press inline-flex max-w-full items-center justify-center gap-1.5 whitespace-normal text-center leading-tight rounded-xl font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sm-accent)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--sm-bg)] disabled:cursor-not-allowed disabled:opacity-50 ${sizeClass} ${VARIANT_CLASSES[variant]} ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}
