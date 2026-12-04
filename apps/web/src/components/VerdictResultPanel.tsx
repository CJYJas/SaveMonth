import {
  type Purchase,
  roomFromSchedule,
  type Schedule,
  type Setup,
  type YearMonth,
} from "@safemonth/core";
import type {
  CompletionProvenance,
  FixRedMonthResult,
  VerifiedFix,
} from "@safemonth/ai";
import type { AppMode } from "../auth/AuthControls";
import type { AppliedFixRecord } from "../fixApply";
import { formatMonthName, formatSenToRM } from "../format";
import { useT, type Translator } from "../i18n";
import { clampSentences, computeScheduleDiff } from "../scheduleDiff";
import { ProvenanceBadge, ProvenanceChain } from "./ProvenanceBadge";
import { Button, Card, Mascot, Notice, StatusBadge } from "./ui";

interface VerdictResultPanelProps {
  baselineSchedule: Schedule;
  simulatedSchedule: Schedule;
  setup?: Setup | undefined;
  bufferSen?: number | undefined;
  purchase?: Purchase | undefined;
  isPreview?: boolean;
  advisorExplanation?: string | undefined;
  usedFallbackTemplate?: boolean;
  advisorProvenance?: CompletionProvenance | undefined;
  asrProvenance?: CompletionProvenance | undefined;
  parserProvenance?: CompletionProvenance | undefined;
  mode?: AppMode | undefined;
  toolCallCount?: number | undefined;
  fixResult?: FixRedMonthResult | null | undefined;
  fixBusy?: boolean;
  appliedFix?: AppliedFixRecord | null | undefined;
  applyBusy?: boolean;
  applyError?: string | null | undefined;
  onFixIt?: (() => void) | undefined;
  onPreviewFix?: ((fix: VerifiedFix) => void) | undefined;
  onUndoFix?: (() => void) | undefined;
  onClear?: (() => void) | undefined;
  onDraftLetter?: (() => void) | undefined;
  probabilities?: Readonly<Record<YearMonth, number>> | null | undefined;
  extraNotes?: string[];
  headerBadge?: string;
  t?: Translator | undefined;
}

const STATUS_WORD_KEY: Record<"green" | "amber" | "red", string> = {
  green: "common.statusGreen",
  amber: "common.statusAmber",
  red: "common.statusRed",
};

/**
 * Verdict-first result layout shared across Home and Ask AI:
 * 1) One-sentence engine verdict + optional <=2-sentence grounded model note
 * 2) Before/after changed-month ranges strip (full 12 months behind "See month by month")
 * 3) Single Fix it control + side-by-side swipeable Fix option cards
 * 4) Collapsed reasoning trace under "How this was checked"
 */
export function VerdictResultPanel({
  baselineSchedule,
  simulatedSchedule,
  setup,
  bufferSen,
  purchase,
  isPreview = true,
  advisorExplanation,
  usedFallbackTemplate = false,
  advisorProvenance,
  asrProvenance,
  parserProvenance,
  mode,
  toolCallCount,
  fixResult = null,
  fixBusy = false,
  appliedFix = null,
  applyBusy = false,
  applyError = null,
  onFixIt,
  onPreviewFix,
  onUndoFix,
  onClear,
  onDraftLetter,
  probabilities = null,
  extraNotes = [],
  headerBadge,
  t: tProp,
}: VerdictResultPanelProps) {
  const t = useT(tProp);
  const diff = computeScheduleDiff(baselineSchedule, simulatedSchedule, purchase);
  const redCount = diff.redMonthsAfter.length;
  const amberCount = diff.amberMonthsAfter.length;
  const overallStatus =
    redCount > 0 ? "red" : amberCount > 0 ? "amber" : "green";
  const clampedModelNote = advisorExplanation
    ? clampSentences(advisorExplanation, 2)
    : "";
  const intlLocale = t("common.intlLocale");
  const roomTarget = setup ?? bufferSen;
  const baseRoomMap =
    roomTarget !== undefined
      ? new Map(
          roomFromSchedule(baselineSchedule, roomTarget).map((r) => [
            r.month,
            r,
          ]),
        )
      : null;
  const simRooms =
    roomTarget !== undefined
      ? roomFromSchedule(simulatedSchedule, roomTarget)
      : null;
  const simRoomMap = simRooms
    ? new Map(simRooms.map((r) => [r.month, r]))
    : null;

  const counterfactualLines: string[] = [];
  if (purchase && simRooms && baseRoomMap) {
    const nonGreenSim = simRooms.filter((r) => r.status !== "green");
    if (nonGreenSim.length > 0) {
      const affectedMonthsSet = new Set(
        simulatedSchedule.months
          .filter((m) => m.purchaseOutflowSen > 0 && m.status !== "green")
          .map((m) => m.month),
      );
      const primaryMonth =
        (affectedMonthsSet.has(purchase.month)
          ? purchase.month
          : nonGreenSim.find((r) => affectedMonthsSet.has(r.month))?.month) ??
        nonGreenSim[0]!.month;
      const baseHeadroomSen = baseRoomMap.get(primaryMonth)?.roomSen ?? 0;
      counterfactualLines.push(
        t("verdict.mostFitsInMonth", [
          formatMonthName(primaryMonth, intlLocale),
          formatSenToRM(baseHeadroomSen),
        ]),
      );

      const prioritizedForReduction = [
        ...nonGreenSim.filter((r) => affectedMonthsSet.has(r.month)),
        ...nonGreenSim.filter((r) => !affectedMonthsSet.has(r.month)),
      ].slice(0, 3);
      for (const r of prioritizedForReduction) {
        if (r.gapToGreenSen > 0) {
          counterfactualLines.push(
            t("verdict.lessSpendingMakesGreen", [
              formatSenToRM(r.gapToGreenSen),
              formatMonthName(r.month, intlLocale),
            ]),
          );
        }
      }
    }
  }

  const displayMode: AppMode =
    mode ??
    (advisorProvenance?.provider === "mock" ||
    parserProvenance?.provider === "mock" ||
    asrProvenance?.provider === "mock"
      ? "sample"
      : "live");

  return (
    <Card radius="xl" className="sm-fade-up space-y-4">
      {/* 1. Verdict Headline + Provenance */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            {isPreview && (
              <span className="rounded-full border border-[var(--sm-amber-border)] bg-[var(--sm-amber-bg)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--sm-amber-ink)]">
                {headerBadge ?? t("common.previewBadge")}
              </span>
            )}
            <ProvenanceChain
              mode={displayMode}
              asrProvenance={asrProvenance}
              parserProvenance={parserProvenance}
              advisorProvenance={advisorProvenance}
              engineChecked
            />
          </div>
          <div className="flex items-center gap-2">
            <StatusBadge status={overallStatus} compact />
            {onClear && (
              <Button type="button" variant="ghost" compact onClick={onClear}>
                {t("common.clear")}
              </Button>
            )}
          </div>
        </div>

        <p className="text-lg font-extrabold leading-snug text-[var(--sm-ink)] sm:text-xl">
          {diff.headline}
        </p>

        {clampedModelNote && (
          <p className="text-base leading-relaxed text-[var(--sm-ink-muted)]">
            {clampedModelNote}
          </p>
        )}

        {counterfactualLines.length > 0 && (
          <div
            className="rounded-2xl border border-[var(--sm-border)] bg-[var(--sm-surface-soft)] px-3.5 py-2.5 text-xs"
            aria-label={t("verdict.counterfactualHeading")}
          >
            <p className="font-semibold text-[var(--sm-ink)]">
              {t("verdict.counterfactualHeading")}
            </p>
            <ul className="mt-1 space-y-1 text-[var(--sm-ink-muted)]">
              {counterfactualLines.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {/* 2. Before / After Changed Ranges Strip */}
      {diff.ranges.length > 0 && (
        <div className="space-y-2" aria-label={t("verdict.changedMonthsSummary")}>
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--sm-ink-muted)]">
            <span className="font-semibold uppercase tracking-wide">
              {t("verdict.beforeAndAfter", [diff.changedMonths.length])}
            </span>
            <span className="sm-num font-semibold text-[var(--sm-ink)]">
              {t("verdict.totalCommitments", [
                formatSenToRM(simulatedSchedule.totalCostSen),
              ])}
            </span>
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {diff.ranges.map((r) => (
              <div
                key={`${r.startMonth}-${r.endMonth}`}
                className={`rounded-2xl border px-3.5 py-2.5 text-sm ${
                  r.afterStatus === "red"
                    ? "border-[var(--sm-red-border)] bg-[var(--sm-red-bg)]/60"
                    : r.afterStatus === "amber"
                      ? "border-[var(--sm-amber-border)] bg-[var(--sm-amber-bg)]/55"
                      : "border-[var(--sm-green-border)] bg-[var(--sm-green-bg)]/55"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="sm-num font-bold text-[var(--sm-ink)]">
                    {r.startMonth === r.endMonth
                      ? r.startMonth
                      : `${r.startMonth} → ${r.endMonth}`}
                  </span>
                  <span className="sm-num text-xs font-semibold text-[var(--sm-ink-muted)]">
                    {r.monthCount} {t("common.monthsShort")}
                  </span>
                </div>
                <p className="sm-num mt-1 text-xs text-[var(--sm-ink-muted)]">
                  {t("verdict.beforeLabel")}: {formatSenToRM(r.beforeNetSen)} (
                  {t(STATUS_WORD_KEY[r.beforeStatus])}) → {t("verdict.afterLabel")}:{" "}
                  <strong className="text-[var(--sm-ink)]">
                    {formatSenToRM(r.worstAfterNetSen)}
                  </strong>{" "}
                  ({t(STATUS_WORD_KEY[r.afterStatus])})
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Single Fix-it CTA when shortfall exists */}
      {redCount > 0 && onFixIt && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--sm-red-border)] bg-[var(--sm-red-bg)]/55 px-4 py-3">
          <span className="text-sm font-semibold text-[var(--sm-red-ink)]">
            {t("verdict.shortfallDropPrompt", [redCount])}
          </span>
          <Button
            type="button"
            variant="primary"
            compact
            disabled={fixBusy}
            onClick={onFixIt}
          >
            {fixBusy ? t("verdict.findingFixes") : t("verdict.fixIt")}
          </Button>
        </div>
      )}

      {/* 3. Side-by-side Fix Options (horizontally swipeable on mobile) */}
      {fixResult && (
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              {fixResult.verifiedFixes.length > 0 && (
                <Mascot mood="cheering" size={28} />
              )}
              <h3 className="text-sm font-bold text-[var(--sm-green-ink)]">
                {t("verdict.verifiedFixOptions")}
              </h3>
            </div>
            {onDraftLetter && (
              <Button
                type="button"
                variant="secondary"
                compact
                onClick={onDraftLetter}
              >
                {t("verdict.draftRestructuringLetter")}
              </Button>
            )}
          </div>

          {appliedFix && (
            <Notice tone="success">
              <div
                role="status"
                aria-live="polite"
                className="flex flex-wrap items-center justify-between gap-2"
              >
                <span className="font-semibold">
                  {t("verdict.fixAppliedBanner", [
                    appliedFix.label,
                    appliedFix.changedMonthsCount,
                  ])}
                </span>
                {onUndoFix && (
                  <Button
                    type="button"
                    variant="secondary"
                    compact
                    disabled={applyBusy}
                    onClick={onUndoFix}
                  >
                    {applyBusy
                      ? t("verdict.undoingFixBtn")
                      : t("verdict.undoFixBtn")}
                  </Button>
                )}
              </div>
            </Notice>
          )}

          {applyError && <Notice tone="error">{applyError}</Notice>}

          {fixResult.verifiedFixes.length === 0 ? (
            <Notice tone="warning">{t("verdict.noVerifiedFix")}</Notice>
          ) : (
            <div
              className="flex max-w-full snap-x snap-mandatory gap-3 overflow-x-auto pb-2 md:grid md:grid-cols-3 md:overflow-visible md:pb-0"
              aria-label={t("verdict.fixOptionsAria")}
            >
              {fixResult.verifiedFixes.map((fix) => {
                const isApplied = appliedFix?.fixId === fix.id;
                return (
                  <article
                    key={fix.id}
                    className={`flex min-w-[240px] max-w-[82vw] shrink-0 snap-start flex-col justify-between gap-3 rounded-2xl border p-3.5 md:min-w-0 md:max-w-none ${
                      isApplied
                        ? "border-[var(--sm-accent-border)] bg-[var(--sm-accent-soft)]/60 ring-1 ring-[var(--sm-accent-border)]"
                        : "border-[var(--sm-green-border)] bg-[var(--sm-green-bg)]"
                    }`}
                  >
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="inline-block rounded-full border border-[var(--sm-green-border)] bg-[var(--sm-surface)] px-2 py-0.5 text-[10px] font-semibold text-[var(--sm-green-ink)]">
                          {t("provenance.checkedByEngine")}
                        </span>
                        {isApplied && (
                          <span className="inline-block rounded-full border border-[var(--sm-accent-border)] bg-[var(--sm-surface)] px-2 py-0.5 text-[10px] font-bold text-[var(--sm-accent-soft-ink)]">
                            {t("verdict.fixAppliedBadge")}
                          </span>
                        )}
                      </div>
                      <p className="text-sm font-bold text-[var(--sm-ink)]">
                        {fix.label}
                      </p>
                      <p className="sm-num text-xs text-[var(--sm-green-ink)]">
                        {t("verdict.totalCommitments", [
                          formatSenToRM(fix.schedule.totalCostSen),
                        ])}
                      </p>
                    </div>
                    {onPreviewFix && (
                      <div className="flex flex-wrap gap-2">
                        <Button
                          type="button"
                          variant={isApplied ? "secondary" : "primary"}
                          compact
                          disabled={applyBusy || isApplied}
                          className={isApplied && onUndoFix ? "flex-1" : "w-full"}
                          onClick={() => onPreviewFix(fix)}
                        >
                          {isApplied
                            ? t("verdict.fixAppliedBadge")
                            : applyBusy
                              ? t("verdict.applyingFixBtn")
                              : t("verdict.applyFix")}
                        </Button>
                        {isApplied && onUndoFix && (
                          <Button
                            type="button"
                            variant="ghost"
                            compact
                            disabled={applyBusy}
                            onClick={onUndoFix}
                          >
                            {t("verdict.undoFixBtn")}
                          </Button>
                        )}
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Collapsible Full 12-Month Grid */}
      <details className="rounded-xl border border-[var(--sm-border)] bg-[var(--sm-surface-soft)] px-3.5 py-2.5 text-xs">
        <summary className="cursor-pointer rounded-lg py-0.5 font-semibold text-[var(--sm-ink)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sm-accent)]">
          {t("verdict.seeMonthByMonth", [simulatedSchedule.months.length])}
        </summary>
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {simulatedSchedule.months.map((m) => (
            <div
              key={m.month}
              className={`rounded-xl border p-2.5 ${
                m.status === "red"
                  ? "border-[var(--sm-red-border)] bg-[var(--sm-red-bg)]/60"
                  : m.status === "amber"
                    ? "border-[var(--sm-amber-border)] bg-[var(--sm-amber-bg)]/50"
                    : "border-[var(--sm-border)] bg-[var(--sm-surface)]"
              }`}
            >
              <div className="flex items-center justify-between gap-1">
                <span className="sm-num font-bold text-[var(--sm-ink)]">
                  {m.month}
                </span>
                <StatusBadge status={m.status} compact />
              </div>
              <p className="sm-num mt-1 font-semibold text-[var(--sm-ink)]">
                {t("common.netLabel")} {formatSenToRM(m.netSen)}
              </p>
              <p className="sm-num text-[11px] text-[var(--sm-ink-muted)]">
                {t("common.outflowLabel")} {formatSenToRM(m.outflowSen)}
                {simRoomMap
                  ? ` · ${t("monthTile.roomLabel")} ${formatSenToRM(simRoomMap.get(m.month)?.roomSen ?? 0)}`
                  : ""}
                {probabilities?.[m.month] !== undefined
                  ? ` · ${t("common.pGreenLabel")} ${Math.round((probabilities[m.month] ?? 0) * 100)}%`
                  : ""}
              </p>
            </div>
          ))}
        </div>
      </details>

      {/* 4. Collapsed Reasoning Trace */}
      <details className="rounded-xl border border-[var(--sm-border)] bg-[var(--sm-surface-soft)] px-3.5 py-2.5 text-xs">
        <summary className="cursor-pointer rounded-lg py-0.5 font-semibold text-[var(--sm-ink)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sm-accent)]">
          {t("verdict.howThisWasChecked")}
        </summary>
        <div className="mt-2.5 space-y-2 text-[var(--sm-ink-muted)]">
          <div className="flex flex-wrap items-center gap-2">
            <ProvenanceBadge provenance={advisorProvenance} />
            {fixResult?.provenance && (
              <ProvenanceBadge provenance={fixResult.provenance} />
            )}
            <span>
              {usedFallbackTemplate || fixResult?.usedFallbackTemplate
                ? t("verdict.verifiedTemplateEngine")
                : t("verdict.verifiedCoreEngine")}
              {toolCallCount !== undefined
                ? t("verdict.toolCallsSuffix", [toolCallCount])
                : ""}
            </span>
          </div>
          {fixResult && fixResult.rejectedCandidates.length > 0 && (
            <ul className="space-y-1">
              {fixResult.rejectedCandidates.map((cand) => (
                <li key={cand.label} className="text-[var(--sm-red-ink)]">
                  <strong>{cand.label}:</strong> {cand.reason}
                </li>
              ))}
            </ul>
          )}
          {extraNotes.map((note) => (
            <p key={note}>{note}</p>
          ))}
        </div>
      </details>
    </Card>
  );
}
