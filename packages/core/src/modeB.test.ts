import { describe, expect, it } from "vitest";
import samplePlans from "../../../data/sample-plans.json";
import { solveBehindProposals } from "./modeB";

describe("Mode B (I'm behind) core wrapper (MODEB-01..03)", () => {
  it("MODEB-01: overdue 100000 ranks n=6 2026-12 (tight Jan/Feb), n=12 2026-12, n=6 2027-01 and excludes cash/n=3", () => {
    const res = solveBehindProposals(
      samplePlans.setup,
      samplePlans.plans,
      100000,
    );

    expect(res.overdueAmountSen).toBe(100000);
    expect(res.allowedStartMonths).toEqual(["2026-12", "2027-01", "2027-02"]);
    expect(
      res.proposals.every((p) => res.allowedStartMonths.includes(p.purchase.month)),
    ).toBe(true);
    expect(res.proposals.some((p) => p.term === 1 || p.term === 3)).toBe(false);

    expect(res.proposals.length).toBeGreaterThanOrEqual(3);
    const first = res.proposals[0]!;
    expect(first.term).toBe(6);
    expect(first.purchase.month).toBe("2026-12");
    expect(first.tightMonths).toEqual(["2027-01", "2027-02"]);
    const firstByMonth = Object.fromEntries(
      first.schedule.months.map((m) => [m.month, m]),
    );
    expect(firstByMonth["2026-12"]?.netSen).toBe(73334);
    expect(firstByMonth["2027-01"]?.netSen).toBe(3334);
    expect(firstByMonth["2027-02"]?.netSen).toBe(3334);
    expect(firstByMonth["2027-03"]?.netSen).toBe(73334);
    expect(firstByMonth["2027-05"]?.netSen).toBe(133330);

    const second = res.proposals[1]!;
    expect(second.term).toBe(12);
    expect(second.purchase.month).toBe("2026-12");
    const secondJan = second.schedule.months.find((m) => m.month === "2027-01");
    expect(secondJan?.netSen).toBe(11667);

    const third = res.proposals[2]!;
    expect(third.term).toBe(6);
    expect(third.purchase.month).toBe("2027-01");
  });

  it("MODEB-02: overdue 20000 ranks cash 2026-12 (green 70000) then n=3 2026-12 (Jan 13334 amber)", () => {
    const res = solveBehindProposals(
      samplePlans.setup,
      samplePlans.plans,
      20000,
    );

    expect(res.proposals.length).toBeGreaterThanOrEqual(2);
    const first = res.proposals[0]!;
    expect(first.term).toBe(1);
    expect(first.purchase.method).toBe("cash");
    expect(first.purchase.month).toBe("2026-12");
    expect(first.tightMonths).toEqual([]);
    const dec = first.schedule.months.find((m) => m.month === "2026-12");
    expect(dec?.netSen).toBe(70000);
    expect(dec?.status).toBe("green");

    const second = res.proposals[1]!;
    expect(second.term).toBe(3);
    expect(second.purchase.month).toBe("2026-12");
    expect(second.tightMonths).toEqual(["2027-01", "2027-02"]);
    const jan = second.schedule.months.find((m) => m.month === "2027-01");
    const feb = second.schedule.months.find((m) => m.month === "2027-02");
    expect(jan?.netSen).toBe(13334);
    expect(jan?.status).toBe("amber");
    expect(feb?.netSen).toBe(13332);
    expect(feb?.status).toBe("amber");
  });

  it("MODEB-03: overdue 500000 returns an empty proposal list", () => {
    const res = solveBehindProposals(
      samplePlans.setup,
      samplePlans.plans,
      500000,
    );
    expect(res.proposals).toEqual([]);
  });

  it("rejects non-positive or non-integer overdue amounts", () => {
    expect(() =>
      solveBehindProposals(samplePlans.setup, samplePlans.plans, 0),
    ).toThrow();
    expect(() =>
      solveBehindProposals(samplePlans.setup, samplePlans.plans, 100.5),
    ).toThrow();
  });
});
