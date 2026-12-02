import { describe, expect, it } from "vitest";
import type { Plan, Setup } from "./schemas";
import { buildBriefing, debtFreeInfo } from "./index";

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

describe("Stage 1 Proactive Briefing (insights & buildBriefing)", () => {
  it("BRIEF-01: computes tight status, peakStack, tightest, integer incomeShareTenthsPct, and instalmentFreeFrom on Fixture F", () => {
    const info = debtFreeInfo(FIXTURE_F_SETUP, FIXTURE_F_PLANS);
    expect(info.instalmentFreeFrom).toBe("2027-04");

    const briefing = buildBriefing(FIXTURE_F_SETUP, FIXTURE_F_PLANS);
    expect(briefing.status).toBe("tight");
    expect(briefing.redMonths).toEqual([]);
    expect(briefing.amberMonths).toEqual(["2027-01", "2027-02"]);
    expect(briefing.tightest).toEqual({
      month: "2027-01",
      netSen: 20000,
    });
    expect(briefing.peakStack).toEqual({
      month: "2027-01",
      planIds: ["A", "B"],
      plansOutflowSen: 130000,
      incomeShareTenthsPct: 325,
    });
    expect(briefing.instalmentFreeFrom).toBe("2027-04");
  });

  it("BRIEF-02: empty plans returns status empty, peakStack null, instalmentFreeFrom null", () => {
    expect(debtFreeInfo(FIXTURE_F_SETUP, []).instalmentFreeFrom).toBeNull();

    const briefing = buildBriefing(FIXTURE_F_SETUP, []);
    expect(briefing.status).toBe("empty");
    expect(briefing.redMonths).toEqual([]);
    expect(briefing.amberMonths).toEqual([]);
    expect(briefing.peakStack).toBeNull();
    expect(briefing.instalmentFreeFrom).toBeNull();
  });

  it("BRIEF-03: Fixture F + Plan C (30000 x 1 from 2027-01) produces shortfall in 2027-01 with -10000 net and 400 tenths pct", () => {
    const plansWithC: readonly Plan[] = [
      ...FIXTURE_F_PLANS,
      {
        id: "C",
        name: "Plan C",
        monthlyAmountSen: 30000,
        remainingInstalments: 1,
        firstDueMonth: "2027-01",
      },
    ];

    const briefing = buildBriefing(FIXTURE_F_SETUP, plansWithC);
    expect(briefing.status).toBe("shortfall");
    expect(briefing.redMonths).toEqual(["2027-01"]);
    expect(briefing.tightest).toEqual({
      month: "2027-01",
      netSen: -10000,
    });
    expect(briefing.peakStack).toEqual({
      month: "2027-01",
      planIds: ["A", "B", "C"],
      plansOutflowSen: 160000,
      incomeShareTenthsPct: 400,
    });
    expect(briefing.instalmentFreeFrom).toBe("2027-04");
  });
});
