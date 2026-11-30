import { describe, expect, it } from "vitest";
import samplePlans from "../../../data/sample-plans.json";
import type { Plan, Setup } from "@safemonth/core";
import { runFixRedMonthAgent } from "./agent";
import { parseConstraints } from "./constraints";
import type { RoleRouting } from "./provider";
import { createMockProvider } from "./providers/mock";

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

describe("SLICE-10 constraint parser & agent solve tool", () => {
  it("SLICE-10: parses constraints via core normaliser and lists unparsed or invalid phrases without dropping them", async () => {
    const mock = createMockProvider({
      responses: [
        {
          text: JSON.stringify({
            constraints: [
              {
                type: "no_new_instalments",
                sourceText: "no new instalments",
              },
              {
                type: "protect_savings",
                sourceText: "keep RM200 spare",
                amountText: "RM200",
              },
              {
                type: "max_outflow_in_month",
                sourceText: "keep March under RM3,400",
                monthText: "March",
                amountText: "RM3,400",
              },
              {
                type: "max_outflow_in_month",
                sourceText: "keep Dec 2028 under RM3,000",
                monthText: "Dec 2028",
                amountText: "RM3,000",
              },
              {
                type: "protect_savings",
                sourceText: "keep 1.200,00 spare",
                amountText: "1.200,00",
              },
            ],
            unparsed: ["make it feel affordable"],
          }),
        },
      ],
    });

    const parsed = await parseConstraints({
      text: "no new instalments, keep RM200 spare, keep March under RM3,400, keep Dec 2028 under RM3,000, keep 1.200,00 spare, make it feel affordable",
      setup: FIXTURE_SETUP,
      routing: makeRouting(mock),
    });

    expect(parsed.constraints).toEqual([
      { type: "no_new_instalments" },
      { type: "protect_savings", amountSen: 20000 },
      {
        type: "max_outflow_in_month",
        month: "2027-03",
        amountSen: 340000,
      },
    ]);
    expect(parsed.notUnderstood).toContain("make it feel affordable");
    expect(parsed.notUnderstood).toContain("keep Dec 2028 under RM3,000");
    expect(parsed.notUnderstood).toContain("keep 1.200,00 spare");
  });

  it("SLICE-10: agent solve_with_constraints tool re-verifies returned options via buildSchedule", async () => {
    const mock = createMockProvider({
      responses: [
        {
          toolCalls: [
            {
              id: "s1",
              name: "solve_with_constraints",
              arguments: {
                purchase: { name: "Laptop", amountSen: 300000 },
                constraints: [
                  {
                    type: "max_outflow_in_month",
                    month: "2027-03",
                    amountSen: 340000,
                  },
                ],
              },
            },
          ],
        },
        {
          text: "12-month instalment from 2027-03 keeps March outflow at RM3,350.00 (under RM3,400.00).",
        },
      ],
    });

    const res = await runFixRedMonthAgent({
      setup: FIXTURE_SETUP,
      plans: FIXTURE_PLANS,
      purchase: {
        name: "Laptop",
        amountSen: 300000,
        month: "2027-03",
        method: "cash",
      },
      routing: makeRouting(mock),
    });

    expect(res.verifiedFixes.length).toBe(3);
    expect(res.verifiedFixes[0]?.purchase).toMatchObject({
      method: "instalment",
      n: 12,
      month: "2027-03",
    });
  });
});
