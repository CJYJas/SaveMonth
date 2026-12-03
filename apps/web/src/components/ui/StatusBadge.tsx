import type { MonthStatus } from "@safemonth/core";
import { useT } from "../../i18n";

interface StatusBadgeProps {
  status: MonthStatus;
  compact?: boolean;
}

const STATUS_STYLE: Record<MonthStatus, { key: string; tokenClass: string }> = {
  green: {
    key: "statusBadge.green",
    tokenClass:
      "bg-[var(--sm-green-bg)] text-[var(--sm-green-ink)] border-[var(--sm-green-border)]",
  },
  amber: {
    key: "statusBadge.amber",
    tokenClass:
      "bg-[var(--sm-amber-bg)] text-[var(--sm-amber-ink)] border-[var(--sm-amber-border)]",
  },
  red: {
    key: "statusBadge.red",
    tokenClass:
      "bg-[var(--sm-red-bg)] text-[var(--sm-red-ink)] border-[var(--sm-red-border)]",
  },
};

function StatusIcon({ status }: { status: MonthStatus }) {
  if (status === "green") {
    return (
      <svg
        viewBox="0 0 16 16"
        className="h-3.5 w-3.5 shrink-0"
        fill="none"
        aria-hidden="true"
      >
        <circle cx="8" cy="8" r="6.5" stroke="currentColor" strokeWidth="1.6" />
        <path
          d="M5.2 8.2 7.1 10.1 10.8 6.1"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }

  if (status === "amber") {
    return (
      <svg
        viewBox="0 0 16 16"
        className="h-3.5 w-3.5 shrink-0"
        fill="none"
        aria-hidden="true"
      >
        <path
          d="M8 2.2 14 13H2L8 2.2Z"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
        <path
          d="M8 6.2v3.2"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
        <circle cx="8" cy="11.2" r="0.85" fill="currentColor" />
      </svg>
    );
  }

  return (
    <svg
      viewBox="0 0 16 16"
      className="h-3.5 w-3.5 shrink-0"
      fill="none"
      aria-hidden="true"
    >
      <circle cx="8" cy="8" r="6.5" stroke="currentColor" strokeWidth="1.6" />
      <path
        d="M5.5 8h5"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  );
}

/** Accessible status pill combining color, icon, and text label. */
export function StatusBadge({ status, compact = false }: StatusBadgeProps) {
  const t = useT();
  const meta = STATUS_STYLE[status];
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border font-semibold ${
        compact ? "px-2 py-0.5 text-[11px]" : "px-2.5 py-1 text-xs"
      } ${meta.tokenClass}`}
    >
      <StatusIcon status={status} />
      <span>{t(meta.key)}</span>
    </span>
  );
}
