import type { Schedule, YearMonth } from "@safemonth/core";
import { formatSenToRM } from "../format";
import { Card, MonthTile, StatusBadge } from "./ui";

interface ScheduleViewProps {
  schedule: Schedule;
  probabilities?: Readonly<Record<YearMonth, number>> | null;
  simulating?: boolean;
  recoveredMonths?: ReadonlySet<YearMonth>;
  hideSummaryHeader?: boolean;
}

function formatProbability(p: number | undefined): string {
  if (p === undefined) return "—";
  return `${Math.round(p * 100)}%`;
}

export function ScheduleView({
  schedule,
  probabilities,
  simulating = false,
  recoveredMonths,
  hideSummaryHeader = false,
}: ScheduleViewProps) {
  const greenCount = schedule.months.filter((m) => m.status === "green").length;
  const amberCount = schedule.months.filter((m) => m.status === "amber").length;
  const redCount = schedule.months.filter((m) => m.status === "red").length;

  return (
    <Card radius="xl" className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-[var(--sm-ink)]">
            3. 12-Month Cash-Flow View
          </h2>
          <p className="mt-1 text-sm text-[var(--sm-ink-muted)]">
            All figures computed deterministically in integer sen.{" "}
            {probabilities !== undefined &&
              "P(green) simulated in a Web Worker (10% expense volatility, N=5,000)."}
          </p>
        </div>

        {!hideSummaryHeader && (
          <div className="flex flex-wrap gap-3 text-sm">
            <div className="rounded-xl border border-[var(--sm-border)] bg-[var(--sm-surface-soft)] px-3.5 py-2">
              <span className="block text-[11px] font-medium text-[var(--sm-ink-muted)]">
                Total Plan Commitments
              </span>
              <span className="sm-num font-bold text-[var(--sm-ink)]">
                {formatSenToRM(schedule.totalCostSen)}
              </span>
            </div>
            <div className="rounded-xl border border-[var(--sm-border)] bg-[var(--sm-surface-soft)] px-3.5 py-2">
              <span className="block text-[11px] font-medium text-[var(--sm-ink-muted)]">
                12-Month Outflow
              </span>
              <span className="sm-num font-bold text-[var(--sm-ink)]">
                {formatSenToRM(schedule.windowOutflowSen)}
              </span>
            </div>
          </div>
        )}
      </div>

      {!hideSummaryHeader && (
        <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--sm-ink-muted)]">
          <StatusBadge status="green" compact />
          <span className="sm-num font-semibold text-[var(--sm-ink)]">
            {greenCount}
          </span>
          <StatusBadge status="amber" compact />
          <span className="sm-num font-semibold text-[var(--sm-ink)]">
            {amberCount}
          </span>
          <StatusBadge status="red" compact />
          <span className="sm-num font-semibold text-[var(--sm-ink)]">
            {redCount}
          </span>
        </div>
      )}

      <div
        className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4"
        aria-label="12-month cash-flow tiles"
      >
        {schedule.months.map((m, idx) => (
          <MonthTile
            key={m.month}
            index={idx}
            month={m.month}
            status={m.status}
            outflowFormatted={formatSenToRM(m.outflowSen)}
            netFormatted={formatSenToRM(m.netSen)}
            celebrate={Boolean(recoveredMonths?.has(m.month))}
            pGreenText={
              simulating && !probabilities
                ? "..."
                : formatProbability(probabilities?.[m.month])
            }
          />
        ))}
      </div>
    </Card>
  );
}
