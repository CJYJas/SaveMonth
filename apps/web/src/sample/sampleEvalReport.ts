import evalResults from "../../../../eval/results.json";

export interface BakeOffModelSnapshot {
  role: string;
  provider: "ilmu" | "openrouter";
  model: string;
  tier: "primary" | "escalation" | "fallback";
  fixturesTotal: number;
  passedCount: number;
  successRate: number;
  avgLatencyMs: number;
  inputTokens: number;
  outputTokens: number;
  reasoningTokens: number;
  estimatedCostUsd: number;
  pricingAsOfDate: string;
  pricingEstimated: true;
  escalatedCount: number;
  escalationRate: number;
}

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
  ilmuUsage?: {
    totalCalls: number;
    ilmuCalls: number;
    fallbackCalls: number;
    escalatedCalls: number;
    totalInputTokens: number;
    totalOutputTokens: number;
    totalReasoningTokens: number;
    estimatedCostUsd: number;
    pricingAsOfDate: string;
    pricingEstimated: boolean;
    fallbackRate: number;
    escalationRate: number;
  };
  bakeOff?: {
    mode: "live" | "mock";
    generatedAt: string;
    ilmuModels: BakeOffModelSnapshot[];
    fallbackModels: BakeOffModelSnapshot[];
  };
}

/** Latest `pnpm eval` snapshot from `eval/results.json` (labeled mock or live). */
export const SAMPLE_EVAL_REPORT: EvalReportSnapshot =
  evalResults as EvalReportSnapshot;
