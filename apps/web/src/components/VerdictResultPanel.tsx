import type {
  Purchase,
  Schedule,
  YearMonth,
} from "@safemonth/core";
import type {
  CompletionProvenance,
  FixRedMonthResult,
  VerifiedFix,
} from "@safemonth/ai";
import type { AppMode } from "../auth/AuthControls";
import { formatSenToRM } from "../format";
import { clampSentences, computeScheduleDiff } from "../scheduleDiff";
import { ProvenanceBadge, ProvenanceChain } from "./ProvenanceBadge";
import { Button, Card, Mascot, Notice, StatusBadge } from "./ui";

interface VerdictResultPanelProps {
  baselineSchedule: Schedule;
  simulatedSchedule: Schedule;
  purchase?: Purchase | undefined;
  isPreview?: boolean;
  advisorExplanation?: string | undefined;
  usedFallbackTemplate?: boolean;
  advisorProvenance?: CompletionProvenance | undefined;
  asrProvenance?: CompletionProvenance | undefined;
  parserProvenance?: CompletionProvenance | undefined;
  toolCallCount?: number | undefined;
  fixResult?: FixRedMonthResult | null | undefined;
  fixBusy?: boolean;
  onFixIt?: (() => void) | undefined;
  onPreviewFix?: ((fix: VerifiedFix) => void) | undefined;
  onClear?: (() => void) | undefined;
  onDraftLetter?: (() => void) | undefined;
  probabilities?: Readonly<Record<YearMonth, number>> | null | undefined;
  extraNotes?: string[];
  headerBadge?: string;
}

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
  purchase,
  isPreview = true,
  advisorExplanation,
  usedFallbackTemplate = false,
  advisorProvenance,
  asrProvenance,
  parserProvenance,
  toolCallCount,
  fixResult = null,
  fixBusy = false,
  onFixIt,
  onPreviewFix,
  onClear,
  onDraftLetter,
  probabilities = null,
  extraNotes = [],
  headerBadge = "Preview, nothing saved",
}: VerdictResultPanelProps) {
  const diff = computeScheduleDiff(baselineSchedule, simulatedSchedule, purchase);
  const redCount = diff.redMonthsAfter.length;
  const amberCount = diff.amberMonthsAfter.length;
  const overallStatus =
    redCount > 0 ? "red" : amberCount > 0 ? "amber" : "green";
  const clampedModelNote = advisorExplanation
    ? clampSentences(advisorExplanation, 2)
    : "";

  const displayMode: AppMode =
    advisorProvenance?.provider === "mock" ||
    parserProvenance?.provider === "mock"
      ? "sample"
      : "live";

  return (
    <Card radius="xl" className="sm-fade-up space-y-4">
      {/* 1. Verdict Headline + Provenance */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            {isPreview && (
              <span className="rounded-full border border-[var(--sm-amber-border)] bg-[var(--sm-amber-bg)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--sm-amber-ink)]">
                {headerBadge}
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
                Clear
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
      </div>

      {/* 2. Before / After Changed Ranges Strip */}
      {diff.ranges.length > 0 && (
        <div className="space-y-2" aria-label="Changed months summary">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--sm-ink-muted)]">
            <span className="font-semibold uppercase tracking-wide">
              Before &amp; After ({diff.changedMonths.length} changed month
              {diff.changedMonths.length > 1 ? "s" : ""})
            </span>
            <span className="sm-num font-semibold text-[var(--sm-ink)]">
              Total commitments: {formatSenToRM(simulatedSchedule.totalCostSen)}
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
                    {r.monthCount} mo
                  </span>
                </div>
                <p className="sm-num mt-1 text-xs text-[var(--sm-ink-muted)]">
                  Before: {formatSenToRM(r.beforeNetSen)} ({r.beforeStatus}) → After:{" "}
                  <strong className="text-[var(--sm-ink)]">
                    {formatSenToRM(r.worstAfterNetSen)}
                  </strong>{" "}
                  ({r.afterStatus})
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
            {redCount} month{redCount > 1 ? "s" : ""} drop into shortfall. Check
            verified timing or instalment spreads?
          </span>
          <Button
            type="button"
            variant="primary"
            compact
            disabled={fixBusy}
            onClick={onFixIt}
          >
            {fixBusy ? "Finding verified fixes..." : "Fix it"}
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
                Verified Fix Options
              </h3>
            </div>
            {onDraftLetter && (
              <Button
                type="button"
                variant="secondary"
                compact
                onClick={onDraftLetter}
              >
                Draft restructuring letter
              </Button>
            )}
          </div>

          {fixResult.verifiedFixes.length === 0 ? (
            <Notice tone="warning">
              No verified fix removes all red months without creating a new red
              month.
            </Notice>
          ) : (
            <div
              className="flex max-w-full snap-x snap-mandatory gap-3 overflow-x-auto pb-2 md:grid md:grid-cols-3 md:overflow-visible md:pb-0"
              aria-label="Fix options"
            >
              {fixResult.verifiedFixes.map((fix) => (
                <article
                  key={fix.id}
                  className="flex min-w-[240px] max-w-[82vw] shrink-0 snap-start flex-col justify-between gap-3 rounded-2xl border border-[var(--sm-green-border)] bg-[var(--sm-green-bg)] p-3.5 md:min-w-0 md:max-w-none"
                >
                  <div className="space-y-1.5">
                    <span className="inline-block rounded-full border border-[var(--sm-green-border)] bg-[var(--sm-surface)] px-2 py-0.5 text-[10px] font-semibold text-[var(--sm-green-ink)]">
                      Checked by the engine
                    </span>
                    <p className="text-sm font-bold text-[var(--sm-ink)]">
                      {fix.label}
                    </p>
                    <p className="sm-num text-xs text-[var(--sm-green-ink)]">
                      Total commitments: {formatSenToRM(fix.schedule.totalCostSen)}
                    </p>
                  </div>
                  {onPreviewFix && (
                    <Button
                      type="button"
                      variant="primary"
                      compact
                      className="w-full"
                      onClick={() => onPreviewFix(fix)}
                    >
                      Apply Fix
                    </Button>
                  )}
                </article>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Collapsible Full 12-Month Grid */}
      <details className="rounded-xl border border-[var(--sm-border)] bg-[var(--sm-surface-soft)] px-3.5 py-2.5 text-xs">
        <summary className="cursor-pointer rounded-lg py-0.5 font-semibold text-[var(--sm-ink)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sm-accent)]">
          See month by month ({simulatedSchedule.months.length} months)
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
                Net {formatSenToRM(m.netSen)}
              </p>
              <p className="sm-num text-[11px] text-[var(--sm-ink-muted)]">
                Outflow {formatSenToRM(m.outflowSen)}
                {probabilities?.[m.month] !== undefined
                  ? ` · P(green) ${Math.round((probabilities[m.month] ?? 0) * 100)}%`
                  : ""}
              </p>
            </div>
          ))}
        </div>
      </details>

      {/* 4. Collapsed Reasoning Trace */}
      <details className="rounded-xl border border-[var(--sm-border)] bg-[var(--sm-surface-soft)] px-3.5 py-2.5 text-xs">
        <summary className="cursor-pointer rounded-lg py-0.5 font-semibold text-[var(--sm-ink)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sm-accent)]">
          How this was checked
        </summary>
        <div className="mt-2.5 space-y-2 text-[var(--sm-ink-muted)]">
          <div className="flex flex-wrap items-center gap-2">
            <ProvenanceBadge provenance={advisorProvenance} />
            {fixResult?.provenance && (
              <ProvenanceBadge provenance={fixResult.provenance} />
            )}
            <span>
              {usedFallbackTemplate || fixResult?.usedFallbackTemplate
                ? "Verified engine template • Checked by the engine"
                : "Verified against @safemonth/core integer-sen engine"}
              {toolCallCount !== undefined ? ` (${toolCallCount} tool calls)` : ""}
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
