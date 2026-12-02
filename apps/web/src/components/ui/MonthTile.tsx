import type { MonthStatus, YearMonth } from "@safemonth/core";
import { Button } from "./Button";
import { StatusBadge } from "./StatusBadge";

interface MonthTileProps {
  month: YearMonth;
  status: MonthStatus;
  outflowFormatted: string;
  netFormatted: string;
  pGreenText?: string;
  celebrate?: boolean;
  index?: number;
  onFixIt?: () => void;
}

const TILE_ACCENT: Record<MonthStatus, string> = {
  green: "border-[var(--sm-border)] bg-[var(--sm-surface)]",
  amber: "border-[var(--sm-amber-border)] bg-[var(--sm-amber-bg)]/45",
  red: "border-[var(--sm-red-border)] bg-[var(--sm-red-bg)]/65 ring-1 ring-[var(--sm-red-border)]",
};

/** Single-month tile for the 12-month SafeMonth ribbon/grid. */
export function MonthTile({
  month,
  status,
  outflowFormatted,
  netFormatted,
  pGreenText,
  celebrate = false,
  index = 0,
  onFixIt,
}: MonthTileProps) {
  return (
    <article
      style={{ animationDelay: `${Math.min(index * 20, 180)}ms` }}
      className={`sm-fade-up flex flex-col justify-between gap-2.5 rounded-2xl border p-4 shadow-xs ${
        TILE_ACCENT[status]
      } ${celebrate ? "sm-celebrate" : ""}`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="sm-num text-sm font-bold tracking-tight text-[var(--sm-ink)]">
          {month}
        </span>
        <StatusBadge status={status} compact />
      </div>

      <dl className="space-y-1 text-xs">
        <div className="flex items-baseline justify-between gap-2">
          <dt className="text-[var(--sm-ink-muted)]">Net</dt>
          <dd className="sm-num font-bold text-[var(--sm-ink)]">
            {netFormatted}
          </dd>
        </div>
        <div className="flex items-baseline justify-between gap-2">
          <dt className="text-[var(--sm-ink-muted)]">Outflow</dt>
          <dd className="sm-num font-medium text-[var(--sm-ink-muted)]">
            {outflowFormatted}
          </dd>
        </div>
        {pGreenText !== undefined && (
          <div className="flex items-baseline justify-between gap-2 pt-0.5">
            <dt className="text-[var(--sm-ink-subtle)]">P(green)</dt>
            <dd className="sm-num font-semibold text-[var(--sm-ink)]">
              {pGreenText}
            </dd>
          </div>
        )}
      </dl>

      {status === "red" && (
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <p className="rounded-lg bg-[var(--sm-surface)]/80 px-2 py-1 text-[11px] font-medium text-[var(--sm-red-ink)]">
            Shortfall month
          </p>
          {onFixIt && (
            <Button type="button" variant="primary" compact onClick={onFixIt}>
              Fix it
            </Button>
          )}
        </div>
      )}
    </article>
  );
}
