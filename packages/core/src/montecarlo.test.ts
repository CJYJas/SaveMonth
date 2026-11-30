import { describe, expect, it } from "vitest";
import samplePlans from "../../../data/sample-plans.json";
import { buildSchedule } from "./engine";
import { mulberry32, runMonteCarlo } from "./montecarlo";
import type { Plan, Setup } from "./schemas";

const FIXTURE_F_SETUP: Setup = samplePlans.setup;
const FIXTURE_F_PLANS: Plan[] = samplePlans.plans;

describe("MC Monte Carlo cases", () => {
  it("MC-01: sd = 0 -> every month P(green) is exactly 0 or 1 and agrees with deterministic status", () => {
    const schedule = buildSchedule(FIXTURE_F_SETUP, FIXTURE_F_PLANS);
    const mc = runMonteCarlo(FIXTURE_F_SETUP, FIXTURE_F_PLANS, undefined, {
      expenseSdPct: 0,
      incomeSdPct: 0,
      seed: 12345,
      trials: 5000,
    });

    expect(mc.months).toHaveLength(12);
    for (let i = 0; i < 12; i += 1) {
      const det = schedule.months[i];
      const prob = mc.months[i];
      expect(prob?.month).toBe(det?.month);
      const expected = det?.status === "green" ? 1 : 0;
      expect(prob?.pGreen).toBe(expected);
    }

    // Also test with a red purchase (ENGINE-04)
    const cashPurchase = samplePlans.demoPurchase as {
      name: string;
      amountSen: number;
      month: string;
      method: "cash";
    };
    const mcCash = runMonteCarlo(FIXTURE_F_SETUP, FIXTURE_F_PLANS, cashPurchase, {
      expenseSdPct: 0,
      incomeSdPct: 0,
      seed: 12345,
    });
    expect(mcCash.months[3]?.pGreen).toBe(0);
  });

  it("MC-02: same seed produces identical output", () => {
    const rngA = mulberry32(42);
    const rngB = mulberry32(42);
    expect([rngA(), rngA(), rngA()]).toEqual([rngB(), rngB(), rngB()]);

    const run1 = runMonteCarlo(FIXTURE_F_SETUP, FIXTURE_F_PLANS, undefined, {
      expenseSdPct: 0.1,
      incomeSdPct: 0.05,
      seed: 98765,
      trials: 5000,
    });
    const run2 = runMonteCarlo(FIXTURE_F_SETUP, FIXTURE_F_PLANS, undefined, {
      expenseSdPct: 0.1,
      incomeSdPct: 0.05,
      seed: 98765,
      trials: 5000,
    });

    expect(run1).toEqual(run2);
    // Note MC-03: do not assert monotonicity in expenseSdPct.
  });
});
