import { describe, expect, it } from "vitest";
import { buildSchedule, type Setup } from "@safemonth/core";
import * as aiExports from "./index";
import { createMockProvider } from "./providers/mock";
import type { RoleRouting } from "./provider";

const FIXTURE_SETUP: Setup = {
  incomeSen: 400000,
  fixedCostsSen: 250000,
  bufferSen: 30000,
  startMonth: "2026-12",
};

function makeBatchRouting(mock: ReturnType<typeof createMockProvider>): RoleRouting {
  return {
    reader: { primary: mock },
    agent: { primary: mock },
    constraints: { primary: mock },
    fees: { primary: mock },
    drafter: { primary: mock },
  };
}

const batchApi = aiExports as unknown as {
  parseIntents: (req: {
    input: string;
    setup: Setup;
    routing: RoleRouting;
  }) => Promise<{
    items: aiExports.ParsedIntent[];
    plans: aiExports.ParsedIntent[];
    purchases: aiExports.ParsedIntent[];
    truncatedCount: number;
    needsBatchStartMonthConfirm: boolean;
    batchStartMonthPrompt: string | null;
    provenance?: { provider: string; model: string };
  }>;
  confirmBatchStartMonth: (
    plans: readonly aiExports.ParsedIntent[],
    startMonth: string,
  ) => aiExports.ParsedIntent[];
  canConfirmAllBatchPlans: (plans: readonly aiExports.ParsedIntent[]) => boolean;
  plansToPreviewPlans: (
    plans: readonly aiExports.ParsedIntent[],
  ) => import("@safemonth/core").Plan[];
};

describe("Stage 2 Batch Voice (parseIntents)", () => {
  it("BATCH-01: extracts 3 plans, defaults & flags startMonth with batch chip, and previews combined 12-month outflow", async () => {
    const text =
      "SPayLater RM90 left 3 months, Atome RM150 left 5 months, Grab RM80 left 2 months";
    const mock = createMockProvider({
      responses: [
        {
          text: JSON.stringify({
            items: [
              {
                kind: "plan",
                fields: {
                  name: { value: "SPayLater", sourceText: "SPayLater" },
                  monthlyAmount: { value: "RM90", sourceText: "RM90" },
                  remainingInstalments: { value: "3", sourceText: "3 months" },
                  firstDueMonth: { value: null, sourceText: "" },
                },
              },
              {
                kind: "plan",
                fields: {
                  name: { value: "Atome", sourceText: "Atome" },
                  monthlyAmount: { value: "RM150", sourceText: "RM150" },
                  remainingInstalments: { value: "5", sourceText: "5 months" },
                  firstDueMonth: { value: null, sourceText: "" },
                },
              },
              {
                kind: "plan",
                fields: {
                  name: { value: "Grab", sourceText: "Grab" },
                  monthlyAmount: { value: "RM80", sourceText: "RM80" },
                  remainingInstalments: { value: "2", sourceText: "2 months" },
                  firstDueMonth: { value: null, sourceText: "" },
                },
              },
            ],
          }),
        },
      ],
    });

    const res = await batchApi.parseIntents({
      input: text,
      setup: FIXTURE_SETUP,
      routing: makeBatchRouting(mock),
    });

    expect(res.items).toHaveLength(3);
    expect(res.plans).toHaveLength(3);
    expect(res.purchases).toHaveLength(0);
    expect(res.plans[0]?.fields.monthlyAmountSen.value).toBe(9000);
    expect(res.plans[0]?.fields.remainingInstalments.value).toBe(3);
    expect(res.plans[1]?.fields.monthlyAmountSen.value).toBe(15000);
    expect(res.plans[1]?.fields.remainingInstalments.value).toBe(5);
    expect(res.plans[2]?.fields.monthlyAmountSen.value).toBe(8000);
    expect(res.plans[2]?.fields.remainingInstalments.value).toBe(2);

    // Defaulted startMonth is 2026-12 and flagged across all 3 plans
    expect(res.plans.every((p) => p.fields.firstDueMonth.value === "2026-12")).toBe(
      true,
    );
    expect(res.plans.every((p) => p.fields.firstDueMonth.flagged === true)).toBe(
      true,
    );
    expect(res.needsBatchStartMonthConfirm).toBe(true);
    expect(res.batchStartMonthPrompt).toBe("Do all of these start this month?");
    expect(batchApi.canConfirmAllBatchPlans(res.plans)).toBe(false);

    // Combined preview matches BATCH-01 monthly outflows
    const previewPlans = batchApi.plansToPreviewPlans(res.plans);
    const schedule = buildSchedule(FIXTURE_SETUP, previewPlans);
    const byMonth = Object.fromEntries(
      schedule.months.map((m) => [m.month, m.plansOutflowSen]),
    );
    expect(byMonth["2026-12"]).toBe(32000);
    expect(byMonth["2027-01"]).toBe(32000);
    expect(byMonth["2027-02"]).toBe(24000);
    expect(byMonth["2027-03"]).toBe(15000);
    expect(byMonth["2027-04"]).toBe(15000);
    expect(byMonth["2027-05"]).toBe(0);

    // Confirming batch start month clears flags so Confirm all becomes enabled
    const confirmedBatch = batchApi.confirmBatchStartMonth(res.plans, "2026-12");
    expect(batchApi.canConfirmAllBatchPlans(confirmedBatch)).toBe(true);
  });

  it("BATCH-02: parses Malay batch voice input into two plans", async () => {
    const text = "SPayLater RM90 tinggal 3 bulan, Atome RM150 lagi 5 bulan";
    const mock = createMockProvider({
      responses: [
        {
          text: JSON.stringify({
            items: [
              {
                kind: "plan",
                fields: {
                  name: { value: "SPayLater", sourceText: "SPayLater" },
                  monthlyAmount: { value: "RM90", sourceText: "RM90" },
                  remainingInstalments: { value: "3", sourceText: "3 bulan" },
                  firstDueMonth: { value: null, sourceText: "" },
                },
              },
              {
                kind: "plan",
                fields: {
                  name: { value: "Atome", sourceText: "Atome" },
                  monthlyAmount: { value: "RM150", sourceText: "RM150" },
                  remainingInstalments: { value: "5", sourceText: "5 bulan" },
                  firstDueMonth: { value: null, sourceText: "" },
                },
              },
            ],
          }),
        },
      ],
    });

    const res = await batchApi.parseIntents({
      input: text,
      setup: FIXTURE_SETUP,
      routing: makeBatchRouting(mock),
    });

    expect(res.plans).toHaveLength(2);
    expect(res.plans[0]?.fields.monthlyAmountSen.value).toBe(9000);
    expect(res.plans[0]?.fields.remainingInstalments.value).toBe(3);
    expect(res.plans[1]?.fields.monthlyAmountSen.value).toBe(15000);
    expect(res.plans[1]?.fields.remainingInstalments.value).toBe(5);
  });

  it("BATCH-03: keeps one plan and one purchase separate in a mixed sentence", async () => {
    const text =
      "SPayLater RM90 left 3 months and I want to buy a RM3,000 laptop in March";
    const mock = createMockProvider({
      responses: [
        {
          text: JSON.stringify({
            items: [
              {
                kind: "plan",
                fields: {
                  name: { value: "SPayLater", sourceText: "SPayLater" },
                  monthlyAmount: { value: "RM90", sourceText: "RM90" },
                  remainingInstalments: { value: "3", sourceText: "3 months" },
                  firstDueMonth: { value: null, sourceText: "" },
                },
              },
              {
                kind: "purchase",
                fields: {
                  name: { value: "laptop", sourceText: "laptop" },
                  amount: { value: "RM3,000", sourceText: "RM3,000" },
                  method: { value: "cash", sourceText: "buy" },
                  month: { value: "March", sourceText: "March" },
                },
              },
            ],
          }),
        },
      ],
    });

    const res = await batchApi.parseIntents({
      input: text,
      setup: FIXTURE_SETUP,
      routing: makeBatchRouting(mock),
    });

    expect(res.plans).toHaveLength(1);
    expect(res.purchases).toHaveLength(1);
    expect(res.plans[0]?.fields.name.value).toBe("SPayLater");
    expect(res.purchases[0]?.fields.amountSen.value).toBe(300000);
  });

  it("BATCH-04: caps items at 6 and reports truncatedCount when > 6 items are spoken", async () => {
    const names = ["P1", "P2", "P3", "P4", "P5", "P6", "P7", "P8"];
    const text = names.map((n) => `${n} RM50 left 2 months`).join(", ");
    const mock = createMockProvider({
      responses: [
        {
          text: JSON.stringify({
            items: names.map((n) => ({
              kind: "plan",
              fields: {
                name: { value: n, sourceText: n },
                monthlyAmount: { value: "RM50", sourceText: "RM50" },
                remainingInstalments: { value: "2", sourceText: "2 months" },
                firstDueMonth: { value: null, sourceText: "" },
              },
            })),
          }),
        },
      ],
    });

    const res = await batchApi.parseIntents({
      input: text,
      setup: FIXTURE_SETUP,
      routing: makeBatchRouting(mock),
    });

    expect(res.items).toHaveLength(6);
    expect(res.plans).toHaveLength(6);
    expect(res.truncatedCount).toBe(2);
  });

  it("BATCH-05: gibberish produces zero cards and zero invented fields", async () => {
    const text = "blargle zorp xyz";
    const mock = createMockProvider({
      responses: [
        {
          text: JSON.stringify({
            items: [
              {
                kind: "unclear",
                fields: {
                  name: { value: "Fake", sourceText: "Fake" },
                  monthlyAmount: { value: "100", sourceText: "100" },
                },
              },
            ],
          }),
        },
      ],
    });

    const res = await batchApi.parseIntents({
      input: text,
      setup: FIXTURE_SETUP,
      routing: makeBatchRouting(mock),
    });

    expect(res.items).toEqual([]);
    expect(res.plans).toEqual([]);
    expect(res.purchases).toEqual([]);
    expect(res.truncatedCount).toBe(0);
  });
});

