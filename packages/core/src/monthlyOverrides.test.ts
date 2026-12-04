import { describe, expect, it } from "vitest";
import samplePlans from "../../../data/sample-plans.json";
import { buildBriefing } from "./briefing";
import { largestCashPurchase, roomByMonth, wishlistRoomByMonth } from "./counterfactual";
import { buildSchedule } from "./engine";
import { runMonteCarlo } from "./montecarlo";
import { type Plan, type Purchase, type Setup, SetupSchema } from "./schemas";
import { solvePurchase } from "./solver";
import { optimiseWishlist } from "./wishlist";

const BASE_SETUP: Setup = SetupSchema.parse(samplePlans.setup);
const SAMPLE_PLANS: Plan[] = samplePlans.plans;

describe("Per-month Setup overrides in core engine and solvers", () => {
  it("empty or undefined monthlyOverrides produces 100% identical outputs across all core modules", () => {
    const emptyOverridesSetup: Setup = {
      ...BASE_SETUP,
      monthlyOverrides: {},
    };
    const purchase: Purchase = {
      name: "Laptop",
      amountSen: 300000,
      month: "2027-03",
      method: "instalment",
      n: 6,
      totalInterestSen: 0,
    };

    expect(buildSchedule(emptyOverridesSetup, SAMPLE_PLANS, purchase)).toEqual(
      buildSchedule(BASE_SETUP, SAMPLE_PLANS, purchase),
    );
    expect(roomByMonth(emptyOverridesSetup, SAMPLE_PLANS)).toEqual(
      roomByMonth(BASE_SETUP, SAMPLE_PLANS),
    );
    expect(
      solvePurchase(emptyOverridesSetup, SAMPLE_PLANS, { name: "Laptop", amountSen: 300000 }, []),
    ).toEqual(
      solvePurchase(BASE_SETUP, SAMPLE_PLANS, { name: "Laptop", amountSen: 300000 }, []),
    );
    expect(
      optimiseWishlist(emptyOverridesSetup, SAMPLE_PLANS, [
        { id: "w1", name: "Phone", amountSen: 150000 },
      ]),
    ).toEqual(
      optimiseWishlist(BASE_SETUP, SAMPLE_PLANS, [
        { id: "w1", name: "Phone", amountSen: 150000 },
      ]),
    );
    expect(runMonteCarlo(emptyOverridesSetup, SAMPLE_PLANS, purchase, { trials: 500 })).toEqual(
      runMonteCarlo(BASE_SETUP, SAMPLE_PLANS, purchase, { trials: 500 }),
    );
    expect(buildBriefing(emptyOverridesSetup, SAMPLE_PLANS)).toEqual(
      buildBriefing(BASE_SETUP, SAMPLE_PLANS),
    );
  });

  it("shifts net, status, room, and gapToGreenSen strictly in overridden months without affecting untouched months", () => {
    const baseSched = buildSchedule(BASE_SETUP, SAMPLE_PLANS);
    const baseRooms = roomByMonth(BASE_SETUP, SAMPLE_PLANS);

    const overriddenSetup: Setup = SetupSchema.parse({
      ...BASE_SETUP,
      monthlyOverrides: {
        // Bonus month in April (+RM 1,000 income)
        "2027-04": { monthlyIncomeSen: 500000 },
        // Raya / Road tax spike in May (RM 4,200 fixed expenses -> red -RM 200 shortfall!)
        "2027-05": { fixedExpensesSen: 420000 },
        // Higher savings buffer in June (RM 1,600 buffer -> net RM 1,500 becomes amber, RM 0 room)
        "2027-06": { safetyBufferSen: 160000 },
      },
    });

    const ovSched = buildSchedule(overriddenSetup, SAMPLE_PLANS);
    const ovRooms = roomByMonth(overriddenSetup, SAMPLE_PLANS);

    // 2027-04 (idx 4): bonus income raises net from 150000 to 250000, room 220000
    expect(ovSched.months[4]).toMatchObject({
      month: "2027-04",
      incomeSen: 500000,
      netSen: 250000,
      status: "green",
    });
    expect(ovRooms[4]?.roomSen).toBe(220000);

    // 2027-05 (idx 5): spike in fixed expenses creates a shortfall (-20000, red, gapToSafeSen 20000)
    expect(ovSched.months[5]).toMatchObject({
      month: "2027-05",
      fixedCostsSen: 420000,
      outflowSen: 420000,
      netSen: -20000,
      status: "red",
    });
    expect(ovRooms[5]?.roomSen).toBe(0);
    expect(ovRooms[5]?.gapToSafeSen).toBe(20000);

    // 2027-06 (idx 6): raised safetyBufferSen turns net 150000 from green into amber with gapToGreen 10000
    expect(ovSched.months[6]).toMatchObject({
      month: "2027-06",
      incomeSen: 400000,
      fixedCostsSen: 250000,
      netSen: 150000,
      status: "amber",
    });
    expect(ovRooms[6]?.bufferSen).toBe(160000);
    expect(ovRooms[6]?.roomSen).toBe(0);
    expect(ovRooms[6]?.gapToGreenSen).toBe(10000);
    expect(largestCashPurchase(overriddenSetup, SAMPLE_PLANS, "2027-06")).toBe(0);

    // Untouched months remain 100% identical.
    for (const idx of [0, 1, 2, 3, 7, 8, 9, 10, 11]) {
      expect(ovSched.months[idx]).toEqual(baseSched.months[idx]);
      expect(ovRooms[idx]).toEqual(baseRooms[idx]);
    }
  });

  it("solvePurchase and protect_savings respect per-month overrides", () => {
    const setupWithOverride: Setup = {
      ...BASE_SETUP,
      monthlyOverrides: {
        // Road tax spike in March reduces March net from RM 900 to RM 100 (amortize/cash RM 1,000 fails in March!)
        "2027-03": { fixedExpensesSen: 330000 },
        // Higher buffer in April (RM 800) with protect_savings +RM 200 requires net >= RM 1,000 in April
        "2027-04": { safetyBufferSen: 80000 },
      },
    };

    const res = solvePurchase(
      setupWithOverride,
      SAMPLE_PLANS,
      { name: "Gadget", amountSen: 100000 },
      [{ type: "no_new_instalments" }, { type: "protect_savings", amountSen: 20000 }],
    );

    const allowedMonths = new Set(res.options.map((o) => o.purchase.month));
    // 2027-03 has net 10000 - 100000 < 0 -> excluded
    expect(allowedMonths.has("2027-03")).toBe(false);
    // 2027-04 has net 150000 - 100000 = 50000 < 80000 + 20000 = 100000 -> excluded
    expect(allowedMonths.has("2027-04")).toBe(false);
    // 2027-05 is untouched: net 150000 - 100000 = 50000 >= 30000 + 20000 = 50000 -> feasible!
    expect(allowedMonths.has("2027-05")).toBe(true);
  });

  it("optimiseWishlist avoids overridden tight/red months and aligns closestMissSen with counterfactual", () => {
    const setupWithOverride: Setup = {
      ...BASE_SETUP,
      monthlyOverrides: {
        // High safety buffer in 2027-05 means RM 1,500 net only has RM 100 headroom under stay_green
        "2027-05": { safetyBufferSen: 140000 },
      },
    };

    const res = optimiseWishlist(
      setupWithOverride,
      SAMPLE_PLANS,
      [
        {
          id: "w1",
          name: "Camera",
          amountSen: 50000,
          fixedMonth: "2027-05",
          allowedMethods: ["cash"],
        },
      ],
      { safetyLevel: "stay_green" },
    );

    expect(res.status).toBe("ok");
    if (res.status !== "ok") return;
    expect(res.scheduled).toHaveLength(0);
    expect(res.skipped).toHaveLength(1);
    const cf = wishlistRoomByMonth(setupWithOverride, SAMPLE_PLANS, res.scheduled, {
      name: "Camera",
      amountSen: 50000,
      month: "2027-05",
      method: "cash",
    }).find((r) => r.month === "2027-05");
    // Overridden buffer 140000 vs net (150000 - 50000 = 100000) -> 40000 short
    expect(res.skipped[0]?.closestMissSen).toBe(40000);
    expect(cf?.gapToGreenSen).toBe(40000);
  });
});
