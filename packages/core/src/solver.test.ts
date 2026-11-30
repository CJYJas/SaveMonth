import { describe, expect, it } from "vitest";
import samplePlans from "../../../data/sample-plans.json";
import type { Plan, Setup } from "./schemas";
import { solvePurchase } from "./solver";

const FIXTURE_F_SETUP: Setup = samplePlans.setup;
const FIXTURE_F_PLANS: Plan[] = samplePlans.plans;

describe("SOLVE option search cases", () => {
  it("SOLVE-01: F + 300000 purchase, no constraints -> n=6 Mar, n=12 Mar, n=3 Apr", () => {
    const res = solvePurchase(
      FIXTURE_F_SETUP,
      FIXTURE_F_PLANS,
      { name: "Laptop", amountSen: 300000 },
      [],
    );

    expect(res.baselineRedMonths).toEqual([]);
    expect(res.options.slice(0, 3).map((o) => ({
      method: o.purchase.method,
      n: o.purchase.method === "instalment" ? o.purchase.n : 1,
      month: o.purchase.month,
    }))).toEqual([
      { method: "instalment", n: 6, month: "2027-03" },
      { method: "instalment", n: 12, month: "2027-03" },
      { method: "instalment", n: 3, month: "2027-04" },
    ]);
    expect(res.options.some((o) => o.purchase.method === "cash")).toBe(false);
  });

  it("SOLVE-02: no_new_instalments on F + 300000 -> empty feasible list", () => {
    const res = solvePurchase(
      FIXTURE_F_SETUP,
      FIXTURE_F_PLANS,
      { name: "Laptop", amountSen: 300000 },
      [{ type: "no_new_instalments" }],
    );

    expect(res.options).toEqual([]);
    expect(res.baselineRedMonths).toEqual([]);
  });

  it("SOLVE-03: max_outflow_in_month{2027-03, 340000} and boundary 335000 vs 334999", () => {
    const res = solvePurchase(
      FIXTURE_F_SETUP,
      FIXTURE_F_PLANS,
      { name: "Laptop", amountSen: 300000 },
      [{ type: "max_outflow_in_month", month: "2027-03", amountSen: 340000 }],
    );

    expect(
      res.options.slice(0, 4).map((o) => ({
        n: o.purchase.method === "instalment" ? o.purchase.n : 1,
        month: o.purchase.month,
      })),
    ).toEqual([
      { n: 12, month: "2027-03" },
      { n: 3, month: "2027-04" },
      { n: 6, month: "2027-04" },
      { n: 12, month: "2027-04" },
    ]);
    expect(
      res.options.some(
        (o) =>
          o.purchase.method === "instalment" &&
          o.purchase.n === 6 &&
          o.purchase.month === "2027-03",
      ),
    ).toBe(false);

    // Boundary 335000 passes n=12 from 2027-03
    const passBoundary = solvePurchase(
      FIXTURE_F_SETUP,
      FIXTURE_F_PLANS,
      { name: "Laptop", amountSen: 300000 },
      [{ type: "max_outflow_in_month", month: "2027-03", amountSen: 335000 }],
    );
    expect(passBoundary.options[0]?.purchase).toMatchObject({
      method: "instalment",
      n: 12,
      month: "2027-03",
    });

    // Boundary 334999 rejects n=12 from 2027-03
    const failBoundary = solvePurchase(
      FIXTURE_F_SETUP,
      FIXTURE_F_PLANS,
      { name: "Laptop", amountSen: 300000 },
      [{ type: "max_outflow_in_month", month: "2027-03", amountSen: 334999 }],
    );
    expect(
      failBoundary.options.some((o) => o.purchase.month === "2027-03"),
    ).toBe(false);
  });

  it("SOLVE-04: protect_savings 20000 vs 20001 boundary on affected months", () => {
    const res20k = solvePurchase(
      FIXTURE_F_SETUP,
      FIXTURE_F_PLANS,
      { name: "Laptop", amountSen: 300000 },
      [{ type: "protect_savings", amountSen: 20000 }],
    );
    expect(
      res20k.options.some(
        (o) =>
          o.purchase.method === "instalment" &&
          o.purchase.n === 6 &&
          o.purchase.month === "2027-03",
      ),
    ).toBe(false);
    expect(
      res20k.options.slice(0, 2).map((o) => ({
        n: o.purchase.method === "instalment" ? o.purchase.n : 1,
        month: o.purchase.month,
      })),
    ).toEqual([
      { n: 12, month: "2027-03" },
      { n: 3, month: "2027-04" },
    ]);

    const res20001 = solvePurchase(
      FIXTURE_F_SETUP,
      FIXTURE_F_PLANS,
      { name: "Laptop", amountSen: 300000 },
      [{ type: "protect_savings", amountSen: 20001 }],
    );
    expect(
      res20001.options.some(
        (o) => o.purchase.method === "instalment" && o.purchase.n === 3,
      ),
    ).toBe(false);
    expect(
      res20001.options.slice(0, 3).map((o) => ({
        n: o.purchase.method === "instalment" ? o.purchase.n : 1,
        month: o.purchase.month,
      })),
    ).toEqual([
      { n: 12, month: "2027-03" },
      { n: 6, month: "2027-04" },
      { n: 12, month: "2027-04" },
    ]);
  });

  it("SOLVE-05: baseline red month outside affected months is reported in baselineRedMonths while unaffected options stay feasible", () => {
    const planC: Plan = {
      id: "C",
      name: "Heavy Dec bill",
      monthlyAmountSen: 150000,
      remainingInstalments: 1,
      firstDueMonth: "2026-12",
    };

    const res = solvePurchase(
      FIXTURE_F_SETUP,
      [...FIXTURE_F_PLANS, planC],
      { name: "Laptop", amountSen: 300000 },
      [],
    );

    expect(res.baselineRedMonths).toEqual(["2026-12"]);
    expect(res.options[0]?.purchase).toMatchObject({
      method: "instalment",
      n: 6,
      month: "2027-03",
    });
    expect(res.options.some((o) => o.purchase.month === "2026-12")).toBe(false);
  });

  it("SLICE-10: ranks by amountSen + interestByTermSen, then startMonth, then term, and respects max_instalment_term", () => {
    const res = solvePurchase(
      FIXTURE_F_SETUP,
      FIXTURE_F_PLANS,
      { name: "Laptop", amountSen: 300000 },
      [{ type: "max_instalment_term", n: 6 }],
      { 3: 0, 6: 20000, 12: 50000 },
    );

    // n=12 excluded by max_instalment_term 6; n=3 (0 interest, total 300000) beats n=6 (20000 interest, total 320000)
    expect(
      res.options.some(
        (o) => o.purchase.method === "instalment" && o.purchase.n === 12,
      ),
    ).toBe(false);
    expect(res.options[0]?.purchase).toMatchObject({
      method: "instalment",
      n: 3,
      month: "2027-04",
      totalInterestSen: 0,
    });
  });
});
