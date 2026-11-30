import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { PlanDraft } from "@safemonth/ai";
import { ConfirmPlanCard } from "./components/ConfirmPlanCard";
import { PlanImportPanel } from "./components/PlanImportPanel";
import {
  acceptFlaggedField,
  canConfirmPlan,
  confirmPlanDraft,
  createConfirmState,
  updateConfirmField,
} from "./confirmState";

const FLAGGED_DRAFT: PlanDraft = {
  values: {
    name: "Phone BNPL",
    monthlyAmountSen: 50000,
    remainingInstalments: 6,
    firstDueMonth: "2026-04",
    totalAmountSen: null,
    totalInstalments: null,
    outstandingAmountSen: null,
  },
  sourceTexts: {
    name: "Phone BNPL",
    monthlyAmount: "RM500",
    remainingInstalments: "6",
    firstDueMonth: "03/04/2026",
  },
  confidence: {
    name: 1,
    monthlyAmount: 2 / 3,
    remainingInstalments: 1,
    firstDueMonth: 0.5,
    totalAmount: 0,
    totalInstalments: 0,
    outstandingAmount: 0,
  },
  flaggedFields: ["monthlyAmount", "firstDueMonth"],
  assumptions: {
    firstDueMonth: ["slash-date-assumed-dd-mm"],
  },
  arithmeticErrors: [],
};

const CLEAN_DRAFT: PlanDraft = {
  values: {
    name: "Phone BNPL",
    monthlyAmountSen: 50000,
    remainingInstalments: 6,
    firstDueMonth: "2026-12",
    totalAmountSen: null,
    totalInstalments: null,
    outstandingAmountSen: null,
  },
  sourceTexts: {
    name: "Phone BNPL",
    monthlyAmount: "RM500",
    remainingInstalments: "6",
    firstDueMonth: "2026-12",
  },
  confidence: {
    name: 1,
    monthlyAmount: 1,
    remainingInstalments: 1,
    firstDueMonth: 1,
    totalAmount: 0,
    totalInstalments: 0,
    outstandingAmount: 0,
  },
  flaggedFields: [],
  assumptions: {},
  arithmeticErrors: [],
};

describe("SLICE-07 confirm card & upload privacy", () => {
  it("SLICE-07: flagged plan cannot reach the engine until every flagged field is changed or explicitly accepted", () => {
    let state = createConfirmState(FLAGGED_DRAFT);
    expect(canConfirmPlan(state)).toBe(false);
    expect(confirmPlanDraft(state, "plan-1").ok).toBe(false);

    // Resolving only one of two flagged fields still blocks confirmation.
    state = acceptFlaggedField(state, "firstDueMonth", true);
    expect(canConfirmPlan(state)).toBe(false);
    expect(confirmPlanDraft(state, "plan-1").ok).toBe(false);

    // Changing the remaining flagged field resolves it and allows confirmation.
    state = updateConfirmField(state, "monthlyAmount", "RM600");
    expect(canConfirmPlan(state)).toBe(true);

    const confirmed = confirmPlanDraft(state, "plan-1");
    expect(confirmed).toEqual({
      ok: true,
      plan: {
        id: "plan-1",
        name: "Phone BNPL",
        monthlyAmountSen: 60000,
        remainingInstalments: 6,
        firstDueMonth: "2026-04",
      },
    });
  });

  it("SLICE-07: explicitly accepting all flagged fields also unlocks confirmation", () => {
    let state = createConfirmState(FLAGGED_DRAFT);
    state = acceptFlaggedField(state, "monthlyAmount", true);
    state = acceptFlaggedField(state, "firstDueMonth", true);
    expect(canConfirmPlan(state)).toBe(true);

    const confirmed = confirmPlanDraft(state, "plan-2");
    expect(confirmed.ok).toBe(true);
    if (!confirmed.ok) return;
    expect(confirmed.plan.monthlyAmountSen).toBe(50000);
  });

  it("SLICE-07: ConfirmPlanCard renders side-by-side original and extracted values, highlights flagged fields, and disables confirm button while unresolved", () => {
    const html = renderToStaticMarkup(
      createElement(ConfirmPlanCard, {
        draft: FLAGGED_DRAFT,
        originalText: "Phone BNPL RM500 x 6 due 03/04/2026",
        originalImageUrl: null,
        nextId: "plan-1",
        onConfirm: () => {},
        onCancelToManual: () => {},
      }),
    );

    expect(html).toContain("Original Input");
    expect(html).toContain("Extracted Values");
    expect(html).toContain("Phone BNPL RM500 x 6 due 03/04/2026");
    expect(html).toContain("Flagged");
    expect(html).toContain("slash-date-assumed-dd-mm");
    expect(html).toContain("disabled");
  });

  it("SLICE-07: clean draft at confidence 1.0 still renders confirm card for explicit user confirmation", () => {
    const state = createConfirmState(CLEAN_DRAFT);
    expect(canConfirmPlan(state)).toBe(true);

    const html = renderToStaticMarkup(
      createElement(ConfirmPlanCard, {
        draft: CLEAN_DRAFT,
        originalText: "Phone BNPL RM500 x 6 due 2026-12",
        originalImageUrl: null,
        nextId: "plan-1",
        onConfirm: () => {},
        onCancelToManual: () => {},
      }),
    );
    expect(html).toContain("Confirm &amp; Add Plan");
    expect(html).not.toContain("Flagged");
  });

  it("SLICE-07: PlanImportPanel displays the exact D13 privacy line at upload", () => {
    const html = renderToStaticMarkup(
      createElement(PlanImportPanel, {
        setup: null,
        existingPlans: [],
        routing: null,
        mode: "live",
        nextPlanId: "plan-1",
        onPlanConfirmed: () => {},
        onOpenManualForm: () => {},
      }),
    );

    expect(html).toContain(
      "We store your sign-in details. Plans and screenshots stay on your device; screenshots are sent to our AI provider to be read and are not saved by us.",
    );
  });
});
