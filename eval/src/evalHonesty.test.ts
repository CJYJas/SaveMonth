import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { runEvaluation } from "./run";

describe("Eval honesty (results.json and eval report labels)", () => {
  it("EVAL-HONESTY-01: eval/results.json prominently labels mode, runLabel, and synthetic/real datasetBreakdown", () => {
    const evalDir = path.resolve(__dirname, "..");
    const raw = readFileSync(path.join(evalDir, "results.json"), "utf8");
    const parsed = JSON.parse(raw) as {
      mode?: string;
      runLabel?: string;
      datasetSize?: number;
      datasetBreakdown?: { synthetic: number; real: number };
      agentBenchmarkMode?: string;
    };

    expect(["mock", "live"]).toContain(parsed.mode);
    expect(parsed.runLabel).toBeTypeOf("string");
    expect(parsed.runLabel?.toLowerCase()).toContain(parsed.mode ?? "");
    expect(parsed.datasetBreakdown).toEqual({
      synthetic: expect.any(Number),
      real: expect.any(Number),
    });
    expect(
      (parsed.datasetBreakdown?.synthetic ?? 0) +
        (parsed.datasetBreakdown?.real ?? 0),
    ).toBe(parsed.datasetSize);
    expect(["mock", "live"]).toContain(parsed.agentBenchmarkMode);
  });

  it("EVAL-HONESTY-02: runEvaluation in mock mode sets explicit mock labels and datasetBreakdown", async () => {
    const report = await runEvaluation({
      mode: "mock",
      writeResults: false,
      quiet: true,
    });

    expect(report.mode).toBe("mock");
    expect(report.runLabel.toLowerCase()).toContain("mock");
    expect(report.datasetBreakdown).toEqual({ synthetic: 30, real: 0 });
    expect(report.agentBenchmarkMode).toBe("mock");
  });
});
