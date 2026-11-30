import { describe, expect, it } from "vitest";
import samplePlans from "../../../data/sample-plans.json";
import type { Plan, Purchase, Setup } from "@safemonth/core";
import { runFixRedMonthAgent } from "./agent";
import type { RoleRouting } from "./provider";
import { createMockProvider } from "./providers/mock";

const FIXTURE_SETUP: Setup = samplePlans.setup;
const FIXTURE_PLANS: Plan[] = samplePlans.plans;
const ENGINE_04_PURCHASE: Purchase = {
  name: "Laptop",
  amountSen: 300000,
  month: "2027-03",
  method: "cash",
};

function makeRouting(mock: ReturnType<typeof createMockProvider>): RoleRouting {
  return {
    reader: { primary: mock, fallback: mock },
    agent: { primary: mock, fallback: mock },
    constraints: { primary: mock, fallback: mock },
    fees: { primary: mock, fallback: mock },
    drafter: { primary: mock, fallback: mock },
  };
}

describe("SLICE-09 fix my red month", () => {
  it("SLICE-09 / ENGINE-05 / ENGINE-06 / ENGINE-07: on ENGINE-04, rejects moving cash and prepaying with reasons and verifies instalment n=6", async () => {
    const mock = createMockProvider({
      responses: [
        {
          toolCalls: [
            {
              id: "c1",
              name: "move_purchase",
              arguments: {
                purchase: ENGINE_04_PURCHASE,
                newMonth: "2027-04",
              },
            },
            {
              id: "c2",
              name: "prepay_plan",
              arguments: {
                planId: "B",
                month: "2026-12",
              },
            },
            {
              id: "c3",
              name: "simulate_purchase",
              arguments: {
                name: "Laptop",
                amountSen: 300000,
                month: "2027-03",
                method: "instalment",
                n: 6,
                totalInterestSen: 0,
              },
            },
          ],
        },
        {
          // Even if the model claims moving cash worked, orchestrator rejects ENGINE-06 & ENGINE-07
          // and only surfaces verified ENGINE-05.
          text: "Instalment over 6 months from 2027-03 keeps 2027-03 at RM400.00 (green) with zero red months.",
        },
      ],
    });

    const res = await runFixRedMonthAgent({
      setup: FIXTURE_SETUP,
      plans: FIXTURE_PLANS,
      purchase: ENGINE_04_PURCHASE,
      routing: makeRouting(mock),
    });

    expect(res.verifiedFixes).toHaveLength(1);
    expect(res.verifiedFixes[0]?.purchase).toEqual({
      name: "Laptop",
      amountSen: 300000,
      month: "2027-03",
      method: "instalment",
      n: 6,
      totalInterestSen: 0,
    });
    expect(res.verifiedFixes[0]?.schedule.months[3]).toMatchObject({
      month: "2027-03",
      netSen: 40000,
      status: "green",
    });

    expect(res.rejectedCandidates).toHaveLength(2);
    const moveReject = res.rejectedCandidates.find((r) =>
      r.label.includes("2027-04"),
    );
    const prepayReject = res.rejectedCandidates.find((r) =>
      r.label.toLowerCase().includes("prepay"),
    );
    expect(moveReject?.reason).toContain("2027-04");
    expect(prepayReject?.reason).toContain("2026-12");
  });

  it("SLICE-09: caps verified fixes at 3 and states plainly when no fix verifies", async () => {
    const mockManyFixes = createMockProvider({
      responses: [
        {
          toolCalls: [
            {
              id: "f1",
              name: "simulate_purchase",
              arguments: {
                name: "Laptop",
                amountSen: 300000,
                month: "2027-03",
                method: "instalment",
                n: 6,
              },
            },
            {
              id: "f2",
              name: "simulate_purchase",
              arguments: {
                name: "Laptop",
                amountSen: 300000,
                month: "2027-03",
                method: "instalment",
                n: 12,
              },
            },
            {
              id: "f3",
              name: "simulate_purchase",
              arguments: {
                name: "Laptop",
                amountSen: 300000,
                month: "2027-04",
                method: "instalment",
                n: 3,
              },
            },
            {
              id: "f4",
              name: "simulate_purchase",
              arguments: {
                name: "Laptop",
                amountSen: 300000,
                month: "2027-05",
                method: "instalment",
                n: 3,
              },
            },
          ],
        },
        { text: "Found verified instalment plans starting 2027-03." },
      ],
    });

    const capped = await runFixRedMonthAgent({
      setup: FIXTURE_SETUP,
      plans: FIXTURE_PLANS,
      purchase: ENGINE_04_PURCHASE,
      routing: makeRouting(mockManyFixes),
    });
    expect(capped.verifiedFixes.length).toBe(3);

    // No fix verifies -> plain message + rejected candidates shown
    const mockNoFix = createMockProvider({
      responses: [
        {
          toolCalls: [
            {
              id: "r1",
              name: "move_purchase",
              arguments: { purchase: ENGINE_04_PURCHASE, newMonth: "2027-04" },
            },
          ],
        },
        { text: "No verified fix found; moving to 2027-04 stays red." },
      ],
    });
    const noFixRes = await runFixRedMonthAgent({
      setup: FIXTURE_SETUP,
      plans: FIXTURE_PLANS,
      purchase: ENGINE_04_PURCHASE,
      routing: makeRouting(mockNoFix),
    });
    expect(noFixRes.verifiedFixes).toEqual([]);
    expect(noFixRes.rejectedCandidates).toHaveLength(1);
    expect(noFixRes.explanation.toLowerCase()).toContain("no verified fix");
  });
});
