import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { EvalSummarySlide } from "./components/EvalSummarySlide";
import { SAMPLE_EVAL_REPORT, type EvalReportSnapshot } from "./sample/sampleEvalReport";

describe("Eval honesty (EvalSummarySlide mock vs live labelling)", () => {
  it("EVAL-HONESTY-03: EvalSummarySlide prominently labels mock runs and simulated provider status", () => {
    const html = renderToStaticMarkup(
      createElement(EvalSummarySlide, { report: SAMPLE_EVAL_REPORT }),
    );

    expect(html).toContain("MOCK RUN");
    expect(html).toContain("mock");
    expect(html).not.toContain("LIVE RUN");
    expect(html).toContain("30 synthetic");
    expect(html).toContain("0 real");
  });

  it("EVAL-HONESTY-04: EvalSummarySlide prominently labels live runs and real screenshot counts", () => {
    const liveReport: EvalReportSnapshot = {
      ...SAMPLE_EVAL_REPORT,
      mode: "live",
      runLabel: "LIVE — real OpenRouter model inference",
      datasetSize: 35,
      datasetBreakdown: { synthetic: 30, real: 5 },
      agentBenchmarkMode: "mock",
    };

    const html = renderToStaticMarkup(
      createElement(EvalSummarySlide, { report: liveReport }),
    );

    expect(html).toContain("LIVE RUN");
    expect(html).toContain("live");
    expect(html).not.toContain("MOCK RUN");
    expect(html).toContain("30 synthetic");
    expect(html).toContain("5 real");
  });

  it("BAKEOFF-03: EvalSummarySlide displays ILMU usage summary and keeps ILMU vs fallback bake-off tables separate", () => {
    const html = renderToStaticMarkup(
      createElement(EvalSummarySlide, { report: SAMPLE_EVAL_REPORT }),
    );

    expect(html).toContain("ILMU Usage Summary");
    expect(html).toContain("Fallback rate");
    expect(html).toContain("estimated");
    expect(html).toContain("Bake-Off: ILMU Models");
    expect(html).toContain("Bake-Off: OpenRouter Fallback (Separate)");
  });
});
