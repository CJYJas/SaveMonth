import { describe, expect, it } from "vitest";
import samplePlans from "../../../data/sample-plans.json";
import { buildSchedule, prepayPlan, splitInstalments } from "./engine";
import { Plan, Purchase, Setup } from "./schemas";

const FIXTURE_F_SETUP: Setup = samplePlans.setup;
const FIXTURE_F_PLANS: Plan[] = samplePlans.plans;

describe("ENGINE schedule cases", () => {
  it("ENGINE-01: setup only, no plans -> 150000 net every month, all green, totalCostSen 0", () => {
    const schedule = buildSchedule(FIXTURE_F_SETUP, []);
    expect(schedule.months).toHaveLength(12);
    expect(schedule.totalCostSen).toBe(0);
    expect(schedule.windowOutflowSen).toBe(12 * 250000);
    for (const m of schedule.months) {
      expect(m.outflowSen).toBe(250000);
      expect(m.netSen).toBe(150000);
      expect(m.status).toBe("green");
    }
  });

  it("ENGINE-02: one plan 20000 x 3 from 2026-12 -> Dec-Feb 130000, Mar onward 150000, all green", () => {
    const plan: Plan = {
      id: "P1",
      name: "Plan 1",
      monthlyAmountSen: 20000,
      remainingInstalments: 3,
      firstDueMonth: "2026-12",
    };
    const schedule = buildSchedule(FIXTURE_F_SETUP, [plan]);
    expect(schedule.months.slice(0, 3).map((m) => m.netSen)).toEqual([
      130000, 130000, 130000,
    ]);
    expect(schedule.months.slice(3).map((m) => m.netSen)).toEqual(
      Array(9).fill(150000),
    );
    expect(schedule.months.every((m) => m.status === "green")).toBe(true);
    expect(schedule.totalCostSen).toBe(60000);
  });

  it("ENGINE-03: Fixture F baseline nets, statuses, and totalCostSen 380000", () => {
    const schedule = buildSchedule(FIXTURE_F_SETUP, FIXTURE_F_PLANS);
    expect(schedule.months.map((m) => [m.month, m.netSen, m.status])).toEqual([
      ["2026-12", 90000, "green"],
      ["2027-01", 20000, "amber"],
      ["2027-02", 20000, "amber"],
      ["2027-03", 90000, "green"],
      ["2027-04", 150000, "green"],
      ["2027-05", 150000, "green"],
      ["2027-06", 150000, "green"],
      ["2027-07", 150000, "green"],
      ["2027-08", 150000, "green"],
      ["2027-09", 150000, "green"],
      ["2027-10", 150000, "green"],
      ["2027-11", 150000, "green"],
    ]);
    expect(schedule.months[0]?.outflowSen).toBe(310000);
    expect(schedule.months[1]?.outflowSen).toBe(380000);
    expect(schedule.totalCostSen).toBe(380000);
  });

  it("ENGINE-04: F + cash purchase 300000 in 2027-03 -> Mar -210000 red, totalCostSen 680000", () => {
    const purchase: Purchase = {
      name: "Laptop",
      amountSen: 300000,
      month: "2027-03",
      method: "cash",
    };
    const baseline = buildSchedule(FIXTURE_F_SETUP, FIXTURE_F_PLANS);
    const withCash = buildSchedule(FIXTURE_F_SETUP, FIXTURE_F_PLANS, purchase);

    expect(withCash.months[3]).toMatchObject({
      month: "2027-03",
      outflowSen: 610000,
      netSen: -210000,
      status: "red",
    });
    expect(
      withCash.months.filter((_, i) => i !== 3),
    ).toEqual(baseline.months.filter((_, i) => i !== 3));
    expect(withCash.totalCostSen).toBe(680000);
  });

  it("ENGINE-05: F + instalment purchase 300000 n=6 0% from 2027-03 -> all green, totalCostSen 680000", () => {
    const purchase: Purchase = {
      name: "Laptop",
      amountSen: 300000,
      month: "2027-03",
      method: "instalment",
      n: 6,
      totalInterestSen: 0,
    };
    const schedule = buildSchedule(FIXTURE_F_SETUP, FIXTURE_F_PLANS, purchase);
    expect(schedule.months[3]).toMatchObject({
      month: "2027-03",
      netSen: 40000,
      status: "green",
    });
    expect(schedule.months.slice(4, 9).map((m) => [m.netSen, m.status])).toEqual([
      [100000, "green"],
      [100000, "green"],
      [100000, "green"],
      [100000, "green"],
      [100000, "green"],
    ]);
    expect(schedule.months.slice(9).map((m) => [m.netSen, m.status])).toEqual([
      [150000, "green"],
      [150000, "green"],
      [150000, "green"],
    ]);
    expect(schedule.totalCostSen).toBe(680000);
  });

  it("ENGINE-06: F + cash purchase 300000 moved to 2027-04 -> Apr -150000 red, totalCostSen 680000", () => {
    const purchase: Purchase = {
      name: "Laptop",
      amountSen: 300000,
      month: "2027-04",
      method: "cash",
    };
    const schedule = buildSchedule(FIXTURE_F_SETUP, FIXTURE_F_PLANS, purchase);
    expect(schedule.months[4]).toMatchObject({
      month: "2027-04",
      netSen: -150000,
      status: "red",
    });
    expect(schedule.totalCostSen).toBe(680000);
  });

  it("ENGINE-07: F + prepay Plan B in 2026-12 -> Dec -50000 red, Jan/Feb 90000 green, totalCostSen 380000", () => {
    const prepayRes = prepayPlan(FIXTURE_F_PLANS, "B", "2026-12", FIXTURE_F_SETUP.startMonth);
    expect(prepayRes.ok).toBe(true);
    if (!prepayRes.ok) return;

    const schedule = buildSchedule(FIXTURE_F_SETUP, prepayRes.plans);
    expect(schedule.months.slice(0, 3).map((m) => [m.month, m.netSen, m.status])).toEqual([
      ["2026-12", -50000, "red"],
      ["2027-01", 90000, "green"],
      ["2027-02", 90000, "green"],
    ]);
    expect(schedule.totalCostSen).toBe(380000);
  });

  it("ENGINE-08: Plan 30000 x 20 from 2026-12 -> active all 12 months, net 120000, totalCostSen 600000", () => {
    const plan: Plan = {
      id: "L1",
      name: "Long plan",
      monthlyAmountSen: 30000,
      remainingInstalments: 20,
      firstDueMonth: "2026-12",
    };
    const schedule = buildSchedule(FIXTURE_F_SETUP, [plan]);
    expect(schedule.months.every((m) => m.netSen === 120000 && m.status === "green")).toBe(true);
    expect(schedule.totalCostSen).toBe(600000);
  });

  it("ENGINE-09: Boundary statuses at bufferSen (30000 -> green, 0 -> amber, -1 -> red)", () => {
    const makeWithFixed = (fixedCostsSen: number) =>
      buildSchedule(
        { incomeSen: 100000, fixedCostsSen, bufferSen: 30000, startMonth: "2026-12" },
        [],
      ).months[0];

    expect(makeWithFixed(70000)).toMatchObject({ netSen: 30000, status: "green" });
    expect(makeWithFixed(100000)).toMatchObject({ netSen: 0, status: "amber" });
    expect(makeWithFixed(100001)).toMatchObject({ netSen: -1, status: "red" });
  });

  it("ENGINE-10: Rounding instalment 100000, n=3 -> parts 33333, 33333, 33334", () => {
    expect(splitInstalments(100000, 3)).toEqual([33333, 33333, 33334]);

    const purchase: Purchase = {
      name: "Odd split",
      amountSen: 100000,
      month: "2026-12",
      method: "instalment",
      n: 3,
      totalInterestSen: 0,
    };
    const schedule = buildSchedule(FIXTURE_F_SETUP, [], purchase);
    expect(schedule.months.slice(0, 3).map((m) => m.purchaseOutflowSen)).toEqual([
      33333, 33333, 33334,
    ]);
  });

  it("ENGINE-11: Purity: identical outputs and undo by omitting purchase", () => {
    const plansCopy = structuredClone(FIXTURE_F_PLANS);
    const purchase: Purchase = {
      name: "Laptop",
      amountSen: 300000,
      month: "2027-03",
      method: "cash",
    };

    const first = buildSchedule(FIXTURE_F_SETUP, plansCopy);
    const withPurchase = buildSchedule(FIXTURE_F_SETUP, plansCopy, purchase);
    const undone = buildSchedule(FIXTURE_F_SETUP, plansCopy);

    expect(first).toEqual(undone);
    expect(withPurchase.months[3]?.status).toBe("red");
    expect(plansCopy).toEqual(FIXTURE_F_PLANS);
  });

  it("ENGINE-12: Plan 60000 first due 2026-11 with 3 remaining -> active Dec and Jan only, totalCostSen 120000", () => {
    const plan: Plan = {
      id: "PRIOR",
      name: "Prior plan",
      monthlyAmountSen: 60000,
      remainingInstalments: 3,
      firstDueMonth: "2026-11",
    };
    const schedule = buildSchedule(FIXTURE_F_SETUP, [plan]);
    expect(schedule.months[0]).toMatchObject({
      month: "2026-12",
      plansOutflowSen: 60000,
      netSen: 90000,
    });
    expect(schedule.months[1]).toMatchObject({
      month: "2027-01",
      plansOutflowSen: 60000,
      netSen: 90000,
    });
    expect(schedule.months[2]).toMatchObject({
      month: "2027-02",
      plansOutflowSen: 0,
      netSen: 150000,
    });
    expect(schedule.totalCostSen).toBe(120000);
  });

  it("ENGINE-13: Mid-plan prepay Plan A in 2027-02 -> Feb -40000 red (120000 lump), Mar 150000 green, totalCostSen 380000", () => {
    const plansSnapshot = structuredClone(FIXTURE_F_PLANS);
    const prepayRes = prepayPlan(plansSnapshot, "A", "2027-02", FIXTURE_F_SETUP.startMonth);
    expect(prepayRes.ok).toBe(true);
    if (!prepayRes.ok) return;

    const schedule = buildSchedule(FIXTURE_F_SETUP, prepayRes.plans);
    expect(schedule.months.slice(0, 5).map((m) => [m.month, m.netSen, m.status])).toEqual([
      ["2026-12", 90000, "green"],
      ["2027-01", 20000, "amber"],
      ["2027-02", -40000, "red"],
      ["2027-03", 150000, "green"],
      ["2027-04", 150000, "green"],
    ]);
    expect(schedule.totalCostSen).toBe(380000);
    expect(plansSnapshot).toEqual(FIXTURE_F_PLANS);
  });

  it("ENGINE-14: prepaying Plan B in 2027-03 or before startMonth returns error; purchase before startMonth throws", () => {
    expect(
      prepayPlan(FIXTURE_F_PLANS, "B", "2027-03", FIXTURE_F_SETUP.startMonth).ok,
    ).toBe(false);
    expect(
      prepayPlan(FIXTURE_F_PLANS, "B", "2026-11", FIXTURE_F_SETUP.startMonth).ok,
    ).toBe(false);
    expect(
      () =>
        buildSchedule(FIXTURE_F_SETUP, FIXTURE_F_PLANS, {
          name: "Past purchase",
          amountSen: 10000,
          month: "2026-11",
          method: "cash",
        }),
    ).toThrow();
  });
});
