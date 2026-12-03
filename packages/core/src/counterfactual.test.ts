import { describe, expect, it } from "vitest";
import type { Plan, Setup } from "./schemas";
import { buildSchedule } from "./engine";
import {
  largestCashPurchase,
  roomByMonth,
} from "./counterfactual";

const FIXTURE_F_SETUP: Setup = {
  incomeSen: 400000,
  fixedCostsSen: 250000,
  bufferSen: 30000,
  startMonth: "2026-12",
};

const FIXTURE_F_PLANS: readonly Plan[] = [
  {
    id: "A",
    name: "Plan A",
    monthlyAmountSen: 60000,
    remainingInstalments: 4,
    firstDueMonth: "2026-12",
  },
  {
    id: "B",
    name: "Plan B",
    monthlyAmountSen: 70000,
    remainingInstalments: 2,
    firstDueMonth: "2027-01",
  },
];

describe("Stage B Counterfactuals (roomByMonth & largestCashPurchase)", () => {
  it("COUNTER-01: computes roomSen, gapToGreenSen, and gapToSafeSen across Fixture F", () => {
    const rooms = roomByMonth(FIXTURE_F_SETUP, FIXTURE_F_PLANS);
    expect(rooms).toHaveLength(12);

    const byMonth = Object.fromEntries(rooms.map((r) => [r.month, r]));
    expect(byMonth["2026-12"]?.roomSen).toBe(60000);
    expect(byMonth["2027-01"]?.roomSen).toBe(0);
    expect(byMonth["2027-02"]?.roomSen).toBe(0);
    expect(byMonth["2027-03"]?.roomSen).toBe(60000);
    for (const m of [
      "2027-04",
      "2027-05",
      "2027-06",
      "2027-07",
      "2027-08",
      "2027-09",
      "2027-10",
      "2027-11",
    ]) {
      expect(byMonth[m]?.roomSen).toBe(120000);
      expect(byMonth[m]?.gapToGreenSen).toBe(0);
    }

    expect(byMonth["2027-01"]?.gapToGreenSen).toBe(10000);
    expect(byMonth["2027-02"]?.gapToGreenSen).toBe(10000);
    expect(byMonth["2026-12"]?.gapToGreenSen).toBe(0);
    expect(byMonth["2027-03"]?.gapToGreenSen).toBe(0);

    for (const r of rooms) {
      expect(r.gapToSafeSen).toBe(0);
    }
  });

  it("COUNTER-02: F + RM3,000 cash purchase in 2027-03 yields net -210000, roomSen 0, gapToGreenSen 240000, gapToSafeSen 210000, matching amount - largestCashPurchase(Mar)", () => {
    const rooms = roomByMonth(FIXTURE_F_SETUP, FIXTURE_F_PLANS, {
      name: "Laptop",
      amountSen: 300000,
      month: "2027-03",
      method: "cash",
    });
    const mar = rooms.find((r) => r.month === "2027-03");
    expect(mar).toBeDefined();
    expect(mar?.netSen).toBe(-210000);
    expect(mar?.roomSen).toBe(0);
    expect(mar?.gapToGreenSen).toBe(240000);
    expect(mar?.gapToSafeSen).toBe(210000);

    const maxMar = largestCashPurchase(
      FIXTURE_F_SETUP,
      FIXTURE_F_PLANS,
      "2027-03",
    );
    expect(maxMar).toBe(60000);
    expect(300000 - maxMar).toBe(mar?.gapToGreenSen);
  });

  it("COUNTER-03: largestCashPurchase matches Dec 60000, Jan 0, Feb 0, Mar 60000, Apr 120000", () => {
    expect(
      largestCashPurchase(FIXTURE_F_SETUP, FIXTURE_F_PLANS, "2026-12"),
    ).toBe(60000);
    expect(
      largestCashPurchase(FIXTURE_F_SETUP, FIXTURE_F_PLANS, "2027-01"),
    ).toBe(0);
    expect(
      largestCashPurchase(FIXTURE_F_SETUP, FIXTURE_F_PLANS, "2027-02"),
    ).toBe(0);
    expect(
      largestCashPurchase(FIXTURE_F_SETUP, FIXTURE_F_PLANS, "2027-03"),
    ).toBe(60000);
    expect(
      largestCashPurchase(FIXTURE_F_SETUP, FIXTURE_F_PLANS, "2027-04"),
    ).toBe(120000);
  });

  it("COUNTER-04: buying exactly largestCashPurchase leaves net at buffer (green), 1 sen more leaves buffer - 1 (amber)", () => {
    const maxApr = largestCashPurchase(
      FIXTURE_F_SETUP,
      FIXTURE_F_PLANS,
      "2027-04",
    );
    const aprExact = buildSchedule(FIXTURE_F_SETUP, FIXTURE_F_PLANS, {
      name: "Apr exact",
      amountSen: maxApr,
      month: "2027-04",
      method: "cash",
    }).months.find((m) => m.month === "2027-04");
    expect(aprExact?.netSen).toBe(FIXTURE_F_SETUP.bufferSen);
    expect(aprExact?.status).toBe("green");

    const aprPlusOne = buildSchedule(FIXTURE_F_SETUP, FIXTURE_F_PLANS, {
      name: "Apr +1 sen",
      amountSen: maxApr + 1,
      month: "2027-04",
      method: "cash",
    }).months.find((m) => m.month === "2027-04");
    expect(aprPlusOne?.netSen).toBe(FIXTURE_F_SETUP.bufferSen - 1);
    expect(aprPlusOne?.status).toBe("amber");

    const maxDec = largestCashPurchase(
      FIXTURE_F_SETUP,
      FIXTURE_F_PLANS,
      "2026-12",
    );
    expect(maxDec).toBe(60000);
    const decExact = buildSchedule(FIXTURE_F_SETUP, FIXTURE_F_PLANS, {
      name: "Dec exact",
      amountSen: maxDec,
      month: "2026-12",
      method: "cash",
    }).months.find((m) => m.month === "2026-12");
    expect(decExact?.netSen).toBe(30000);
    expect(decExact?.status).toBe("green");

    const decPlusOne = buildSchedule(FIXTURE_F_SETUP, FIXTURE_F_PLANS, {
      name: "Dec +1 sen",
      amountSen: maxDec + 1,
      month: "2026-12",
      method: "cash",
    }).months.find((m) => m.month === "2026-12");
    expect(decPlusOne?.netSen).toBe(29999);
    expect(decPlusOne?.status).toBe("amber");
  });

  it("COUNTER-05: reducing outflow by gapToGreenSen makes net equal buffer (green); 1 sen less leaves amber", () => {
    const rooms = roomByMonth(FIXTURE_F_SETUP, FIXTURE_F_PLANS);
    const janGap = rooms.find((r) => r.month === "2027-01")!.gapToGreenSen;
    expect(janGap).toBe(10000);

    const exactReductionSetup: Setup = {
      ...FIXTURE_F_SETUP,
      fixedCostsSen: FIXTURE_F_SETUP.fixedCostsSen - janGap,
    };
    const janGreen = buildSchedule(
      exactReductionSetup,
      FIXTURE_F_PLANS,
    ).months.find((m) => m.month === "2027-01");
    expect(janGreen?.netSen).toBe(FIXTURE_F_SETUP.bufferSen);
    expect(janGreen?.status).toBe("green");

    const oneSenLessSetup: Setup = {
      ...FIXTURE_F_SETUP,
      fixedCostsSen: FIXTURE_F_SETUP.fixedCostsSen - (janGap - 1),
    };
    const janAmber = buildSchedule(
      oneSenLessSetup,
      FIXTURE_F_PLANS,
    ).months.find((m) => m.month === "2027-01");
    expect(janAmber?.netSen).toBe(FIXTURE_F_SETUP.bufferSen - 1);
    expect(janAmber?.status).toBe("amber");
  });
});
