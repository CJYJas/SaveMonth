import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { runEvaluation } from "./run";

describe("SLICE-15 Step 4: Eval bake-off mode and ILMU usage summary", () => {
  it("BAKEOFF-01: bake-off separates ILMU and fallback results, checks parse + verifiers, tracks cost/latency/escalation, and labels mock/live", async () => {
    const report = await runEvaluation({
      mode: "mock",
      bakeOff: true,
      writeResults: false,
      quiet: true,
    });

    expect(report.mode).toBe("mock");
    expect(report.ilmuUsage).toMatchObject({
      totalCalls: expect.any(Number),
      ilmuCalls: expect.any(Number),
      fallbackCalls: expect.any(Number),
      escalatedCalls: expect.any(Number),
      totalInputTokens: expect.any(Number),
      totalOutputTokens: expect.any(Number),
      totalReasoningTokens: expect.any(Number),
      estimatedCostUsd: expect.any(Number),
      pricingEstimated: true,
      pricingAsOfDate: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
      fallbackRate: expect.any(Number),
      escalationRate: expect.any(Number),
    });

    expect(report.bakeOff).toBeDefined();
    expect(report.bakeOff?.mode).toBe("mock");
    const ilmuRows = report.bakeOff?.ilmuModels ?? [];
    const fallbackRows = report.bakeOff?.fallbackModels ?? [];

    expect(ilmuRows.length).toBeGreaterThanOrEqual(5);
    expect(fallbackRows.length).toBeGreaterThanOrEqual(1);

    // ILMU and fallback must never be mixed into the same array
    expect(ilmuRows.every((r) => r.provider === "ilmu")).toBe(true);
    expect(fallbackRows.every((r) => r.provider === "openrouter")).toBe(true);

    // Reader and transcribe never fall back
    expect(fallbackRows.some((r) => r.role === "reader")).toBe(false);

    for (const row of [...ilmuRows, ...fallbackRows]) {
      expect(row.fixturesTotal).toBeGreaterThan(0);
      expect(row.successRate).toBeGreaterThanOrEqual(0);
      expect(row.successRate).toBeLessThanOrEqual(1);
      expect(row.avgLatencyMs).toBeGreaterThanOrEqual(0);
      expect(row.pricingEstimated).toBe(true);
    }
  });

  it("BAKEOFF-02: eval/results.json records ilmuUsage and separate bakeOff tables with mode label", () => {
    const evalDir = path.resolve(__dirname, "..");
    const parsed = JSON.parse(
      readFileSync(path.join(evalDir, "results.json"), "utf8"),
    ) as {
      mode?: string;
      ilmuUsage?: { totalCalls?: number; pricingEstimated?: boolean };
      bakeOff?: {
        mode?: string;
        ilmuModels?: Array<{ provider: string }>;
        fallbackModels?: Array<{ provider: string }>;
      };
    };

    expect(["mock", "live"]).toContain(parsed.mode);
    expect(parsed.ilmuUsage?.pricingEstimated).toBe(true);
    expect(parsed.bakeOff?.mode).toBe(parsed.mode);
    expect(parsed.bakeOff?.ilmuModels?.length).toBeGreaterThan(0);
    expect(parsed.bakeOff?.fallbackModels?.length).toBeGreaterThan(0);
  });
});
