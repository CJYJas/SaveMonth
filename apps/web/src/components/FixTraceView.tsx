import type { FixRedMonthResult, VerifiedFix } from "@safemonth/ai";
import { formatSenToRM } from "../format";
import { ProvenanceBadge } from "./ProvenanceBadge";

interface FixTraceViewProps {
  result: FixRedMonthResult;
  onPreviewFix: (fix: VerifiedFix) => void;
}

export function FixTraceView({ result, onPreviewFix }: FixTraceViewProps) {
  return (
    <div className="mt-4 space-y-4 rounded-md border border-slate-200 bg-white p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-sm font-semibold text-slate-900">
            Reasoning Trace
          </h3>
          <ProvenanceBadge provenance={result.provenance} />
        </div>
        <span className="rounded bg-slate-100 px-2 py-0.5 text-xs text-slate-700">
          {result.usedFallbackTemplate
            ? "Verified engine template"
            : "Verified against core"}
        </span>
      </div>

      <p className="text-sm text-slate-800">{result.explanation}</p>

      <div>
        <h4 className="text-xs font-semibold uppercase tracking-wide text-emerald-800">
          Verified Fixes
        </h4>
        {result.verifiedFixes.length === 0 ? (
          <p className="mt-1 rounded bg-amber-50 px-3 py-2 text-xs text-amber-900">
            No verified fix removes all red months without creating a new red
            month.
          </p>
        ) : (
          <ul className="mt-2 space-y-2">
            {result.verifiedFixes.map((fix) => (
              <li
                key={fix.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded border border-emerald-200 bg-emerald-50/60 px-3 py-2 text-xs"
              >
                <div>
                  <span className="font-semibold text-emerald-950">
                    {fix.label}
                  </span>
                  <span className="ml-2 text-emerald-800">
                    Total commitments: {formatSenToRM(fix.schedule.totalCostSen)}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => onPreviewFix(fix)}
                  className="rounded bg-emerald-800 px-2.5 py-1 text-xs font-medium text-white hover:bg-emerald-900"
                >
                  Apply Fix
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {result.rejectedCandidates.length > 0 && (
        <div>
          <h4 className="text-xs font-semibold uppercase tracking-wide text-red-800">
            Rejected Candidates
          </h4>
          <ul className="mt-2 space-y-1.5">
            {result.rejectedCandidates.map((cand) => (
              <li
                key={cand.label}
                className="rounded border border-red-200 bg-red-50/60 px-3 py-2 text-xs text-red-900"
              >
                <span className="font-semibold">{cand.label}: </span>
                <span>{cand.reason}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
