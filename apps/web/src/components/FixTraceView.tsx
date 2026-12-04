import type { FixRedMonthResult, VerifiedFix } from "@safemonth/ai";
import type { AppliedFixRecord } from "../fixApply";
import { formatSenToRM } from "../format";
import { useT } from "../i18n";
import { computeScheduleDiff } from "../scheduleDiff";
import { ProvenanceBadge } from "./ProvenanceBadge";
import { Button, Card, Mascot, Notice } from "./ui";

interface FixTraceViewProps {
  result: FixRedMonthResult;
  onPreviewFix: (fix: VerifiedFix) => void;
  appliedFix?: AppliedFixRecord | null | undefined;
  applyBusy?: boolean;
  applyError?: string | null | undefined;
  onUndoFix?: (() => void) | undefined;
}

export function FixTraceView({
  result,
  onPreviewFix,
  appliedFix = null,
  applyBusy = false,
  applyError = null,
  onUndoFix,
}: FixTraceViewProps) {
  const t = useT();
  const hasVerified = result.verifiedFixes.length > 0;

  return (
    <Card tone="soft" radius="xl" className="sm-fade-up mt-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2.5">
          {hasVerified && <Mascot mood="cheering" size={38} />}
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-bold text-[var(--sm-ink)]">
              {t("fixTrace.title")}
            </h3>
            <ProvenanceBadge provenance={result.provenance} />
          </div>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--sm-green-border)] bg-[var(--sm-green-bg)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--sm-green-ink)]">
          <svg viewBox="0 0 16 16" className="h-3 w-3 shrink-0" fill="none" aria-hidden="true">
            <path
              d="M3.5 8.3 6.5 11.2 12.5 4.8"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          {result.usedFallbackTemplate
            ? t("fixTrace.verifiedTemplate")
            : t("fixTrace.verifiedCore")}
        </span>
      </div>

      <p className="text-sm leading-relaxed text-[var(--sm-ink)]">
        {result.explanation}
      </p>

      {appliedFix && (
        <Notice tone="success">
          <div className="space-y-2">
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
            <div className="flex flex-wrap gap-2 text-xs">
              {computeScheduleDiff(
                appliedFix.previousSchedule,
                appliedFix.appliedSchedule,
              ).ranges.map((r) => (
                <span
                  key={`${r.startMonth}-${r.endMonth}`}
                  className="sm-num rounded-lg border border-[var(--sm-green-border)] bg-[var(--sm-surface)] px-2.5 py-1 text-[var(--sm-ink)]"
                >
                  {r.startMonth === r.endMonth
                    ? r.startMonth
                    : `${r.startMonth} → ${r.endMonth}`}
                  : {formatSenToRM(r.beforeNetSen)} →{" "}
                  <strong>{formatSenToRM(r.worstAfterNetSen)}</strong>
                </span>
              ))}
            </div>
          </div>
        </Notice>
      )}

      {applyError && <Notice tone="error">{applyError}</Notice>}

      <div>
        <h4 className="text-xs font-bold uppercase tracking-wide text-[var(--sm-green-ink)]">
          {t("fixTrace.verifiedFixes")}
        </h4>
        {result.verifiedFixes.length === 0 ? (
          <Notice tone="warning" className="mt-2">
            {t("fixTrace.noVerifiedFix")}
          </Notice>
        ) : (
          <ul className="mt-2 space-y-2">
            {result.verifiedFixes.map((fix) => {
              const isApplied = appliedFix?.fixId === fix.id;
              return (
                <li
                  key={fix.id}
                  className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-3.5 py-3 text-xs ${
                    isApplied
                      ? "border-[var(--sm-accent-border)] bg-[var(--sm-accent-soft)]/60"
                      : "border-[var(--sm-green-border)] bg-[var(--sm-green-bg)]"
                  }`}
                >
                  <div className="flex items-start gap-2.5">
                    <span
                      className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[var(--sm-green-ink)] text-[var(--sm-surface)]"
                      aria-hidden="true"
                    >
                      ✓
                    </span>
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-[var(--sm-ink)]">
                          {fix.label}
                        </span>
                        <span className="rounded-full border border-[var(--sm-green-border)] bg-[var(--sm-surface)] px-2 py-0.5 text-[10px] font-semibold text-[var(--sm-green-ink)]">
                          {isApplied
                            ? t("verdict.fixAppliedBadge")
                            : t("fixTrace.checkedByEngineChip")}
                        </span>
                      </div>
                      <span className="sm-num mt-0.5 block text-[var(--sm-green-ink)]">
                        {t("fixTrace.totalCommitments", [
                          formatSenToRM(fix.schedule.totalCostSen),
                        ])}
                      </span>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      variant={isApplied ? "secondary" : "primary"}
                      compact
                      disabled={applyBusy || isApplied}
                      onClick={() => onPreviewFix(fix)}
                    >
                      {isApplied
                        ? t("verdict.fixAppliedBadge")
                        : applyBusy
                          ? t("verdict.applyingFixBtn")
                          : t("fixTrace.applyFix")}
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
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {result.rejectedCandidates.length > 0 && (
        <div>
          <h4 className="text-xs font-bold uppercase tracking-wide text-[var(--sm-red-ink)]">
            {t("fixTrace.rejectedCandidates")}
          </h4>
          <ul className="mt-2 space-y-2">
            {result.rejectedCandidates.map((cand) => (
              <li
                key={cand.label}
                className="flex items-start gap-2.5 rounded-2xl border border-[var(--sm-red-border)] bg-[var(--sm-red-bg)]/60 px-3.5 py-2.5 text-xs text-[var(--sm-red-ink)]"
              >
                <span
                  className="mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full border border-[var(--sm-red-border)] bg-[var(--sm-surface)] text-[10px] font-bold"
                  aria-hidden="true"
                >
                  ✕
                </span>
                <div>
                  <span className="font-bold">{cand.label}: </span>
                  <span>{cand.reason}</span>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Card>
  );
}
