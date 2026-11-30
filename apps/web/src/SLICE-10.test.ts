import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import samplePlans from "../../../data/sample-plans.json";
import { solvePurchase } from "@safemonth/core";
import { ConstraintSolverPanel } from "./components/ConstraintSolverPanel";

describe("SLICE-10 web ConstraintSolverPanel", () => {
  it("SLICE-10: renders constraint chips from parsed JSON, lists unparsed phrases, notes 0% assumption, and says plainly when infeasible", () => {
    const emptySolve = solvePurchase(
      samplePlans.setup,
      samplePlans.plans,
      { name: "Laptop", amountSen: 300000 },
      [{ type: "no_new_instalments" }],
    );

    const html = renderToStaticMarkup(
      createElement(ConstraintSolverPanel, {
        setup: samplePlans.setup,
        plans: samplePlans.plans,
        routing: null,
        mode: "sample",
        initialConstraints: [
          { type: "no_new_instalments" },
          { type: "protect_savings", amountSen: 20000 },
        ],
        initialNotUnderstood: ["vibe check my budget"],
        initialResult: emptySolve,
        onPreviewOption: () => {},
      }),
    );

    expect(html).toContain("Cash only (no new instalments)");
    expect(html).toContain("spare in affected months");
    expect(html).not.toContain("tracks your savings");
    expect(html).toContain("vibe check my budget");
    expect(html).toContain("Assumes 0% interest");
    expect(html).toContain("No feasible option");
  });
});
