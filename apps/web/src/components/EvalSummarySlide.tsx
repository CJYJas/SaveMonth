import type { EvalReportSnapshot } from "../sample/sampleEvalReport";

interface EvalSummarySlideProps {
  report: EvalReportSnapshot;
}

function pct(val: number): string {
  return `${(val * 100).toFixed(1)}%`;
}

export function EvalSummarySlide({ report }: EvalSummarySlideProps) {
  const isLive = report.mode === "live";
  const badgeText = isLive ? "LIVE RUN" : "MOCK RUN";
  const coverageRow =
    report.riskCoverage.find((row) => row.threshold >= 0.67) ??
    report.riskCoverage[0];

  return (
    <section
      data-eval-mode={report.mode}
      className="rounded-lg border border-slate-200 bg-white p-5 shadow-xs"
    >
      <div
        className={
          isLive
            ? "mb-4 flex flex-wrap items-center justify-between gap-2 rounded-md border border-emerald-300 bg-emerald-50 px-3 py-2 text-emerald-950"
            : "mb-4 flex flex-wrap items-center justify-between gap-2 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-amber-950"
        }
      >
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={
              isLive
                ? "rounded bg-emerald-700 px-2.5 py-0.5 text-xs font-bold tracking-wide text-white"
                : "rounded bg-amber-700 px-2.5 py-0.5 text-xs font-bold tracking-wide text-white"
            }
          >
            {badgeText}
          </span>
          <span className="text-xs font-semibold">
            {report.runLabel || (isLive ? "live benchmark" : "mock benchmark")}
          </span>
        </div>
        <span className="text-xs font-medium">
          Dataset: {report.datasetBreakdown.synthetic} synthetic,{" "}
          {report.datasetBreakdown.real} real ({report.datasetSize} total)
        </span>
      </div>

      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">
            Evaluation Summary
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Measured across {report.datasetSize} labelled screenshots (
            {report.mode} benchmark; {report.datasetBreakdown.synthetic}{" "}
            synthetic, {report.datasetBreakdown.real} real).
          </p>
        </div>
        <span className="rounded-full bg-slate-900 px-3 py-1 text-xs font-semibold text-white">
          The model proposes. The code verifies.
        </span>
      </div>

      <div className="mt-4 grid gap-4 md:grid-cols-3">
        <div className="rounded border border-slate-200 p-3">
          <h3 className="text-xs font-semibold uppercase text-slate-500">
            Accuracy by Condition
          </h3>
          <ul className="mt-2 space-y-1 text-xs text-slate-800">
            {report.accuracyPerCondition.map((row) => (
              <li key={row.condition} className="flex justify-between">
                <span>{row.condition}</span>
                <span className="font-mono font-medium">
                  {pct(row.accuracy)} ({row.correctFields}/{row.totalFields})
                </span>
              </li>
            ))}
          </ul>
        </div>

        <div className="rounded border border-slate-200 p-3">
          <h3 className="text-xs font-semibold uppercase text-slate-500">
            Calibration &amp; Coverage
          </h3>
          <ul className="mt-2 space-y-1 text-xs text-slate-800">
            {report.calibration
              .filter((b) => b.count > 0)
              .map((b) => (
                <li key={b.bucket} className="flex justify-between">
                  <span>Bucket {b.bucket}</span>
                  <span className="font-mono font-medium">
                    {pct(b.actualAccuracy)} (n={b.count})
                  </span>
                </li>
              ))}
          </ul>
          {coverageRow && (
            <p className="mt-2 border-t border-slate-100 pt-2 text-[11px] text-slate-600">
              At confidence &ge; {coverageRow.threshold.toFixed(2)}:{" "}
              {pct(coverageRow.accuracy)} accuracy across{" "}
              {pct(coverageRow.coverage)} coverage.
            </p>
          )}
        </div>

        <div className="rounded border border-slate-200 p-3">
          <h3 className="text-xs font-semibold uppercase text-slate-500">
            Agent Verification ({report.agentBenchmarkMode} suite)
          </h3>
          <ul className="mt-2 space-y-1 text-xs text-slate-800">
            <li className="flex justify-between">
              <span>Verifier rejection rate</span>
              <span className="font-mono font-medium">
                {pct(report.verifierRejectionRate)} (
                {report.verifierCounts.rejected}/{report.verifierCounts.proposed})
              </span>
            </li>
            <li className="flex justify-between">
              <span>Hallucination rate (OFF)</span>
              <span className="font-mono font-medium text-red-700">
                {pct(report.hallucinationRate.validatorsOff)}
              </span>
            </li>
            <li className="flex justify-between">
              <span>Hallucination rate (ON)</span>
              <span className="font-mono font-medium text-emerald-700">
                {pct(report.hallucinationRate.validatorsOn)}
              </span>
            </li>
          </ul>
        </div>
      </div>
    </section>
  );
}
