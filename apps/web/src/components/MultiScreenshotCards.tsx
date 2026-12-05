import { useState } from "react";
import { buildSchedule, type Plan, type Setup } from "@safemonth/core";
import {
  batchScreenshotsToPreviewPlans,
  canConfirmAllBatchScreenshots,
  type CompletionProvenance,
  estimateBatchVisionCalls,
  mergeProvenance,
  type BatchQuestionTarget,
  type BatchScreenshotItem,
  type ScreenshotStatus,
} from "@safemonth/ai";
import type { AppMode } from "../auth/AuthControls";
import { formatSenToRM } from "../format";
import { useT, type Translator } from "../i18n";
import { ProvenanceBadge, ProvenanceChain } from "./ProvenanceBadge";
import { Button, Card, Notice } from "./ui";

export interface MultiScreenshotCardsProps {
  setup: Setup | null;
  existingPlans: readonly Plan[];
  items: readonly BatchScreenshotItem[];
  activeQuestion?: BatchQuestionTarget | null | undefined;
  truncatedCount?: number | undefined;
  mode: AppMode;
  onAnswerQuestion: (itemId: string, answer: string) => void;
  onConfirmOne: (itemId: string, plan: Plan) => void;
  onConfirmAll: (plans: Plan[]) => void;
  onRemoveItem: (itemId: string) => void;
  onClearAll: () => void;
  t?: Translator | undefined;
}

const DEFAULT_PREVIEW_SETUP: Setup = {
  startMonth: "2026-12",
  incomeSen: 400000,
  fixedCostsSen: 250000,
  bufferSen: 50000,
};

const STATUS_BADGE_CLASS: Record<ScreenshotStatus, string> = {
  reading:
    "border-[var(--sm-border-strong)] bg-[var(--sm-surface-soft)] text-[var(--sm-ink-muted)]",
  done: "border-[var(--sm-green-border)] bg-[var(--sm-green-bg)] text-[var(--sm-green-ink)]",
  needs_question:
    "border-[var(--sm-amber-border)] bg-[var(--sm-amber-bg)] text-[var(--sm-amber-ink)]",
  not_a_plan:
    "border-[var(--sm-border-strong)] bg-[var(--sm-surface-soft)] text-[var(--sm-ink)]",
  failed:
    "border-[var(--sm-red-border)] bg-[var(--sm-red-bg)] text-[var(--sm-red-ink)]",
};

const STATUS_KEYS: Record<ScreenshotStatus, string> = {
  reading: "screenshots.statusReading",
  done: "screenshots.statusDone",
  needs_question: "screenshots.statusNeedsQuestion",
  not_a_plan: "screenshots.statusNotAPlan",
  failed: "screenshots.statusFailed",
};

const MONTH_STATUS_CLASS: Record<"green" | "amber" | "red", string> = {
  green:
    "border-[var(--sm-green-border)] bg-[var(--sm-green-bg)] text-[var(--sm-green-ink)]",
  amber:
    "border-[var(--sm-amber-border)] bg-[var(--sm-amber-bg)] text-[var(--sm-amber-ink)]",
  red: "border-[var(--sm-red-border)] bg-[var(--sm-red-bg)] text-[var(--sm-red-ink)]",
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

function itemToSaveablePlan(
  item: BatchScreenshotItem,
  id: string,
): Plan | null {
  if (item.status !== "done" || item.duplicateOf || !item.draft) {
    return null;
  }
  const d = item.draft;
  if (d.flaggedFields.length > 0 || d.arithmeticErrors.length > 0) {
    return null;
  }
  const v = d.values;
  if (
    !v.name?.trim() ||
    v.monthlyAmountSen === null ||
    v.monthlyAmountSen <= 0 ||
    v.remainingInstalments === null ||
    v.remainingInstalments < 1 ||
    !v.firstDueMonth
  ) {
    return null;
  }
  return {
    id,
    name: v.name.trim(),
    monthlyAmountSen: v.monthlyAmountSen,
    remainingInstalments: v.remainingInstalments,
    firstDueMonth: v.firstDueMonth,
  };
}

/**
 * Multi-screenshot review panel for up to 4 screenshots:
 * thumbnails, per-image status pills, duplicate badges, cross-batch VOI question,
 * quota/privacy notices, gated Confirm all, and core-backed combined preview.
 */
export function MultiScreenshotCards({
  setup,
  existingPlans,
  items,
  activeQuestion = null,
  truncatedCount = 0,
  mode,
  onAnswerQuestion,
  onConfirmOne,
  onConfirmAll,
  onRemoveItem,
  onClearAll,
  t: tProp,
}: MultiScreenshotCardsProps) {
  const t = useT(tProp);
  const [customAnswer, setCustomAnswer] = useState("");

  if (items.length === 0 && truncatedCount === 0) return null;

  const activeSetup = setup ?? DEFAULT_PREVIEW_SETUP;
  const allReady = canConfirmAllBatchScreenshots(items);
  const maxCalls = estimateBatchVisionCalls(items.length);
  const saveIds = makeUniquePlanIds(existingPlans, items.length);
  const batchProvenance = items.reduce<CompletionProvenance | undefined>(
    (acc, item) =>
      item.provenance ? mergeProvenance(acc, item.provenance) : acc,
    undefined,
  );

  const previewPlans = batchScreenshotsToPreviewPlans(items, "shot-preview");
  const combinedSchedule = buildSchedule(activeSetup, [
    ...existingPlans,
    ...previewPlans,
  ]);

  function handleConfirmAllClick() {
    if (!allReady) return;
    const confirmed: Plan[] = [];
    items.forEach((item, idx) => {
      const plan = itemToSaveablePlan(item, saveIds[idx]!);
      if (plan) confirmed.push(plan);
    });
    if (confirmed.length > 0) {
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
              {t("screenshots.sectionTitle")} ({items.length})
            </h3>
            <span className="rounded-full border border-[var(--sm-amber-border)] bg-[var(--sm-amber-bg)] px-2 py-0.5 text-[11px] font-semibold text-[var(--sm-amber-ink)]">
              {t("common.previewBadge")}
            </span>
            <ProvenanceChain
              mode={mode}
              parserProvenance={batchProvenance}
              engineChecked
            />
          </div>
          <p className="text-xs text-[var(--sm-ink-muted)]">
            {t("screenshots.quotaNotice", [items.length, maxCalls])}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="primary"
            compact
            disabled={!allReady}
            onClick={handleConfirmAllClick}
          >
            {t("batch.confirmAll")}
          </Button>
          <Button type="button" variant="ghost" compact onClick={onClearAll}>
            {t("screenshots.clearAll")}
          </Button>
        </div>
      </div>

      <Notice tone="privacy">{t("sensitive.privacyLine")}</Notice>
      <Notice tone="warning">{t("sensitive.confirmCardWarning")}</Notice>

      {truncatedCount > 0 && (
        <p
          role="status"
          className="rounded-xl border border-[var(--sm-amber-border)] bg-[var(--sm-amber-bg)] px-3 py-2 text-xs font-medium text-[var(--sm-amber-ink)]"
        >
          {t("screenshots.truncatedNotice", [truncatedCount])}
        </p>
      )}

      {/* Cross-batch highest-VOI question card with matching image thumbnail */}
      {activeQuestion && (
        <div className="space-y-2.5 rounded-xl border border-[var(--sm-amber-border)] bg-[var(--sm-amber-bg)]/70 p-3">
          <div className="flex items-center gap-3">
            <img
              src={activeQuestion.imageUrl}
              alt={activeQuestion.label}
              className="h-12 w-12 shrink-0 rounded-lg border border-[var(--sm-border)] object-cover"
            />
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--sm-amber-ink)]">
                {t("screenshots.questionHeading")} · {activeQuestion.label}
              </p>
              <p className="text-xs font-semibold text-[var(--sm-ink)]">
                {activeQuestion.question.prompt}
              </p>
            </div>
          </div>

          {activeQuestion.question.candidates.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {activeQuestion.question.candidates.map((cand) => (
                <button
                  key={cand}
                  type="button"
                  onClick={() => {
                    onAnswerQuestion(activeQuestion.itemId, cand);
                    setCustomAnswer("");
                  }}
                  className="min-h-[36px] rounded-full border border-[var(--accent-primary)] bg-[var(--sm-surface)] px-3 py-1 text-xs font-semibold text-[var(--accent-primary)] hover:bg-[var(--sm-accent-soft)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]"
                >
                  {cand}
                </button>
              ))}
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!customAnswer.trim()) return;
              onAnswerQuestion(activeQuestion.itemId, customAnswer.trim());
              setCustomAnswer("");
            }}
            className="flex flex-wrap items-center gap-2"
          >
            <input
              type="text"
              value={customAnswer}
              onChange={(e) => setCustomAnswer(e.target.value)}
              placeholder={t("screenshots.answerPlaceholder")}
              className="sm-input min-w-0 flex-1 text-xs"
            />
            <Button type="submit" variant="secondary" compact>
              {t("common.apply")}
            </Button>
          </form>
        </div>
      )}

      {/* Per-image cards with thumbnails */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {items.map((item, idx) => {
          const saveable = itemToSaveablePlan(item, saveIds[idx]!);
          const v = item.draft?.values;
          return (
            <div
              key={item.id}
              className="flex flex-col justify-between gap-2.5 rounded-xl border border-[var(--sm-border)] bg-[var(--sm-surface)] p-3"
            >
              <div className="space-y-2">
                <div className="flex items-start gap-2.5">
                  {item.imageUrl ? (
                    <img
                      src={item.imageUrl}
                      alt={item.label}
                      className="h-14 w-14 shrink-0 rounded-lg border border-[var(--sm-border)] object-cover"
                    />
                  ) : (
                    <div
                      aria-hidden="true"
                      className="flex h-14 w-14 shrink-0 items-center justify-center rounded-lg border border-dashed border-[var(--sm-border)] bg-[var(--sm-surface-soft)] text-lg text-[var(--sm-ink-muted)]"
                    >
                      📄
                    </div>
                  )}
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-1">
                      <span className="min-w-0 truncate text-xs font-bold text-[var(--sm-ink)]">
                        {item.label}
                      </span>
                      <span
                        className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${STATUS_BADGE_CLASS[item.status]}`}
                      >
                        {t(STATUS_KEYS[item.status])}
                      </span>
                    </div>

                    {item.duplicateOf && (
                      <p className="rounded-md border border-[var(--sm-amber-border)] bg-[var(--sm-amber-bg)] px-2 py-0.5 text-[10px] font-semibold text-[var(--sm-amber-ink)]">
                        {t("screenshots.duplicateBadge")}:{" "}
                        {item.duplicateOf.kind === "existing"
                          ? t("screenshots.duplicateHintExisting", [
                              item.duplicateOf.matchedLabel,
                            ])
                          : t("screenshots.duplicateHintBatch", [
                              item.duplicateOf.matchedLabel,
                            ])}
                      </p>
                    )}

                    {item.provenance && (
                      <ProvenanceBadge provenance={item.provenance} />
                    )}
                  </div>
                </div>

                {v && (
                  <dl className="grid grid-cols-2 gap-x-2 gap-y-1 rounded-lg bg-[var(--sm-surface-soft)] p-2 text-xs">
                    <div>
                      <dt className="text-[10px] font-semibold text-[var(--sm-ink-muted)]">
                        {t("screenshots.planLabel")}
                      </dt>
                      <dd className="truncate font-semibold text-[var(--sm-ink)]">
                        {v.name ?? t("common.missing")}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[10px] font-semibold text-[var(--sm-ink-muted)]">
                        {t("screenshots.monthlyLabel")}
                      </dt>
                      <dd className="font-semibold text-[var(--sm-ink)] tabular-nums">
                        {v.monthlyAmountSen !== null
                          ? formatSenToRM(v.monthlyAmountSen)
                          : t("common.missing")}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[10px] font-semibold text-[var(--sm-ink-muted)]">
                        {t("screenshots.remainingLabel")}
                      </dt>
                      <dd className="font-semibold text-[var(--sm-ink)] tabular-nums">
                        {v.remainingInstalments !== null
                          ? `${v.remainingInstalments} ${t("common.monthsShort")}`
                          : t("common.missing")}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[10px] font-semibold text-[var(--sm-ink-muted)]">
                        {t("screenshots.firstDueLabel")}
                      </dt>
                      <dd className="font-semibold text-[var(--sm-ink)] tabular-nums">
                        {v.firstDueMonth ?? t("common.missing")}
                      </dd>
                    </div>
                  </dl>
                )}

                {item.errorReason && (
                  <p className="text-xs font-medium text-[var(--sm-ink-muted)]">
                    {item.errorReason}
                  </p>
                )}
              </div>

              <div className="flex items-center justify-between gap-2 pt-1">
                <Button
                  type="button"
                  variant="secondary"
                  compact
                  disabled={!saveable}
                  onClick={() => {
                    if (saveable) onConfirmOne(item.id, saveable);
                  }}
                >
                  {t("common.confirm")}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  compact
                  onClick={() => onRemoveItem(item.id)}
                >
                  {t("common.remove")}
                </Button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Combined 12-month preview across valid unconfirmed screenshot drafts */}
      {previewPlans.length > 0 && (
        <div className="space-y-1.5 rounded-xl border border-[var(--sm-border)] bg-[var(--sm-surface)] p-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <span className="font-semibold text-[var(--sm-ink)]">
              {t("screenshots.combinedPreviewLabel")} ({t("common.previewBadge")})
            </span>
          </div>
          <div className="grid grid-cols-4 gap-1 sm:grid-cols-6 lg:grid-cols-12">
            {combinedSchedule.months.map((m) => (
              <div
                key={m.month}
                className={`rounded-lg border px-1.5 py-1 text-center text-[10px] ${MONTH_STATUS_CLASS[m.status]}`}
              >
                <div className="font-semibold tabular-nums">{m.month.slice(2)}</div>
                <div className="truncate font-bold tabular-nums">
                  {formatSenToRM(m.plansOutflowSen)}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </Card>
  );
}
