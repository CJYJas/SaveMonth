import type { HTMLAttributes, ReactNode } from "react";

type CardTone = "default" | "soft" | "accent" | "success" | "warning" | "danger";

interface CardProps extends HTMLAttributes<HTMLElement> {
  children: ReactNode;
  tone?: CardTone;
  radius?: "lg" | "xl";
  padding?: "sm" | "md" | "lg";
}

const TONE_CLASSES: Record<CardTone, string> = {
  default: "bg-[var(--sm-surface)] border-[var(--sm-border)] text-[var(--sm-ink)]",
  soft: "bg-[var(--sm-surface-soft)] border-[var(--sm-border)] text-[var(--sm-ink)]",
  accent:
    "bg-[var(--sm-accent-soft)] border-[var(--sm-accent-border)] text-[var(--sm-ink)]",
  success:
    "bg-[var(--sm-green-bg)] border-[var(--sm-green-border)] text-[var(--sm-ink)]",
  warning:
    "bg-[var(--sm-amber-bg)] border-[var(--sm-amber-border)] text-[var(--sm-ink)]",
  danger:
    "bg-[var(--sm-red-bg)] border-[var(--sm-red-border)] text-[var(--sm-ink)]",
};

const RADIUS_CLASSES = {
  lg: "rounded-2xl",
  xl: "rounded-3xl",
};

const PADDING_CLASSES = {
  sm: "p-4",
  md: "p-5",
  lg: "p-6",
};

/** Rounded warm card container using design-token surfaces and borders. */
export function Card({
  children,
  tone = "default",
  radius = "lg",
  padding = "md",
  className = "",
  ...rest
}: CardProps) {
  return (
    <section
      className={`border shadow-[var(--sm-shadow-card)] ${RADIUS_CLASSES[radius]} ${PADDING_CLASSES[padding]} ${TONE_CLASSES[tone]} ${className}`}
      {...rest}
    >
      {children}
    </section>
  );
}
