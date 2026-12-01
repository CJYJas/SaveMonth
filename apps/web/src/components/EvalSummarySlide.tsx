import type {
  BakeOffModelSnapshot,
  EvalReportSnapshot,
} from "../sample/sampleEvalReport";
import { Card } from "./ui";

interface EvalSummarySlideProps {
  report: EvalReportSnapshot;
}

function pct(val: number): string {
  return `${(val * 100).toFixed(1)}%`;
}

function BakeOffTable({
  title,
  mode,
  rows,
}: {
  title: string;
  mode: "live" | "mock";
  rows: readonly BakeOffModelSnapshot[];
}) {
  return (
    <div className="rounded-2xl border border-[var(--sm-border)] bg-[var(--sm-surface-soft)] p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-xs font-bold uppercase text-[var(--sm-ink-muted)]">
          {title}
        </h3>
        <span className="rounded-full border border-[var(--sm-border-strong)] bg-[var(--sm-surface)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--sm-ink)]">
          {mode}
        </span>
      </div>
      <div className="mt-2 overflow-x-auto">
        <table className="w-full text-left text-xs text-[var(--sm-ink)]">
          <thead>
            <tr className="border-b border-[var(--sm-border)] text-[11px] text-[var(--sm-ink-muted)]">
              <th className="py-1 pr-2">Role</th>
              <th className="py-1 pr-2">Model</th>
              <th className="py-1 pr-2">Verified Pass</th>
              <th className="py-1 pr-2">Latency</th>
              <th className="py-1 pr-2">Tokens (in/out)</th>
              <th className="py-1 pr-2">Escalation</th>
              <th className="py-1">Est. Cost</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr
                key={`${r.provider}-${r.role}-${r.model}-${r.tier}`}
                className="border-b border-slate-100 last:border-0"
              >
                <td className="py-1 pr-2 font-medium">{r.role}</td>
                <td className="py-1 pr-2 font-mono">{r.model}</td>
                <td className="py-1 pr-2 font-mono">
                  {pct(r.successRate)} ({r.passedCount}/{r.fixturesTotal})
                </td>
                <td className="py-1 pr-2 font-mono">
                  {Math.round(r.avgLatencyMs)}ms
                </td>
                <td className="py-1 pr-2 font-mono">
                  {r.inputTokens}/{r.outputTokens}
                  {r.reasoningTokens > 0 ? `+${r.reasoningTokens}r` : ""}
                </td>
                <td className="py-1 pr-2 font-mono">
                  {pct(r.escalationRate)}
                </td>
                <td className="py-1 font-mono">
                  ${r.estimatedCostUsd.toFixed(6)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function EvalSummarySlide({ report }: EvalSummarySlideProps) {
  const isLive = report.mode === "live";
  const badgeText = isLive ? "LIVE RUN" : "MOCK RUN";
  const coverageRow =
    report.riskCoverage.find((row) => row.threshold >= 0.67) ??
    report.riskCoverage[0];

  return (
    <Card
      data-eval-mode={report.mode}
      radius="xl"
      className="space-y-4"
    >
      <div
        className={
          isLive
            ? "flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--sm-green-border)] bg-[var(--sm-green-bg)] px-3.5 py-2.5 text-[var(--sm-green-ink)]"
            : "flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--sm-amber-border)] bg-[var(--sm-amber-bg)] px-3.5 py-2.5 text-[var(--sm-amber-ink)]"
        }
      >
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={
              isLive
                ? "rounded-full bg-[var(--sm-green-ink)] px-2.5 py-0.5 text-xs font-bold tracking-wide text-[var(--sm-surface)]"
                : "rounded-full bg-[var(--sm-amber-ink)] px-2.5 py-0.5 text-xs font-bold tracking-wide text-[var(--sm-surface)]"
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
          <h2 className="text-lg font-bold text-[var(--sm-ink)]">
            Evaluation Summary
          </h2>
          <p className="mt-1 text-sm text-[var(--sm-ink-muted)]">
            Measured across {report.datasetSize} labelled screenshots (
            {report.mode} benchmark; {report.datasetBreakdown.synthetic}{" "}
            synthetic, {report.datasetBreakdown.real} real).
          </p>
        </div>
        <span className="rounded-full border border-[var(--sm-accent-border)] bg-[var(--sm-accent-soft)] px-3 py-1 text-xs font-semibold text-[var(--sm-accent-soft-ink)]">
          The model proposes. The code verifies.
        </span>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <div className="rounded-2xl border border-[var(--sm-border)] bg-[var(--sm-surface-soft)] p-3.5">
          <h3 className="text-xs font-bold uppercase text-[var(--sm-ink-muted)]">
            Accuracy by Condition
          </h3>
          <ul className="mt-2 space-y-1 text-xs text-[var(--sm-ink)]">
            {report.accuracyPerCondition.map((row) => (
              <li key={row.condition} className="flex justify-between">
                <span>{row.condition}</span>
                <span className="sm-num font-mono font-medium">
                  {pct(row.accuracy)} ({row.correctFields}/{row.totalFields})
                </span>
              </li>
            ))}
          </ul>
        </div>

        <div className="rounded-2xl border border-[var(--sm-border)] bg-[var(--sm-surface-soft)] p-3.5">
          <h3 className="text-xs font-bold uppercase text-[var(--sm-ink-muted)]">
            Calibration &amp; Coverage
          </h3>
          <ul className="mt-2 space-y-1 text-xs text-[var(--sm-ink)]">
            {report.calibration
              .filter((b) => b.count > 0)
              .map((b) => (
                <li key={b.bucket} className="flex justify-between">
                  <span>Bucket {b.bucket}</span>
                  <span className="sm-num font-mono font-medium">
                    {pct(b.actualAccuracy)} (n={b.count})
                  </span>
                </li>
              ))}
          </ul>
          {coverageRow && (
            <p className="mt-2 border-t border-[var(--sm-border)] pt-2 text-[11px] text-[var(--sm-ink-muted)]">
              At confidence &ge; {coverageRow.threshold.toFixed(2)}:{" "}
              {pct(coverageRow.accuracy)} accuracy across{" "}
              {pct(coverageRow.coverage)} coverage.
            </p>
          )}
        </div>

        <div className="rounded-2xl border border-[var(--sm-border)] bg-[var(--sm-surface-soft)] p-3.5">
          <h3 className="text-xs font-bold uppercase text-[var(--sm-ink-muted)]">
            Agent Verification ({report.agentBenchmarkMode} suite)
          </h3>
          <ul className="mt-2 space-y-1 text-xs text-[var(--sm-ink)]">
            <li className="flex justify-between">
              <span>Verifier rejection rate</span>
              <span className="sm-num font-mono font-medium">
                {pct(report.verifierRejectionRate)} (
                {report.verifierCounts.rejected}/{report.verifierCounts.proposed})
              </span>
            </li>
            <li className="flex justify-between">
              <span>Hallucination rate (OFF)</span>
              <span className="sm-num font-mono font-semibold text-[var(--sm-red-ink)]">
                {pct(report.hallucinationRate.validatorsOff)}
              </span>
            </li>
            <li className="flex justify-between">
              <span>Hallucination rate (ON)</span>
              <span className="sm-num font-mono font-semibold text-[var(--sm-green-ink)]">
                {pct(report.hallucinationRate.validatorsOn)}
              </span>
            </li>
          </ul>
        </div>
      </div>

      {report.ilmuUsage && (
        <div className="rounded-2xl border border-[var(--sm-border)] bg-[var(--sm-surface-soft)] p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-bold uppercase text-[var(--sm-ink-muted)]">
              ILMU Usage Summary
            </h3>
            <span className="text-[11px] text-[var(--sm-ink-subtle)]">
              Pricing estimated as of {report.ilmuUsage.pricingAsOfDate}
            </span>
          </div>
          <div className="mt-2 grid gap-3 text-xs text-[var(--sm-ink)] sm:grid-cols-4">
            <div>
              <span className="text-[var(--sm-ink-muted)]">
                Calls (ILMU / Fallback):{" "}
              </span>
              <span className="sm-num font-mono font-medium">
                {report.ilmuUsage.ilmuCalls} / {report.ilmuUsage.fallbackCalls} (
                {report.ilmuUsage.totalCalls} total)
              </span>
            </div>
            <div>
              <span className="text-[var(--sm-ink-muted)]">
                Tokens (in / out):{" "}
              </span>
              <span className="sm-num font-mono font-medium">
                {report.ilmuUsage.totalInputTokens} /{" "}
                {report.ilmuUsage.totalOutputTokens}
                {report.ilmuUsage.totalReasoningTokens > 0
                  ? ` (+${report.ilmuUsage.totalReasoningTokens} reasoning)`
                  : ""}
              </span>
            </div>
            <div>
              <span className="text-[var(--sm-ink-muted)]">Fallback rate: </span>
              <span className="sm-num font-mono font-medium">
                {pct(report.ilmuUsage.fallbackRate)} (escalation{" "}
                {pct(report.ilmuUsage.escalationRate)})
              </span>
            </div>
            <div>
              <span className="text-[var(--sm-ink-muted)]">
                Estimated cost:{" "}
              </span>
              <span className="sm-num font-mono font-medium">
                ${report.ilmuUsage.estimatedCostUsd.toFixed(6)} (estimated)
              </span>
            </div>
          </div>
        </div>
      )}

      {report.bakeOff && (
        <div className="space-y-3">
          <BakeOffTable
            title="Bake-Off: ILMU Models"
            mode={report.bakeOff.mode}
            rows={report.bakeOff.ilmuModels}
          />
          {report.bakeOff.fallbackModels.length > 0 && (
            <BakeOffTable
              title="Bake-Off: OpenRouter Fallback (Separate)"
              mode={report.bakeOff.mode}
              rows={report.bakeOff.fallbackModels}
            />
          )}
        </div>
      )}
    </Card>
  );
}
