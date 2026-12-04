import type { Schedule, Setup, YearMonth } from "@safemonth/core";
import type { AppMode } from "../../auth/AuthControls";
import { formatSenToRM } from "../../format";
import { useT } from "../../i18n";
import { ScheduleView } from "../ScheduleView";
import { Button, Card, Mascot, Notice, StatusBadge } from "../ui";

interface DashboardViewProps {
  setup?: Setup | null | undefined;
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
  setup = null,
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
  const t = useT();

  if (!schedule) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Card padding="sm" className="space-y-1">
            <span className="text-xs font-semibold text-[var(--sm-ink-muted)]">
              {t("dashboard.safeMonths")}
            </span>
            <p className="sm-num text-2xl font-extrabold text-[var(--sm-ink)]">
              {t("dashboard.emptyRatio")}
            </p>
            <p className="text-xs text-[var(--sm-ink-subtle)]">
              {t("dashboard.waitingSetup")}
            </p>
          </Card>
          <Card padding="sm" className="space-y-1">
            <span className="text-xs font-semibold text-[var(--sm-ink-muted)]">
              {t("dashboard.totalCommitments")}
            </span>
            <p className="sm-num text-2xl font-extrabold text-[var(--sm-ink)]">
              {formatSenToRM(0)}
            </p>
            <p className="text-xs text-[var(--sm-ink-subtle)]">
              {t("dashboard.noActiveOutlook")}
            </p>
          </Card>
          <Card padding="sm" className="space-y-1">
            <span className="text-xs font-semibold text-[var(--sm-ink-muted)]">
              {t("dashboard.nextShortfall")}
            </span>
            <p className="text-xl font-bold text-[var(--sm-ink)]">
              {t("dashboard.notSetYet")}
            </p>
            <p className="text-xs text-[var(--sm-ink-subtle)]">
              {t("dashboard.configureSetupFirst")}
            </p>
          </Card>
        </div>

        <Card tone="soft" radius="xl" className="border-dashed text-center">
          <div className="mx-auto flex max-w-md flex-col items-center gap-3 py-4">
            <Mascot mood="happy" size={58} />
            <h2 className="text-lg font-bold text-[var(--sm-ink)]">
              {t("dashboard.jomTitle")}
            </h2>
            <p className="text-sm text-[var(--sm-ink-muted)]">
              {t("dashboard.jomSubtitle")}
            </p>
            <div className="flex flex-wrap justify-center gap-2.5 pt-1">
              {mode === "sample" && (
                <Button
                  type="button"
                  variant="primary"
                  onClick={onLoadSampleFixture}
                >
                  {t("settings.loadFixtureF")}
                </Button>
              )}
              <Button
                type="button"
                variant={mode === "sample" ? "secondary" : "primary"}
                onClick={onOpenSettings}
              >
                {t("dashboard.openBudgetSetup")}
              </Button>
              <Button type="button" variant="soft" onClick={onOpenPlans}>
                {t("dashboard.addPlansBtn")}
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
              {t("dashboard.previewBanner")}
            </span>
            <Button
              type="button"
              variant="secondary"
              compact
              onClick={onResetPreview}
            >
              {t("dashboard.backToBaseline")}
            </Button>
          </div>
        </Notice>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card padding="sm" className="flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[var(--sm-ink-muted)]">
              {t("dashboard.statusSafeMonths")}
            </span>
            <StatusBadge status={overallStatus} compact />
          </div>
          <p className="sm-num text-2xl font-extrabold text-[var(--sm-ink)]">
            {greenCount} / {schedule.months.length}
          </p>
          <p className="sm-num text-xs text-[var(--sm-ink-muted)]">
            {t("dashboard.tightShortfallCounts", [
              amberCount,
              redMonths.length,
            ])}
          </p>
        </Card>

        <Card padding="sm" className="flex flex-col justify-between gap-2">
          <span className="text-xs font-semibold text-[var(--sm-ink-muted)]">
            {t("dashboard.simulationConfidence")}
          </span>
          <p className="sm-num text-2xl font-extrabold text-[var(--sm-ink)]">
            {simulating && lowestPGreen === null
              ? t("dashboard.running")
              : lowestPGreen !== null
                ? t("dashboard.lowestPct", [Math.round(lowestPGreen * 100)])
                : t("dashboard.pending")}
          </p>
          <p className="sm-num text-xs text-[var(--sm-ink-muted)]">
            {avgPGreen !== null
              ? t("dashboard.avgPGreenNote", [Math.round(avgPGreen * 100)])
              : t("dashboard.monteCarloNote")}
          </p>
        </Card>

        <Card padding="sm" className="flex flex-col justify-between gap-2">
          <span className="text-xs font-semibold text-[var(--sm-ink-muted)]">
            {t("dashboard.totalCommitments")}
          </span>
          <p className="sm-num text-2xl font-extrabold text-[var(--sm-ink)]">
            {formatSenToRM(schedule.totalCostSen)}
          </p>
          <p className="sm-num text-xs text-[var(--sm-ink-muted)]">
            {t("dashboard.windowOutflow", [
              formatSenToRM(schedule.windowOutflowSen),
            ])}
          </p>
        </Card>

        <Card
          tone={earliestRed ? "danger" : "success"}
          padding="sm"
          className="flex flex-col justify-between gap-2"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[var(--sm-ink-muted)]">
              {t("dashboard.nextShortfall")}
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
                {t("verdict.fixIt")}
              </Button>
            </>
          ) : (
            <>
              <p className="text-xl font-extrabold text-[var(--sm-green-ink)]">
                {t("common.none")}
              </p>
              <p className="text-xs text-[var(--sm-green-ink)]">
                {t("dashboard.allAboveZero")}
              </p>
            </>
          )}
        </Card>
      </div>

      <ScheduleView
        schedule={schedule}
        {...(setup ? { setup, bufferSen: setup.bufferSen } : {})}
        probabilities={probabilities}
        simulating={simulating}
        recoveredMonths={recoveredMonths}
        hideSummaryHeader
      />
    </div>
  );
}
