import evalResults from "../../../../eval/results.json";

export interface EvalReportSnapshot {
  mode: "live" | "mock";
  runLabel: string;
  generatedAt?: string;
  datasetSize: number;
  datasetBreakdown: {
    synthetic: number;
    real: number;
  };
  agentBenchmarkMode: "live" | "mock";
  accuracyPerCondition: ReadonlyArray<{
    condition: string;
    totalFields: number;
    correctFields: number;
    accuracy: number;
  }>;
  calibration: ReadonlyArray<{
    bucket: string;
    count: number;
    avgConfidence: number | null;
    actualAccuracy: number;
  }>;
  riskCoverage: ReadonlyArray<{
    threshold: number;
    coveredCount: number;
    coverage: number;
    accuracy: number;
  }>;
  verifierRejectionRate: number;
  verifierCounts: {
    proposed: number;
    verified: number;
    rejected: number;
  };
  hallucinationRate: {
    validatorsOff: number;
    validatorsOn: number;
    casesEvaluated: number;
  };
}

/** Latest `pnpm eval` snapshot from `eval/results.json` (labeled mock or live). */
export const SAMPLE_EVAL_REPORT: EvalReportSnapshot =
  evalResults as EvalReportSnapshot;
