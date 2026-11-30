import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { buildSchedule, solvePurchase } from "@safemonth/core";
import {
  answerReaderQuestion,
  extractPlan,
  parseConstraints,
  runFixRedMonthAgent,
  runWhatIfAgent,
} from "@safemonth/ai";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { EvalSummarySlide } from "./components/EvalSummarySlide";
import {
  acceptFlaggedField,
  confirmPlanDraft,
  createConfirmState,
} from "./confirmState";
import { SAMPLE_EVAL_REPORT } from "./sample/sampleEvalReport";
import {
  createSampleRouting,
  SAMPLE_DEMO_PURCHASE_QUESTION,
  SAMPLE_FIXTURE_PLANS,
  SAMPLE_FIXTURE_SETUP,
  SAMPLE_PLAN_A_TEXT,
  SAMPLE_PLAN_B_TEXT,
} from "./sample/sampleFlow";

describe("SLICE-13 offline Sample mode end-to-end demo", () => {
  it("SLICE-13: full PRD demo runs offline with zero network calls and no auth", async () => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = (async () => {
      throw new Error("Network must not be called in Sample mode");
    }) as typeof fetch;

    try {
      // 1-2. Setup (Fixture F)
      const setup = SAMPLE_FIXTURE_SETUP;

      // 3. Extract Plan A (disagreement -> 1 VOI question -> confirm) & Plan B (flagged slash date -> accept -> confirm)
      const routingA = createSampleRouting("planA");
      const extA1 = await extractPlan({
        input: SAMPLE_PLAN_A_TEXT,
        setup,
        existingPlans: [],
        routing: routingA,
      });
      expect(extA1.status).toBe("question");
      if (extA1.status !== "question") return;
      expect(extA1.question.field).toBe("monthlyAmount");

      const extA2 = answerReaderQuestion(extA1.session, "RM600");
      expect(extA2.status).toBe("confirm");
      if (extA2.status !== "confirm") return;
      const confA = confirmPlanDraft(createConfirmState(extA2.draft), "A");
      expect(confA.ok).toBe(true);
      if (!confA.ok) return;

      const routingB = createSampleRouting("planB");
      const extB = await extractPlan({
        input: SAMPLE_PLAN_B_TEXT,
        setup,
        existingPlans: [confA.plan],
        routing: routingB,
      });
      expect(extB.status).toBe("confirm");
      if (extB.status !== "confirm") return;
      expect(extB.draft.flaggedFields).toContain("firstDueMonth");

      let stateB = createConfirmState(extB.draft);
      expect(confirmPlanDraft(stateB, "B").ok).toBe(false);
      stateB = acceptFlaggedField(stateB, "firstDueMonth", true);
      const confB = confirmPlanDraft(stateB, "B");
      expect(confB.ok).toBe(true);
      if (!confB.ok) return;

      const plans = [confA.plan, confB.plan];
      expect(plans).toEqual(SAMPLE_FIXTURE_PLANS);

      // 4. Baseline 12-month schedule (ENGINE-03)
      const baseline = buildSchedule(setup, plans);
      expect(baseline.months[1]?.status).toBe("amber");
      expect(baseline.months[3]?.status).toBe("green");

      // 5. What-If: RM3,000 laptop in March (ENGINE-04)
      const whatIf = await runWhatIfAgent({
        question: SAMPLE_DEMO_PURCHASE_QUESTION,
        setup,
        plans,
        routing: createSampleRouting("whatIf"),
      });
      expect(whatIf.schedule.months[3]).toMatchObject({
        month: "2027-03",
        netSen: -210000,
        status: "red",
      });

      // 6. Fix it: rejects ENGINE-06 & ENGINE-07, verifies ENGINE-05
      expect(whatIf.simulatedPurchase).toBeDefined();
      if (!whatIf.simulatedPurchase) return;
      const fixRes = await runFixRedMonthAgent({
        setup,
        plans,
        purchase: whatIf.simulatedPurchase,
        routing: createSampleRouting("fix"),
      });
      expect(fixRes.verifiedFixes[0]?.purchase).toMatchObject({
        method: "instalment",
        n: 6,
        month: "2027-03",
      });
      expect(fixRes.rejectedCandidates).toHaveLength(2);

      // 7. Constraint: "no new instalments, keep savings untouched" -> infeasible (SOLVE-02)
      const parsedConstraints = await parseConstraints({
        text: "no new instalments, keep savings untouched",
        setup,
        routing: createSampleRouting("constraints"),
      });
      const solveRes = solvePurchase(
        setup,
        plans,
        { name: "Laptop", amountSen: 300000 },
        parsedConstraints.constraints,
      );
      expect(solveRes.options).toEqual([]);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it("SLICE-13: renders EvalSummarySlide and ErrorBoundary cleanly", () => {
    const evalHtml = renderToStaticMarkup(
      createElement(EvalSummarySlide, { report: SAMPLE_EVAL_REPORT }),
    );
    expect(evalHtml).toContain("The model proposes. The code verifies.");
    expect(evalHtml).toContain("Verifier rejection rate");
    expect(evalHtml).toContain("Hallucination rate");

    const okBoundary = renderToStaticMarkup(
      createElement(
        ErrorBoundary,
        null,
        createElement("div", null, "Healthy content"),
      ),
    );
    expect(okBoundary).toContain("Healthy content");
  });
});
