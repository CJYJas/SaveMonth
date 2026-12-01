import type { FixRedMonthResult, VerifiedFix } from "@safemonth/ai";
import { formatSenToRM } from "../format";
import { ProvenanceBadge } from "./ProvenanceBadge";
import { Button, Card, Mascot, Notice } from "./ui";

interface FixTraceViewProps {
  result: FixRedMonthResult;
  onPreviewFix: (fix: VerifiedFix) => void;
}

export function FixTraceView({ result, onPreviewFix }: FixTraceViewProps) {
  const hasVerified = result.verifiedFixes.length > 0;

  return (
    <Card tone="soft" radius="xl" className="sm-fade-up mt-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2.5">
          {hasVerified && <Mascot mood="cheering" size={38} />}
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-bold text-[var(--sm-ink)]">
              Reasoning Trace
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
            ? "Verified engine template • Checked by the engine"
            : "Verified against core • Checked by the engine"}
        </span>
      </div>

      <p className="text-sm leading-relaxed text-[var(--sm-ink)]">
        {result.explanation}
      </p>

      <div>
        <h4 className="text-xs font-bold uppercase tracking-wide text-[var(--sm-green-ink)]">
          Verified Fixes
        </h4>
        {result.verifiedFixes.length === 0 ? (
          <Notice tone="warning" className="mt-2">
            No verified fix removes all red months without creating a new red
            month.
          </Notice>
        ) : (
          <ul className="mt-2 space-y-2">
            {result.verifiedFixes.map((fix) => (
              <li
                key={fix.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--sm-green-border)] bg-[var(--sm-green-bg)] px-3.5 py-3 text-xs"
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
                        checked by the engine
                      </span>
                    </div>
                    <span className="sm-num mt-0.5 block text-[var(--sm-green-ink)]">
                      Total commitments: {formatSenToRM(fix.schedule.totalCostSen)}
                    </span>
                  </div>
                </div>
                <Button
                  type="button"
                  variant="primary"
                  compact
                  onClick={() => onPreviewFix(fix)}
                >
                  Apply Fix
                </Button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {result.rejectedCandidates.length > 0 && (
        <div>
          <h4 className="text-xs font-bold uppercase tracking-wide text-[var(--sm-red-ink)]">
            Rejected Candidates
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
