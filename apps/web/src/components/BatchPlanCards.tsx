import {
  buildSchedule,
  buildWindowMonths,
  type Plan,
  type Setup,
} from "@safemonth/core";
import {
  canConfirmAllBatchPlans,
  plansToPreviewPlans,
  type ParsedIntent,
} from "@safemonth/ai";
import type { AppMode } from "../auth/AuthControls";
import { formatSenToRM } from "../format";
import { UI_STRINGS } from "../strings";
import { Button, Card } from "./ui";

export interface BatchPlanCardsProps {
  setup: Setup | null;
  existingPlans: readonly Plan[];
  batchPlans: readonly ParsedIntent[];
  truncatedCount?: number | undefined;
  mode: AppMode;
  onConfirmBatchStartMonth: (startMonth: string) => void;
  onUpdateCardStartMonth?: ((index: number, startMonth: string) => void) | undefined;
  onConfirmOne: (index: number, plan: Plan) => void;
  onConfirmAll: (plans: Plan[]) => void;
  onRemoveCard: (index: number) => void;
  onDismissBatch?: (() => void) | undefined;
}

const DEFAULT_PREVIEW_SETUP: Setup = {
  startMonth: "2026-12",
  incomeSen: 400000,
  fixedCostsSen: 250000,
  bufferSen: 50000,
};

function makeUniquePlanIds(
  existingPlans: readonly Plan[],
  count: number,
): string[] {
  const used = new Set(existingPlans.map((p) => p.id));
  const ids: string[] = [];
  let cursor = existingPlans.length + 1;
  while (ids.length < count) {
    const candidate = `plan-${cursor}`;
    if (!used.has(candidate)) {
      used.add(candidate);
      ids.push(candidate);
    }
    cursor += 1;
  }
  return ids;
}

function toSaveablePlan(
  intent: ParsedIntent,
  fallbackIndex: number,
  id: string,
): Plan | null {
  const f = intent.fields;
  if (
    f.monthlyAmountSen.value === null ||
    f.monthlyAmountSen.value <= 0 ||
    f.remainingInstalments.value === null ||
    f.remainingInstalments.value < 1 ||
    !f.firstDueMonth.value
  ) {
    return null;
  }
  return {
    id,
    name: f.name.value?.trim() || `Plan ${fallbackIndex + 1}`,
    monthlyAmountSen: f.monthlyAmountSen.value,
    remainingInstalments: f.remainingInstalments.value,
    firstDueMonth: f.firstDueMonth.value,
  };
}

const STATUS_LABEL_SHORT: Record<"green" | "amber" | "red", string> = {
  green: "Safe",
  amber: "Tight",
  red: "Shortfall",
};

const STATUS_CELL_CLASS: Record<"green" | "amber" | "red", string> = {
  green:
    "border-[var(--sm-green-border)] bg-[var(--sm-green-bg)] text-[var(--sm-green-ink)]",
  amber:
    "border-[var(--sm-amber-border)] bg-[var(--sm-amber-bg)] text-[var(--sm-amber-ink)]",
  red:
    "border-[var(--sm-red-border)] bg-[var(--sm-red-bg)] text-[var(--sm-red-ink)]",
};

/**
 * Multi-card draft panel for Stage 2 batch voice intake.
 * Keeps unconfirmed plans out of saved state until user explicitly confirms,
 * gates "Confirm all" until all flagged fields are resolved, and renders a core-backed combined preview.
 */
export function BatchPlanCards({
  setup,
  existingPlans,
  batchPlans,
  truncatedCount = 0,
  mode,
  onConfirmBatchStartMonth,
  onUpdateCardStartMonth,
  onConfirmOne,
  onConfirmAll,
  onRemoveCard,
  onDismissBatch,
}: BatchPlanCardsProps) {
  if (batchPlans.length === 0) return null;

  const activeSetup = setup ?? DEFAULT_PREVIEW_SETUP;
  const windowMonths = buildWindowMonths(activeSetup.startMonth);
  const nextMonthOption = windowMonths[1] ?? activeSetup.startMonth;
  const hasFlaggedStartMonth = batchPlans.some(
    (p) => p.fields.firstDueMonth.flagged === true,
  );
  const allReady = canConfirmAllBatchPlans(batchPlans);

  const previewPlans = plansToPreviewPlans(batchPlans, "batch-preview");
  const combinedSchedule = buildSchedule(activeSetup, [
    ...existingPlans,
    ...previewPlans,
  ]);
  const saveableIds = makeUniquePlanIds(existingPlans, batchPlans.length);

  function handleConfirmAllClick() {
    if (!allReady) return;
    const confirmed: Plan[] = [];
    batchPlans.forEach((intent, idx) => {
      const plan = toSaveablePlan(intent, idx, saveableIds[idx]!);
      if (plan) confirmed.push(plan);
    });
    if (confirmed.length === batchPlans.length && confirmed.length > 0) {
      onConfirmAll(confirmed);
    }
  }

  return (
    <Card
      padding="md"
      className="space-y-3 border-[var(--accent-primary)]/40 bg-[var(--sm-surface-soft)]/50"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 space-y-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-bold text-[var(--sm-ink)]">
              {UI_STRINGS.batch.sectionTitle} ({batchPlans.length})
            </h3>
            <span className="rounded-full border border-[var(--sm-amber-border)] bg-[var(--sm-amber-bg)] px-2 py-0.5 text-[11px] font-semibold text-[var(--sm-amber-ink)]">
              {UI_STRINGS.batch.previewBadge}
            </span>
            {mode === "sample" && (
              <span className="rounded-full border border-[var(--sm-border)] bg-[var(--sm-surface)] px-2 py-0.5 text-[11px] font-medium text-[var(--sm-ink-muted)]">
                Sample mode
              </span>
            )}
          </div>
          <p className="text-xs text-[var(--sm-ink-muted)]">
            {UI_STRINGS.batch.sectionSubtitle}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="primary"
            compact
            disabled={!allReady}
            title={!allReady ? UI_STRINGS.batch.flaggedHint : undefined}
            onClick={handleConfirmAllClick}
          >
            {UI_STRINGS.batch.confirmAll}
          </Button>
          {onDismissBatch && (
            <Button
              type="button"
              variant="ghost"
              compact
              onClick={onDismissBatch}
            >
              Clear
            </Button>
          )}
        </div>
      </div>

      {truncatedCount > 0 && (
        <p
          role="status"
          className="rounded-xl border border-[var(--sm-amber-border)] bg-[var(--sm-amber-bg)] px-3 py-2 text-xs font-medium text-[var(--sm-amber-ink)]"
        >
          {UI_STRINGS.batch.truncatedNotice(truncatedCount)}
        </p>
      )}

      {hasFlaggedStartMonth && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--sm-amber-border)] bg-[var(--sm-amber-bg)]/80 px-3 py-2">
          <span className="text-xs font-semibold text-[var(--sm-amber-ink)]">
            {UI_STRINGS.batch.batchStartPrompt}
          </span>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => onConfirmBatchStartMonth(activeSetup.startMonth)}
              className="min-h-[36px] rounded-lg border border-[var(--accent-primary)] bg-[var(--sm-surface)] px-2.5 py-1 text-xs font-semibold text-[var(--accent-primary)] hover:bg-[var(--sm-accent-soft)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]"
            >
              {UI_STRINGS.batch.confirmStartYesPrefix}
              {activeSetup.startMonth}
            </button>
            <button
              type="button"
              onClick={() => onConfirmBatchStartMonth(nextMonthOption)}
              className="min-h-[36px] rounded-lg border border-[var(--sm-border-strong)] bg-[var(--sm-surface)] px-2.5 py-1 text-xs font-medium text-[var(--sm-ink)] hover:bg-[var(--sm-surface-soft)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]"
            >
              Next month ({nextMonthOption})
            </button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
        {batchPlans.map((intent, idx) => {
          const f = intent.fields;
          const anyFlagged = Object.values(f).some((fld) => fld.flagged === true);
          const saveable = toSaveablePlan(intent, idx, saveableIds[idx]!);
          const canConfirmCard = Boolean(saveable && f.name.value);
          const isCardFlaggedOrIncomplete = anyFlagged || !canConfirmCard;

          return (
            <div
              key={`${f.name.value ?? "plan"}-${idx}`}
              className={`flex flex-col justify-between gap-2.5 rounded-xl border p-3 ${
                isCardFlaggedOrIncomplete
                  ? "border-[var(--sm-amber-border)] bg-[var(--sm-surface)]"
                  : "border-[var(--sm-green-border)] bg-[var(--sm-surface)]"
              }`}
            >
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <span className="min-w-0 truncate text-sm font-bold text-[var(--sm-ink)]">
                    {f.name.value ?? UI_STRINGS.batch.missingBadge}
                  </span>
                  <span
                    className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                      isCardFlaggedOrIncomplete
                        ? "border-[var(--sm-amber-border)] bg-[var(--sm-amber-bg)] text-[var(--sm-amber-ink)]"
                        : "border-[var(--sm-green-border)] bg-[var(--sm-green-bg)] text-[var(--sm-green-ink)]"
                    }`}
                  >
                    {isCardFlaggedOrIncomplete
                      ? UI_STRINGS.batch.flaggedBadge
                      : UI_STRINGS.batch.resolvedBadge}
                  </span>
                </div>

                <dl className="grid grid-cols-2 gap-x-2 gap-y-1 text-xs">
                  <div>
                    <dt className="text-[10px] font-semibold uppercase tracking-wide text-[var(--sm-ink-muted)]">
                      Monthly
                    </dt>
                    <dd className="font-semibold text-[var(--sm-ink)] tabular-nums">
                      {f.monthlyAmountSen.value !== null
                        ? `${formatSenToRM(f.monthlyAmountSen.value)}${UI_STRINGS.batch.monthlySuffix}`
                        : UI_STRINGS.batch.missingBadge}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[10px] font-semibold uppercase tracking-wide text-[var(--sm-ink-muted)]">
                      Term
                    </dt>
                    <dd className="font-semibold text-[var(--sm-ink)] tabular-nums">
                      {f.remainingInstalments.value !== null
                        ? UI_STRINGS.batch.monthsLeft(f.remainingInstalments.value)
                        : UI_STRINGS.batch.missingBadge}
                    </dd>
                  </div>
                </dl>

                <div className="flex flex-wrap items-center justify-between gap-1.5 rounded-lg bg-[var(--sm-surface-soft)] px-2 py-1 text-[11px]">
                  <span
                    className={
                      f.firstDueMonth.flagged
                        ? "font-semibold text-[var(--sm-amber-ink)]"
                        : "font-medium text-[var(--sm-ink)]"
                    }
                  >
                    {f.firstDueMonth.value
                      ? UI_STRINGS.batch.startsIn(f.firstDueMonth.value)
                      : UI_STRINGS.batch.missingBadge}
                  </span>
                  {f.firstDueMonth.flagged &&
                    f.firstDueMonth.value &&
                    onUpdateCardStartMonth && (
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateCardStartMonth(idx, f.firstDueMonth.value!)
                        }
                        className="rounded border border-[var(--sm-amber-border)] bg-[var(--sm-surface)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--sm-ink)] hover:bg-[var(--sm-amber-bg)]"
                      >
                        OK ({f.firstDueMonth.value})
                      </button>
                    )}
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 pt-1">
                <Button
                  type="button"
                  variant="secondary"
                  compact
                  disabled={!saveable}
                  onClick={() => {
                    if (saveable) onConfirmOne(idx, saveable);
                  }}
                >
                  {UI_STRINGS.batch.confirmOne}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  compact
                  onClick={() => onRemoveCard(idx)}
                >
                  {UI_STRINGS.batch.removeCard}
                </Button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Combined 12-month impact preview from core (Preview, nothing saved) */}
      <div className="space-y-1.5 rounded-xl border border-[var(--sm-border)] bg-[var(--sm-surface)] p-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <span className="font-semibold text-[var(--sm-ink)]">
            Combined 12-month plan outflow ({UI_STRINGS.batch.previewBadge})
          </span>
          <span className="text-[var(--sm-ink-muted)] tabular-nums">
            Month 1 plans: {formatSenToRM(combinedSchedule.months[0]?.plansOutflowSen ?? 0)}
          </span>
        </div>
        <div className="grid grid-cols-4 gap-1 sm:grid-cols-6 lg:grid-cols-12">
          {combinedSchedule.months.map((m) => (
            <div
              key={m.month}
              className={`rounded-lg border px-1.5 py-1 text-center text-[10px] ${STATUS_CELL_CLASS[m.status]}`}
            >
              <div className="font-semibold tabular-nums">{m.month.slice(2)}</div>
              <div className="truncate font-bold tabular-nums">
                {formatSenToRM(m.plansOutflowSen)}
              </div>
              <div className="text-[9px] font-semibold uppercase">
                {STATUS_LABEL_SHORT[m.status]}
              </div>
            </div>
          ))}
        </div>
      </div>
    </Card>
  );
}
