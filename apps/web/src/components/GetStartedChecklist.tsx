import { useT } from "../i18n";
import type { SetupStatus } from "../setupStatus";
import { Button, Card } from "./ui";

interface GetStartedChecklistProps {
  setupStatus: SetupStatus;
  plansCount: number;
  overviewViewed: boolean;
  forceShow?: boolean | undefined;
  onStepBasics: () => void;
  onStepPlans: () => void;
  onStepOverview: () => void;
  onDismiss?: (() => void) | undefined;
}

/**
 * Real-state 3-step onboarding checklist shown on Home & Overview.
 * Highlights one primary action at a time and auto-hides once all 3 steps are complete (unless reopened from Settings).
 */
export function GetStartedChecklist({
  setupStatus,
  plansCount,
  overviewViewed,
  forceShow = false,
  onStepBasics,
  onStepPlans,
  onStepOverview,
  onDismiss,
}: GetStartedChecklistProps) {
  const t = useT();
  const step1Done = setupStatus === "complete";
  const step2Done = plansCount >= 1;
  const step3Done = step1Done && step2Done && overviewViewed;
  const allDone = step1Done && step2Done && step3Done;

  if (allDone && !forceShow) {
    return null;
  }

  const doneCount = [step1Done, step2Done, step3Done].filter(Boolean).length;
  const activeIndex = !step1Done ? 0 : !step2Done ? 1 : !step3Done ? 2 : -1;

  const steps = [
    {
      id: "basics",
      done: step1Done,
      title: t("firstRun.stepBasicsLabel"),
      cta: t("firstRun.stepBasicsCta"),
      onClick: onStepBasics,
    },
    {
      id: "plans",
      done: step2Done,
      title: t("firstRun.stepPlansLabel"),
      cta: t("firstRun.stepPlansCta"),
      onClick: onStepPlans,
    },
    {
      id: "overview",
      done: step3Done,
      title: t("firstRun.stepOverviewLabel"),
      cta: t("firstRun.stepOverviewCta"),
      onClick: onStepOverview,
    },
  ] as const;

  return (
    <Card padding="sm" radius="xl" className="space-y-3 border-[var(--sm-accent-border)]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h2 className="text-sm font-extrabold text-[var(--sm-ink)] sm:text-base">
            {t("firstRun.checklistTitle")}
          </h2>
          <span className="sm-num rounded-full border border-[var(--sm-accent-border)] bg-[var(--sm-accent-soft)] px-2 py-0.5 text-[11px] font-bold text-[var(--sm-accent-soft-ink)]">
            {t("firstRun.checklistProgress", [doneCount, 3])}
          </span>
        </div>
        {allDone && onDismiss && (
          <Button type="button" variant="ghost" compact onClick={onDismiss}>
            {t("common.close")}
          </Button>
        )}
      </div>

      <ol className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        {steps.map((step, idx) => {
          const isCurrent = idx === activeIndex;
          return (
            <li
              key={step.id}
              className={`flex flex-col justify-between gap-2 rounded-xl border p-3 text-xs ${
                step.done
                  ? "border-[var(--sm-green-border)] bg-[var(--sm-green-bg)]/45"
                  : isCurrent
                    ? "border-[var(--sm-accent)] bg-[var(--sm-accent-soft)]/50"
                    : "border-[var(--sm-border)] bg-[var(--sm-surface-soft)]"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-[var(--sm-ink)]">
                  {idx + 1}. {step.title}
                </span>
                {step.done && (
                  <span
                    aria-label={t("firstRun.stepDoneBadge")}
                    className="rounded-full bg-[var(--sm-green-bg)] px-2 py-0.5 text-[10px] font-bold text-[var(--sm-green-ink)]"
                  >
                    ✓
                  </span>
                )}
              </div>

              {isCurrent && (
                <Button
                  type="button"
                  variant="primary"
                  compact
                  className="w-full"
                  onClick={step.onClick}
                >
                  {step.cta}
                </Button>
              )}
            </li>
          );
        })}
      </ol>
    </Card>
  );
}
