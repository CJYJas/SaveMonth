import { describe, expect, it } from "vitest";
import samplePlans from "../../../data/sample-plans.json";
import { buildSchedule, type Plan, type Setup } from "@safemonth/core";
import { runWhatIfAgent } from "./agent";
import { createMockProvider } from "./providers/mock";
import type { RoleRouting } from "./provider";
import { verifyExplanationGrounding } from "./validators/grounding";

const FIXTURE_SETUP: Setup = samplePlans.setup;
const FIXTURE_PLANS: Plan[] = samplePlans.plans;

function makeRouting(mock: ReturnType<typeof createMockProvider>): RoleRouting {
  return {
    reader: { primary: mock, fallback: mock },
    agent: { primary: mock, fallback: mock },
    constraints: { primary: mock, fallback: mock },
    fees: { primary: mock, fallback: mock },
    drafter: { primary: mock, fallback: mock },
  };
}

describe("SLICE-08 number grounding", () => {
  it("SLICE-08: accepts grounded RM figures and months and rejects ungrounded ones", () => {
    const schedule = buildSchedule(FIXTURE_SETUP, FIXTURE_PLANS, {
      name: "Laptop",
      amountSen: 300000,
      month: "2027-03",
      method: "cash",
    });

    const ok = verifyExplanationGrounding(
      "Buying the RM3,000 laptop in March (2027-03) drops your net to -RM 2,100.00 (red).",
      schedule,
      [300000],
    );
    expect(ok).toEqual({ ok: true, mismatches: [] });

    const badAmount = verifyExplanationGrounding(
      "Your March balance becomes -RM1,500.00.",
      schedule,
      [300000],
    );
    expect(badAmount.ok).toBe(false);
    expect(badAmount.mismatches.length).toBeGreaterThan(0);

    const badMonth = verifyExplanationGrounding(
      "This makes 2028-05 red.",
      schedule,
      [300000],
    );
    expect(badMonth.ok).toBe(false);
  });
});

describe("SLICE-08 what-if agent", () => {
  it("SLICE-08 / ENGINE-04: 'Can I buy a RM3,000 laptop in March?' on fixture F yields ENGINE-04 numbers", async () => {
    const mock = createMockProvider({
      responses: [
        {
          toolCalls: [
            {
              id: "call-1",
              name: "simulate_purchase",
              arguments: {
                name: "Laptop",
                amountSen: 300000,
                month: "2027-03",
                method: "cash",
              },
            },
          ],
        },
        {
          text: "No: a RM3,000.00 cash purchase in 2027-03 leaves March at -RM2,100.00 (red).",
        },
      ],
    });

    const result = await runWhatIfAgent({
      question: "Can I buy a RM3,000 laptop in March?",
      setup: FIXTURE_SETUP,
      plans: FIXTURE_PLANS,
      routing: makeRouting(mock),
    });

    expect(result.schedule.months[3]).toMatchObject({
      month: "2027-03",
      outflowSen: 610000,
      netSen: -210000,
      status: "red",
    });
    expect(result.schedule.totalCostSen).toBe(680000);
    expect(result.usedFallbackTemplate).toBe(false);
    expect(result.rejectedAttempts).toBe(0);
    expect(result.explanation).toContain("-RM2,100.00");
  });

  it("SLICE-08: mock model stating a wrong figure is rejected, regenerated once, then falls back to template if still wrong", async () => {
    let sawMismatchFeedback = false;
    const mockRetrySucceeds = createMockProvider({
      handler: async (req, idx) => {
        if (idx === 0) {
          return {
            toolCalls: [
              {
                id: "c1",
                name: "simulate_purchase",
                arguments: {
                  name: "Laptop",
                  amountSen: 300000,
                  month: "2027-03",
                  method: "cash",
                },
              },
            ],
          };
        }
        if (idx === 1) {
          return {
            text: "You will have -RM999.00 left in 2027-03.",
          };
        }
        const lastMsg = req.messages[req.messages.length - 1];
        if (
          lastMsg &&
          typeof lastMsg.content === "string" &&
          lastMsg.content.includes("RM999")
        ) {
          sawMismatchFeedback = true;
        }
        return {
          text: "Buying in 2027-03 leaves -RM2,100.00 (red).",
        };
      },
    });

    const recovered = await runWhatIfAgent({
      question: "Can I buy a RM3,000 laptop in March?",
      setup: FIXTURE_SETUP,
      plans: FIXTURE_PLANS,
      routing: makeRouting(mockRetrySucceeds),
    });
    expect(sawMismatchFeedback).toBe(true);
    expect(recovered.rejectedAttempts).toBe(1);
    expect(recovered.usedFallbackTemplate).toBe(false);
    expect(recovered.explanation).toContain("-RM2,100.00");

    // Twice wrong -> deterministic template fallback
    const mockAlwaysWrong = createMockProvider({
      responses: [
        {
          toolCalls: [
            {
              id: "c1",
              name: "simulate_purchase",
              arguments: {
                name: "Laptop",
                amountSen: 300000,
                month: "2027-03",
                method: "cash",
              },
            },
          ],
        },
        { text: "Net is RM1,234.00 in 2027-03." },
        { text: "Still RM5,555.00 in 2027-03." },
      ],
    });

    const fallback = await runWhatIfAgent({
      question: "Can I buy a RM3,000 laptop in March?",
      setup: FIXTURE_SETUP,
      plans: FIXTURE_PLANS,
      routing: makeRouting(mockAlwaysWrong),
    });
    expect(fallback.rejectedAttempts).toBe(2);
    expect(fallback.usedFallbackTemplate).toBe(true);
    expect(fallback.explanation).toContain("2027-03");
    expect(fallback.explanation).toContain("-RM 2,100.00");
  });

  it("SLICE-08: enforces max 8 tool calls per run", async () => {
    const infiniteToolMock = createMockProvider({
      handler: async (_req, idx) => ({
        toolCalls: [
          {
            id: `call-${idx}`,
            name: "get_schedule",
            arguments: {},
          },
        ],
      }),
    });

    const res = await runWhatIfAgent({
      question: "Check my schedule",
      setup: FIXTURE_SETUP,
      plans: FIXTURE_PLANS,
      routing: makeRouting(infiniteToolMock),
    });

    expect(res.toolCallCount).toBeLessThanOrEqual(8);
    expect(res.usedFallbackTemplate).toBe(true);
  });
});
