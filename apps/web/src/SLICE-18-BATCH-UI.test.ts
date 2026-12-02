import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { buildSchedule, type Setup } from "@safemonth/core";
import type { ParsedIntent } from "@safemonth/ai";

const SETUP: Setup = {
  incomeSen: 400000,
  fixedCostsSen: 250000,
  bufferSen: 30000,
  startMonth: "2026-12",
};

function makeBatchPlan(
  name: string,
  monthlyAmountSen: number,
  remainingInstalments: number,
  flaggedStart = true,
): ParsedIntent {
  return {
    kind: "plan",
    fields: {
      name: { value: name, sourceText: name },
      amountSen: { value: null, sourceText: "" },
      method: { value: null, sourceText: "" },
      n: { value: null, sourceText: "" },
      month: { value: null, sourceText: "" },
      totalInterestSen: { value: null, sourceText: "" },
      monthlyAmountSen: { value: monthlyAmountSen, sourceText: name },
      remainingInstalments: { value: remainingInstalments, sourceText: name },
      firstDueMonth: {
        value: "2026-12",
        sourceText: flaggedStart ? "" : "2026-12",
        ...(flaggedStart
          ? {
              flagged: true,
              assumption: "Defaulted start month to current schedule start month (2026-12)",
            }
          : {}),
      },
    },
    missing: flaggedStart ? ["firstDueMonth"] : [],
    assumptions: flaggedStart
      ? ["firstDueMonth: Defaulted start month to 2026-12"]
      : [],
  };
}

describe("Stage 2 BatchPlanCards UI", () => {
  it("BATCH-UI-01: disables Confirm all while any card has flagged fields, renders batch start chip and truncation notice, and unlocks once cleared", async () => {
    const mod = (await import("./components/BatchPlanCards" as string)) as {
      BatchPlanCards: React.ComponentType<Record<string, unknown>>;
    };

    const flaggedPlans = [
      makeBatchPlan("SPayLater", 9000, 3, true),
      makeBatchPlan("Atome", 15000, 5, true),
      makeBatchPlan("Grab", 8000, 2, true),
    ];

    const flaggedHtml = renderToStaticMarkup(
      createElement(mod.BatchPlanCards, {
        setup: SETUP,
        existingPlans: [],
        batchPlans: flaggedPlans,
        truncatedCount: 2,
        mode: "sample",
        onConfirmBatchStartMonth: () => {},
        onConfirmOne: () => {},
        onConfirmAll: () => {},
        onRemoveCard: () => {},
      }),
    );

    expect(flaggedHtml).toContain("SPayLater");
    expect(flaggedHtml).toContain("Atome");
    expect(flaggedHtml).toContain("Grab");
    expect(flaggedHtml).toContain("Do all of these start this month?");
    expect(flaggedHtml).toContain("Preview, nothing saved");
    expect(flaggedHtml).toContain("2 extra");
    expect(flaggedHtml).toMatch(/disabled=""[^>]*>Confirm all/);

    const resolvedPlans = [
      makeBatchPlan("SPayLater", 9000, 3, false),
      makeBatchPlan("Atome", 15000, 5, false),
    ];
    const readyHtml = renderToStaticMarkup(
      createElement(mod.BatchPlanCards, {
        setup: SETUP,
        existingPlans: [],
        batchPlans: resolvedPlans,
        truncatedCount: 0,
        mode: "sample",
        onConfirmBatchStartMonth: () => {},
        onConfirmOne: () => {},
        onConfirmAll: () => {},
        onRemoveCard: () => {},
      }),
    );

    const baseline = buildSchedule(SETUP, []);
    expect(baseline.months).toHaveLength(12);
    expect(readyHtml).not.toMatch(/disabled=""[^>]*>Confirm all/);
  });
});

