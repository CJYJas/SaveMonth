import { describe, expect, it } from "vitest";
import type { Setup } from "@safemonth/core";
import {
  extractPlan,
  hasExtractedCoreValues,
  READER_JSON_SCHEMA,
  READER_SYSTEM_PROMPT,
} from "./index";
import { createMockProvider } from "./providers/mock";
import type { RoleRouting } from "./provider";

const FIXTURE_SETUP: Setup = {
  startMonth: "2026-12",
  incomeSen: 400000,
  fixedCostsSen: 250000,
  bufferSen: 50000,
};

function makeReaderRouting(mock: ReturnType<typeof createMockProvider>): RoleRouting {
  return {
    reader: { primary: mock },
    agent: { primary: mock },
    constraints: { primary: mock },
    fees: { primary: mock },
    drafter: { primary: mock },
  };
}

describe("Reader partial natural-language extraction", () => {
  it("documents partial EN/BM/Manglish extraction without hallucinating unmentioned fields", () => {
    expect(READER_SYSTEM_PROMPT).toContain("Bahasa Melayu");
    expect(READER_SYSTEM_PROMPT).toContain("Manglish");
    expect(READER_SYSTEM_PROMPT).toContain("Never invent");
    const planProps = (
      READER_JSON_SCHEMA as {
        properties: { plans: { items: { properties: Record<string, unknown> } } };
      }
    ).properties.plans.items.properties;
    expect(planProps).toHaveProperty("provider");
  });

  it("preserves partialDraft when >2 required fields are missing instead of discarding extracted values", async () => {
    const sample = JSON.stringify({
      plans: [
        {
          name: { value: "Laptop", sourceText: "laptop" },
          monthlyAmount: { value: null, sourceText: "" },
          remainingInstalments: { value: null, sourceText: "" },
          firstDueMonth: { value: null, sourceText: "" },
          provider: { value: null, sourceText: "" },
          totalAmount: { value: "4000", sourceText: "4000 ringgit" },
          totalInstalments: { value: "1 year", sourceText: "1 year" },
        },
      ],
    });

    const mock = createMockProvider({
      responses: [{ text: sample }, { text: sample }, { text: sample }],
    });

    const res = await extractPlan({
      input: "4000 ringgit laptop with monthly instalments for 1 year",
      setup: FIXTURE_SETUP,
      existingPlans: [],
      routing: makeReaderRouting(mock),
    });

    expect(res.status).toBe("manual_form");
    if (res.status !== "manual_form") return;
    expect(res.reason).toBe("too_many_missing_fields");
    expect(res.partialDraft).toBeDefined();
    expect(res.partialDraft?.values).toEqual({
      name: "Laptop",
      monthlyAmountSen: null,
      remainingInstalments: null,
      firstDueMonth: null,
      totalAmountSen: 400000,
      totalInstalments: 12,
      outstandingAmountSen: null,
      provider: null,
    });
    expect(hasExtractedCoreValues(res.partialDraft!.values)).toBe(true);
  });

  it("extracts natural tenure units and explicit provider without inventing dates", async () => {
    const sample = JSON.stringify({
      plans: [
        {
          name: { value: "iPhone 15", sourceText: "iPhone 15" },
          monthlyAmount: { value: "RM250", sourceText: "RM250" },
          remainingInstalments: { value: "6 bulan", sourceText: "6 bulan" },
          firstDueMonth: { value: null, sourceText: "" },
          provider: { value: "SPayLater", sourceText: "SPayLater" },
        },
      ],
    });

    const mock = createMockProvider({
      responses: [{ text: sample }, { text: sample }, { text: sample }],
    });

    const res = await extractPlan({
      input: "beli iPhone 15 RM250 sebulan 6 bulan pakai SPayLater",
      setup: FIXTURE_SETUP,
      existingPlans: [],
      routing: makeReaderRouting(mock),
    });

    expect(res.status).toBe("question");
    if (res.status !== "question") return;
    expect(res.question.candidates).toEqual([]);
    expect(res.session.draft.values.name).toBe("iPhone 15");
    expect(res.session.draft.values.monthlyAmountSen).toBe(25000);
    expect(res.session.draft.values.remainingInstalments).toBe(6);
    expect(res.session.draft.values.provider).toBe("SPayLater");
    expect(res.session.draft.values.firstDueMonth).toBeNull();
  });
});
