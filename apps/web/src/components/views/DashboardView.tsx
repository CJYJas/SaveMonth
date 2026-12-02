import type { Schedule, YearMonth } from "@safemonth/core";
import type { AppMode } from "../../auth/AuthControls";
import { formatSenToRM } from "../../format";
import { ScheduleView } from "../ScheduleView";
import { Button, Card, Mascot, Notice, StatusBadge } from "../ui";

interface DashboardViewProps {
  schedule: Schedule | null;
  probabilities: Readonly<Record<YearMonth, number>> | null;
  simulating: boolean;
  recoveredMonths: ReadonlySet<YearMonth>;
  hasPreviewActive: boolean;
  mode: AppMode;
  onResetPreview: () => void;
  onFixItMonth: (month: YearMonth) => void;
  onOpenSettings: () => void;
  onOpenPlans: () => void;
  onLoadSampleFixture: () => void;
}

/** Overview tab: top KPI summary row + 12-month responsive cash-flow grid. */
export function DashboardView({
  schedule,
  probabilities,
  simulating,
  recoveredMonths,
  hasPreviewActive,
  mode,
  onResetPreview,
  onFixItMonth,
  onOpenSettings,
  onOpenPlans,
  onLoadSampleFixture,
}: DashboardViewProps) {
  if (!schedule) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Card padding="sm" className="space-y-1">
            <span className="text-xs font-semibold text-[var(--sm-ink-muted)]">
              Safe Months
            </span>
            <p className="sm-num text-2xl font-extrabold text-[var(--sm-ink)]">
              — / 12
            </p>
            <p className="text-xs text-[var(--sm-ink-subtle)]">
              Waiting for monthly setup
            </p>
          </Card>
          <Card padding="sm" className="space-y-1">
            <span className="text-xs font-semibold text-[var(--sm-ink-muted)]">
              Total Commitments
            </span>
            <p className="sm-num text-2xl font-extrabold text-[var(--sm-ink)]">
              RM 0.00
            </p>
            <p className="text-xs text-[var(--sm-ink-subtle)]">
              No active outlook calculated
            </p>
          </Card>
          <Card padding="sm" className="space-y-1">
            <span className="text-xs font-semibold text-[var(--sm-ink-muted)]">
              Next Shortfall
            </span>
            <p className="text-xl font-bold text-[var(--sm-ink)]">Not set yet</p>
            <p className="text-xs text-[var(--sm-ink-subtle)]">
              Configure your monthly setup first
            </p>
          </Card>
        </div>

        <Card tone="soft" radius="xl" className="border-dashed text-center">
          <div className="mx-auto flex max-w-md flex-col items-center gap-3 py-4">
            <Mascot mood="happy" size={58} />
            <h2 className="text-lg font-bold text-[var(--sm-ink)]">
              Jom check your 12-month cash flow
            </h2>
            <p className="text-sm text-[var(--sm-ink-muted)]">
              Apply your monthly income and fixed costs in Settings — or load
              Sample Fixture F to explore right away offline.
            </p>
            <div className="flex flex-wrap justify-center gap-2.5 pt-1">
              {mode === "sample" && (
                <Button
                  type="button"
                  variant="primary"
                  onClick={onLoadSampleFixture}
                >
                  Load Full Fixture F
                </Button>
              )}
              <Button
                type="button"
                variant={mode === "sample" ? "secondary" : "primary"}
                onClick={onOpenSettings}
              >
                Open Budget Setup
              </Button>
              <Button type="button" variant="soft" onClick={onOpenPlans}>
                Add Plans
              </Button>
            </div>
          </div>
        </Card>
      </div>
    );
  }

  const greenCount = schedule.months.filter((m) => m.status === "green").length;
  const amberCount = schedule.months.filter((m) => m.status === "amber").length;
  const redMonths = schedule.months.filter((m) => m.status === "red");
  const earliestRed = redMonths[0];
  const overallStatus = earliestRed ? "red" : amberCount > 0 ? "amber" : "green";

  const probValues = probabilities
    ? schedule.months
        .map((m) => probabilities[m.month])
        .filter((v): v is number => v !== undefined)
    : [];
  const lowestPGreen =
    probValues.length > 0 ? Math.min(...probValues) : null;
  const avgPGreen =
    probValues.length > 0
      ? probValues.reduce((acc, v) => acc + v, 0) / probValues.length
      : null;

  return (
    <div className="space-y-6">
      {hasPreviewActive && (
        <Notice tone="privacy">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold">
              Previewing simulated what-if / fix schedule over your baseline.
            </span>
            <Button
              type="button"
              variant="secondary"
              compact
              onClick={onResetPreview}
            >
              Back to Baseline
            </Button>
          </div>
        </Notice>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card padding="sm" className="flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[var(--sm-ink-muted)]">
              Status · Safe Months
            </span>
            <StatusBadge status={overallStatus} compact />
          </div>
          <p className="sm-num text-2xl font-extrabold text-[var(--sm-ink)]">
            {greenCount} / {schedule.months.length}
          </p>
          <p className="sm-num text-xs text-[var(--sm-ink-muted)]">
            {amberCount} tight · {redMonths.length} shortfall
          </p>
        </Card>

        <Card padding="sm" className="flex flex-col justify-between gap-2">
          <span className="text-xs font-semibold text-[var(--sm-ink-muted)]">
            Simulation Confidence
          </span>
          <p className="sm-num text-2xl font-extrabold text-[var(--sm-ink)]">
            {simulating && lowestPGreen === null
              ? "Running..."
              : lowestPGreen !== null
                ? `${Math.round(lowestPGreen * 100)}% lowest`
                : "Pending"}
          </p>
          <p className="sm-num text-xs text-[var(--sm-ink-muted)]">
            {avgPGreen !== null
              ? `${Math.round(avgPGreen * 100)}% avg P(green) under 10% expense volatility`
              : "Monte Carlo probability (N=5,000)"}
          </p>
        </Card>

        <Card padding="sm" className="flex flex-col justify-between gap-2">
          <span className="text-xs font-semibold text-[var(--sm-ink-muted)]">
            Total Commitments
          </span>
          <p className="sm-num text-2xl font-extrabold text-[var(--sm-ink)]">
            {formatSenToRM(schedule.totalCostSen)}
          </p>
          <p className="sm-num text-xs text-[var(--sm-ink-muted)]">
            12-month outflow: {formatSenToRM(schedule.windowOutflowSen)}
          </p>
        </Card>

        <Card
          tone={earliestRed ? "danger" : "success"}
          padding="sm"
          className="flex flex-col justify-between gap-2"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[var(--sm-ink-muted)]">
              Next Shortfall
            </span>
            <StatusBadge
              status={earliestRed ? "red" : "green"}
              compact
            />
          </div>
          {earliestRed ? (
            <>
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="sm-num text-xl font-extrabold text-[var(--sm-red-ink)]">
                  {earliestRed.month}
                </p>
                <span className="sm-num text-sm font-bold text-[var(--sm-red-ink)]">
                  {formatSenToRM(earliestRed.netSen)}
                </span>
              </div>
              <Button
                type="button"
                variant="primary"
                compact
                className="w-full sm:w-auto"
                onClick={() => onFixItMonth(earliestRed.month)}
              >
                Fix it
              </Button>
            </>
          ) : (
            <>
              <p className="text-xl font-extrabold text-[var(--sm-green-ink)]">
                None
              </p>
              <p className="text-xs text-[var(--sm-green-ink)]">
                All 12 months stay above zero
              </p>
            </>
          )}
        </Card>
      </div>

      <ScheduleView
        schedule={schedule}
        probabilities={probabilities}
        simulating={simulating}
        recoveredMonths={recoveredMonths}
        hideSummaryHeader
      />
    </div>
  );
}
