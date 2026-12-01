import type { ReactNode } from "react";

type NoticeTone = "info" | "privacy" | "success" | "warning" | "error";

interface NoticeProps {
  tone?: NoticeTone;
  title?: string;
  children: ReactNode;
  className?: string;
}

const NOTICE_STYLES: Record<NoticeTone, string> = {
  info: "bg-[var(--sm-surface-soft)] border-[var(--sm-border)] text-[var(--sm-ink-muted)]",
  privacy:
    "bg-[var(--sm-accent-soft)] border-[var(--sm-accent-border)] text-[var(--sm-accent-soft-ink)]",
  success:
    "bg-[var(--sm-green-bg)] border-[var(--sm-green-border)] text-[var(--sm-green-ink)]",
  warning:
    "bg-[var(--sm-amber-bg)] border-[var(--sm-amber-border)] text-[var(--sm-amber-ink)]",
  error:
    "bg-[var(--sm-red-bg)] border-[var(--sm-red-border)] text-[var(--sm-red-ink)]",
};

function NoticeIcon({ tone }: { tone: NoticeTone }) {
  if (tone === "privacy") {
    return (
      <svg
        viewBox="0 0 16 16"
        className="mt-0.5 h-4 w-4 shrink-0"
        fill="none"
        aria-hidden="true"
      >
        <path
          d="M8 1.8 13 3.8v3.9c0 3.2-2.1 5.6-5 6.5-2.9-.9-5-3.3-5-6.5V3.8L8 1.8Z"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
        <path
          d="M6.1 8.1 7.5 9.5 10.2 6.6"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }
  if (tone === "warning" || tone === "error") {
    return (
      <svg
        viewBox="0 0 16 16"
        className="mt-0.5 h-4 w-4 shrink-0"
        fill="none"
        aria-hidden="true"
      >
        <circle cx="8" cy="8" r="6.3" stroke="currentColor" strokeWidth="1.5" />
        <path
          d="M8 4.8v3.6"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
        <circle cx="8" cy="11.1" r="0.85" fill="currentColor" />
      </svg>
    );
  }
  return (
    <svg
      viewBox="0 0 16 16"
      className="mt-0.5 h-4 w-4 shrink-0"
      fill="none"
      aria-hidden="true"
    >
      <circle cx="8" cy="8" r="6.3" stroke="currentColor" strokeWidth="1.5" />
      <path
        d="M8 7.2v3.8"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
      <circle cx="8" cy="4.9" r="0.85" fill="currentColor" />
    </svg>
  );
}

/** Calm alert/callout box for privacy lines, guidance, warnings, and errors. */
export function Notice({
  tone = "info",
  title,
  children,
  className = "",
}: NoticeProps) {
  return (
    <div
      className={`flex items-start gap-2.5 rounded-xl border px-3.5 py-2.5 text-xs leading-relaxed ${NOTICE_STYLES[tone]} ${className}`}
    >
      <NoticeIcon tone={tone} />
      <div className="min-w-0 flex-1">
        {title && <p className="font-semibold">{title}</p>}
        <div>{children}</div>
      </div>
    </div>
  );
}
