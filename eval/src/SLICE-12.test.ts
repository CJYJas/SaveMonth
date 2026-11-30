import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  computeAccuracyByCondition,
  computeCalibrationTable,
  computeRiskCoverage,
  type FieldObservation,
} from "./metrics";
import { runEvaluation } from "./run";

describe("SLICE-12 eval dataset & metrics", () => {
  it("SLICE-12: labels.json has >= 30 synthetic labelled screenshots covering all 5 conditions", () => {
    const evalDir = path.resolve(__dirname, "..");
    const labelsRaw = readFileSync(path.join(evalDir, "labels.json"), "utf8");
    const labels = JSON.parse(labelsRaw) as Array<{
      id: string;
      imagePath: string;
      synthetic: boolean;
      condition: string;
    }>;

    expect(labels.length).toBeGreaterThanOrEqual(30);
    expect(labels.every((item) => item.synthetic === true)).toBe(true);

    const conditions = new Set(labels.map((item) => item.condition));
    expect(conditions).toEqual(
      new Set(["clean", "blurry", "cropped", "Malay", "mixed"]),
    );

    for (const item of labels) {
      expect(existsSync(path.join(evalDir, item.imagePath))).toBe(true);
    }
  });

  it("SLICE-12: computes accuracy per condition, calibration, and risk-coverage accurately", () => {
    const observations: FieldObservation[] = [
      { condition: "clean", confidence: 1.0, correct: true },
      { condition: "clean", confidence: 1.0, correct: true },
      { condition: "blurry", confidence: 2 / 3, correct: true },
      { condition: "blurry", confidence: 1 / 3, correct: false },
    ];

    const byCond = computeAccuracyByCondition(observations);
    expect(byCond.find((c) => c.condition === "clean")?.accuracy).toBe(1);
    expect(byCond.find((c) => c.condition === "blurry")?.accuracy).toBe(0.5);

    const calibration = computeCalibrationTable(observations);
    expect(
      calibration.find((b) => b.bucket === "0.80-1.00")?.actualAccuracy,
    ).toBe(1);
    expect(
      calibration.find((b) => b.bucket === "0.50-0.79")?.actualAccuracy,
    ).toBe(1);
    expect(
      calibration.find((b) => b.bucket === "0.00-0.49")?.actualAccuracy,
    ).toBe(0);

    const rc = computeRiskCoverage(observations, [0.5, 0.8]);
    expect(rc.find((r) => r.threshold === 0.5)).toEqual({
      threshold: 0.5,
      coverage: 0.75,
      accuracy: 1,
      coveredCount: 3,
    });
    expect(rc.find((r) => r.threshold === 0.8)).toEqual({
      threshold: 0.8,
      coverage: 0.5,
      accuracy: 1,
      coveredCount: 2,
    });
  });

  it("SLICE-12: runEvaluation computes all 5 required report sections in mock mode", async () => {
    const report = await runEvaluation({
      mode: "mock",
      writeResults: false,
      quiet: true,
    });

    expect(report.datasetSize).toBeGreaterThanOrEqual(30);
    expect(report.accuracyPerCondition).toHaveLength(5);
    expect(report.calibration.length).toBeGreaterThanOrEqual(3);
    expect(report.riskCoverage.length).toBeGreaterThanOrEqual(2);
    expect(report.verifierRejectionRate).toBeGreaterThan(0);
    expect(report.hallucinationRate.validatorsOff).toBeGreaterThan(
      report.hallucinationRate.validatorsOn,
    );
    expect(report.hallucinationRate.validatorsOn).toBe(0);
  });
});
