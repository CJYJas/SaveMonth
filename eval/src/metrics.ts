export type ConditionTag = "clean" | "blurry" | "cropped" | "Malay" | "mixed";

export interface FieldObservation {
  condition: ConditionTag;
  confidence: number | "uncalibrated";
  correct: boolean;
}

export interface ConditionAccuracyRow {
  condition: ConditionTag;
  totalFields: number;
  correctFields: number;
  accuracy: number;
}

export interface CalibrationRow {
  bucket: string;
  count: number;
  avgConfidence: number | null;
  actualAccuracy: number;
}

export interface RiskCoverageRow {
  threshold: number;
  coveredCount: number;
  coverage: number;
  accuracy: number;
}

export interface EvalReport {
  mode: "live" | "mock";
  runLabel: string;
  generatedAt: string;
  datasetSize: number;
  datasetBreakdown: {
    synthetic: number;
    real: number;
  };
  agentBenchmarkMode: "live" | "mock";
  accuracyPerCondition: ConditionAccuracyRow[];
  calibration: CalibrationRow[];
  riskCoverage: RiskCoverageRow[];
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

const CONDITIONS: readonly ConditionTag[] = [
  "clean",
  "blurry",
  "cropped",
  "Malay",
  "mixed",
];

export function computeAccuracyByCondition(
  observations: readonly FieldObservation[],
): ConditionAccuracyRow[] {
  return CONDITIONS.map((condition) => {
    const subset = observations.filter((o) => o.condition === condition);
    const correctFields = subset.filter((o) => o.correct).length;
    const totalFields = subset.length;
    return {
      condition,
      totalFields,
      correctFields,
      accuracy: totalFields === 0 ? 0 : correctFields / totalFields,
    };
  });
}

export function computeCalibrationTable(
  observations: readonly FieldObservation[],
): CalibrationRow[] {
  const buckets: Array<{
    name: string;
    match: (c: number | "uncalibrated") => boolean;
  }> = [
    { name: "0.00-0.49", match: (c) => typeof c === "number" && c < 0.5 },
    {
      name: "0.50-0.79",
      match: (c) => typeof c === "number" && c >= 0.5 && c < 0.8,
    },
    { name: "0.80-1.00", match: (c) => typeof c === "number" && c >= 0.8 },
    { name: "uncalibrated", match: (c) => c === "uncalibrated" },
  ];

  const rows: CalibrationRow[] = [];
  for (const b of buckets) {
    const subset = observations.filter((o) => b.match(o.confidence));
    if (subset.length === 0 && b.name === "uncalibrated") {
      continue;
    }
    const numericConfs = subset
      .map((o) => o.confidence)
      .filter((c): c is number => typeof c === "number");
    const avgConfidence =
      numericConfs.length > 0
        ? numericConfs.reduce((acc, v) => acc + v, 0) / numericConfs.length
        : null;
    const correct = subset.filter((o) => o.correct).length;
    rows.push({
      bucket: b.name,
      count: subset.length,
      avgConfidence,
      actualAccuracy: subset.length === 0 ? 0 : correct / subset.length,
    });
  }
  return rows;
}

export function computeRiskCoverage(
  observations: readonly FieldObservation[],
  thresholds: readonly number[] = [0.5, 0.67, 1.0],
): RiskCoverageRow[] {
  const calibrated = observations.filter(
    (o): o is FieldObservation & { confidence: number } =>
      typeof o.confidence === "number",
  );
  const total = calibrated.length;

  return thresholds.map((threshold) => {
    const covered = calibrated.filter((o) => o.confidence >= threshold);
    const correct = covered.filter((o) => o.correct).length;
    return {
      threshold,
      coveredCount: covered.length,
      coverage: total === 0 ? 0 : covered.length / total,
      accuracy: covered.length === 0 ? 0 : correct / covered.length,
    };
  });
}

function pct(val: number): string {
  return `${(val * 100).toFixed(1)}%`;
}

export function printEvalReport(report: EvalReport): void {
  const badge = report.mode === "live" ? "LIVE RUN" : "MOCK RUN";
  console.log(
    `\n=== SafeMonth Evaluation [${badge}] (${report.datasetSize} screenshots: ${report.datasetBreakdown.synthetic} synthetic, ${report.datasetBreakdown.real} real) ===`,
  );
  console.log(`Mode: ${report.runLabel}`);

  console.log("\n1. Field Accuracy per Condition:");
  console.table(
    report.accuracyPerCondition.map((r) => ({
      Condition: r.condition,
      Correct: `${r.correctFields}/${r.totalFields}`,
      Accuracy: pct(r.accuracy),
    })),
  );

  console.log("2. Calibration (Confidence Bucket vs Actual Accuracy):");
  console.table(
    report.calibration.map((r) => ({
      Bucket: r.bucket,
      Fields: r.count,
      AvgConfidence: r.avgConfidence === null ? "uncal" : pct(r.avgConfidence),
      ActualAccuracy: pct(r.actualAccuracy),
    })),
  );

  console.log("3. Risk-Coverage:");
  console.table(
    report.riskCoverage.map((r) => ({
      Threshold: `>= ${r.threshold.toFixed(2)}`,
      Covered: `${r.coveredCount}`,
      Coverage: pct(r.coverage),
      Accuracy: pct(r.accuracy),
    })),
  );

  console.log("4. Agent Verifier Rejection & Hallucination Rates:");
  console.table([
    {
      Metric: "Verifier rejection rate",
      Value: `${pct(report.verifierRejectionRate)} (${report.verifierCounts.rejected}/${report.verifierCounts.proposed})`,
    },
    {
      Metric: "Hallucination rate (validators OFF)",
      Value: pct(report.hallucinationRate.validatorsOff),
    },
    {
      Metric: "Hallucination rate (validators ON)",
      Value: pct(report.hallucinationRate.validatorsOn),
    },
  ]);
}
