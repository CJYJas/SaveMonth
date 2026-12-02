import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { ExtractPlanResult, PlanDraft } from "@safemonth/ai";
import { PlanForm } from "./components/PlanForm";
import {
  PARTIAL_PREFILL_INFO_LINE,
  resolveImportOutcome,
} from "./components/PlanImportPanel";

function makePartialDraft(): PlanDraft {
  return {
    values: {
      name: "Laptop",
      monthlyAmountSen: null,
      remainingInstalments: null,
      firstDueMonth: null,
      totalAmountSen: 400000,
      totalInstalments: 12,
      outstandingAmountSen: null,
      provider: null,
    },
    sourceTexts: {
      name: "laptop",
      totalAmount: "4000 ringgit",
      totalInstalments: "1 year",
    },
    confidence: {
      name: 1,
      monthlyAmount: 0,
      remainingInstalments: 0,
      firstDueMonth: 0,
      totalAmount: 1,
      totalInstalments: 1,
      outstandingAmount: 0,
    },
    flaggedFields: [],
    assumptions: {},
    arithmeticErrors: [],
  };
}

describe("Reader partial pre-fill & PlanForm highlighting", () => {
  it("routes partial manual_form and unmentioned question outcomes to prefill instead of red error", () => {
    const partialDraft = makePartialDraft();

    const fromManual: ExtractPlanResult = {
      status: "manual_form",
      reason: "too_many_missing_fields",
      partialDraft,
    };
    expect(resolveImportOutcome(fromManual)).toEqual({
      kind: "prefill",
      draft: partialDraft,
      notice: PARTIAL_PREFILL_INFO_LINE,
    });

    const fromEmptyCandidatesQuestion: ExtractPlanResult = {
      status: "question",
      question: {
        field: "firstDueMonth",
        prompt: "Please confirm the value for firstDueMonth.",
        candidates: [],
      },
      session: {
        setup: {
          startMonth: "2026-12",
          incomeSen: 400000,
          fixedCostsSen: 250000,
          bufferSen: 50000,
        },
        existingPlans: [],
        draft: partialDraft,
        candidatesByField: {
          name: ["Laptop"],
          monthlyAmount: [],
          remainingInstalments: [],
          firstDueMonth: [],
          totalAmount: [400000],
          totalInstalments: [12],
          outstandingAmount: [],
        },
        userResolvedFields: new Set(),
        questionsAsked: 1,
        askedVoiQuestion: false,
      },
    };
    expect(resolveImportOutcome(fromEmptyCandidatesQuestion)).toEqual({
      kind: "prefill",
      draft: partialDraft,
      notice: PARTIAL_PREFILL_INFO_LINE,
    });

    const pureFailure: ExtractPlanResult = {
      status: "manual_form",
      reason: "parse_failed",
    };
    expect(resolveImportOutcome(pureFailure).kind).toBe("error");
  });

  it("pre-fills extracted values into PlanForm, renders info banner, and highlights empty required inputs", () => {
    const draft = makePartialDraft();
    const html = renderToStaticMarkup(
      createElement(PlanForm, {
        plans: [],
        onAddPlan: () => {},
        onRemovePlan: () => {},
        prefill: {
          seq: 1,
          draft,
          notice: PARTIAL_PREFILL_INFO_LINE,
        },
      }),
    );

    expect(html).toContain(PARTIAL_PREFILL_INFO_LINE);
    expect(html).toContain("Detected total amount: RM 4,000.00");
    expect(html).toContain('value="Laptop"');
    expect(html).toContain('value="12"');
    expect(html).toContain('id="plan-monthly"');
    expect(html).toContain('id="plan-due"');
    // Monthly amount and First due month remain empty & highlighted; Name and Remaining instalments are filled
    expect(html.match(/data-missing-required="true"/g)?.length).toBe(2);
    expect(html.match(/Missing — required/g)?.length).toBe(2);
  });
});
