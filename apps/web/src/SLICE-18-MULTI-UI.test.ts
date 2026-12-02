import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { Setup } from "@safemonth/core";
import type { PlanDraft, ReaderQuestion } from "@safemonth/ai";
import { MultiScreenshotCards } from "./components/MultiScreenshotCards";

const SETUP: Setup = {
  incomeSen: 400000,
  fixedCostsSen: 250000,
  bufferSen: 30000,
  startMonth: "2026-12",
};

function makeDraft(name: string, monthlyAmountSen: number): PlanDraft {
  return {
    values: {
      name,
      monthlyAmountSen,
      remainingInstalments: 3,
      firstDueMonth: "2026-12",
      totalAmountSen: monthlyAmountSen * 3,
      totalInstalments: 3,
      outstandingAmountSen: null,
    },
    sourceTexts: { name },
    confidence: {
      name: 1,
      monthlyAmount: 1,
      remainingInstalments: 1,
      firstDueMonth: 1,
      totalAmount: 1,
      totalInstalments: 1,
      outstandingAmount: 0,
    },
    flaggedFields: [],
    assumptions: {},
    arithmeticErrors: [],
  };
}

describe("Stage 3 MultiScreenshotCards UI", () => {
  it("MULTI-UI-01: renders per-image thumbnails, statuses, quota/privacy notice, active VOI question, and gated Confirm all", () => {
    const question: ReaderQuestion = {
      field: "monthlyAmount",
      prompt: "Please confirm the value for monthlyAmount (seen: RM500.00 vs RM900.00).",
      candidates: ["RM500.00", "RM900.00"],
    };

    const html = renderToStaticMarkup(
      createElement(MultiScreenshotCards, {
        setup: SETUP,
        existingPlans: [],
        items: [
          {
            id: "s1",
            label: "spaylater.png",
            imageUrl: "data:image/png;base64,IMG1",
            status: "done",
            draft: makeDraft("SPayLater", 9000),
          },
          {
            id: "s2",
            label: "atome.png",
            imageUrl: "data:image/png;base64,IMG2",
            status: "needs_question",
            question,
          },
          {
            id: "s3",
            label: "quota.png",
            imageUrl: "data:image/png;base64,IMG3",
            status: "failed",
            errorReason: "Daily AI limit reached (429) — enter manually or retry later.",
          },
          {
            id: "s4",
            label: "selfie.png",
            imageUrl: "data:image/png;base64,IMG4",
            status: "not_a_plan",
          },
        ],
        activeQuestion: {
          itemId: "s2",
          label: "atome.png",
          imageUrl: "data:image/png;base64,IMG2",
          question,
          voiImpactSen: 240000,
        },
        truncatedCount: 1,
        mode: "sample",
        onAnswerQuestion: () => {},
        onConfirmOne: () => {},
        onConfirmAll: () => {},
        onRemoveItem: () => {},
        onClearAll: () => {},
      }),
    );

    expect(html).toContain("spaylater.png");
    expect(html).toContain("data:image/png;base64,IMG1");
    expect(html).toContain("atome.png");
    expect(html).toContain("429");
    expect(html).toContain("not a plan");
    expect(html).toContain("Preview, nothing saved");
    expect(html).toContain("RM500.00");
    expect(html).toContain("1 extra");
    expect(html).toMatch(/disabled=""[^>]*>Confirm all/);
  });
});
