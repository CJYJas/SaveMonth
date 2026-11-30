import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import samplePlans from "../../../data/sample-plans.json";
import { buildSchedule } from "@safemonth/core";
import type { FixRedMonthResult } from "@safemonth/ai";
import { FixTraceView } from "./components/FixTraceView";

describe("SLICE-09 web FixTraceView", () => {
  it("SLICE-09: renders verified fix and rejected candidates with reasons", () => {
    const verifiedSchedule = buildSchedule(
      samplePlans.setup,
      samplePlans.plans,
      {
        name: "Laptop",
        amountSen: 300000,
        month: "2027-03",
        method: "instalment",
        n: 6,
        totalInterestSen: 0,
      },
    );
    const rejectedMoveSchedule = buildSchedule(
      samplePlans.setup,
      samplePlans.plans,
      {
        name: "Laptop",
        amountSen: 300000,
        month: "2027-04",
        method: "cash",
      },
    );

    const fixResult: FixRedMonthResult = {
      explanation: "6-month instalment from 2027-03 removes the red month.",
      verifiedFixes: [
        {
          id: "fix-1",
          label: "Laptop (instalment n=6 from 2027-03)",
          purchase: {
            name: "Laptop",
            amountSen: 300000,
            month: "2027-03",
            method: "instalment",
            n: 6,
            totalInterestSen: 0,
          },
          plans: samplePlans.plans,
          schedule: verifiedSchedule,
        },
      ],
      rejectedCandidates: [
        {
          label: "Move Laptop to 2027-04 (cash)",
          reason: "Moves red month to 2027-04 (net -RM 1,500.00)",
          schedule: rejectedMoveSchedule,
        },
      ],
      toolCallCount: 2,
      usedFallbackTemplate: false,
      rejectedAttempts: 0,
      groundingMismatches: [],
    };

    const html = renderToStaticMarkup(
      createElement(FixTraceView, {
        result: fixResult,
        onPreviewFix: () => {},
      }),
    );

    expect(html).toContain("Reasoning Trace");
    expect(html).toContain("Verified Fixes");
    expect(html).toContain("Laptop (instalment n=6 from 2027-03)");
    expect(html).toContain("Rejected Candidates");
    expect(html).toContain("Move Laptop to 2027-04 (cash)");
    expect(html).toContain("Moves red month to 2027-04 (net -RM 1,500.00)");
  });
});
