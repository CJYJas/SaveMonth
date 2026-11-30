import { describe, expect, it } from "vitest";
import samplePlans from "../../../data/sample-plans.json";
import {
  ConstraintSchema,
  PlanSchema,
  PurchaseSchema,
  ScheduleInputSchema,
  SetupSchema,
} from "./schemas";

describe("SLICE-01 schemas", () => {
  it("SLICE-01: validates Setup, Plan, and Purchase from sample-plans.json", () => {
    const setup = SetupSchema.parse(samplePlans.setup);
    expect(setup).toEqual(samplePlans.setup);

    for (const plan of samplePlans.plans) {
      expect(PlanSchema.parse(plan)).toEqual(plan);
    }

    const demoPurchase = PurchaseSchema.parse(samplePlans.demoPurchase);
    expect(demoPurchase).toEqual(samplePlans.demoPurchase);

    const fixPurchase = PurchaseSchema.parse({
      name: samplePlans.demoPurchase.name,
      amountSen: samplePlans.demoPurchase.amountSen,
      month: samplePlans.expectedFix.month,
      method: samplePlans.expectedFix.method,
      n: samplePlans.expectedFix.n,
    });
    expect(fixPurchase).toEqual({
      name: "Laptop",
      amountSen: 300000,
      month: "2027-03",
      method: "instalment",
      n: 6,
      totalInterestSen: 0,
    });
  });

  it("SLICE-01: rejects float sen values, invalid months, and n < 2 instalments", () => {
    expect(
      SetupSchema.safeParse({
        incomeSen: 4000.5,
        fixedCostsSen: 250000,
        bufferSen: 30000,
        startMonth: "2026-12",
      }).success,
    ).toBe(false);

    expect(
      PlanSchema.safeParse({
        id: "A",
        name: "Phone",
        monthlyAmountSen: 60000,
        remainingInstalments: 4,
        firstDueMonth: "2026-13",
      }).success,
    ).toBe(false);

    expect(
      PurchaseSchema.safeParse({
        name: "Laptop",
        amountSen: 300000,
        month: "2027-03",
        method: "instalment",
        n: 1,
      }).success,
    ).toBe(false);
  });

  it("SLICE-01: validates all Constraint variants", () => {
    expect(
      ConstraintSchema.parse({ type: "no_new_instalments" }),
    ).toEqual({ type: "no_new_instalments" });

    expect(
      ConstraintSchema.parse({ type: "protect_savings", amountSen: 50000 }),
    ).toEqual({ type: "protect_savings", amountSen: 50000 });

    expect(
      ConstraintSchema.parse({
        type: "max_outflow_in_month",
        month: "2027-03",
        amountSen: 340000,
      }),
    ).toEqual({
      type: "max_outflow_in_month",
      month: "2027-03",
      amountSen: 340000,
    });

    expect(
      ConstraintSchema.parse({ type: "max_instalment_term", n: 6 }),
    ).toEqual({ type: "max_instalment_term", n: 6 });

    expect(
      ScheduleInputSchema.safeParse({
        setup: samplePlans.setup,
        plans: samplePlans.plans,
        purchase: {
          name: "Past",
          amountSen: 10000,
          month: "2026-11",
          method: "cash",
        },
      }).success,
    ).toBe(false);
  });
});
