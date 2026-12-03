import { describe, expect, it } from "vitest";
import { buildSchedule, splitInstalments } from "./engine";
import { buildWindowMonths, fromMonthIndex, type Schedule, toMonthIndex } from "./schedule";
import type { Constraint, Plan, Purchase, Setup, YearMonth } from "./schemas";
import { solvePurchase } from "./solver";
import {
  optimiseWishlist,
  verifyWishlistSchedule,
  type WishlistItem,
  type WishlistOptions,
  type WishlistPlanResult,
} from "./wishlist";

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

function buildPseudoPlans(result: WishlistPlanResult): Plan[] {
  const pseudo: Plan[] = [];
  for (const item of result.scheduled) {
    const startIdx = toMonthIndex(item.startMonth);
    for (let k = 0; k < item.partsSen.length; k += 1) {
      pseudo.push({
        id: `__wish:${item.itemId}:${k}`,
        name: item.itemId,
        monthlyAmountSen: item.partsSen[k]!,
        remainingInstalments: 1,
        firstDueMonth: fromMonthIndex(startIdx + k),
      });
    }
  }
  return pseudo;
}

function assertSchedulesMatch(a: Schedule, b: Schedule) {
  expect(a.months).toHaveLength(12);
  expect(b.months).toHaveLength(12);
  for (let i = 0; i < 12; i += 1) {
    expect(a.months[i]!.month).toBe(b.months[i]!.month);
    expect(a.months[i]!.netSen).toBe(b.months[i]!.netSen);
    expect(a.months[i]!.status).toBe(b.months[i]!.status);
  }
}

describe("Stage C Wishlist Optimiser", () => {
  it("WISH-01: schedules two 100000 cash items X and Y into 2027-04 and 2027-05 with net 50000", () => {
    const res = optimiseWishlist(
      FIXTURE_F_SETUP,
      FIXTURE_F_PLANS,
      [
        { id: "X", name: "Item X", amountSen: 100000, allowedMethods: ["cash"] },
        { id: "Y", name: "Item Y", amountSen: 100000, allowedMethods: ["cash"] },
      ],
      { safetyLevel: "no_red" },
    );
    expect(res.status).toBe("ok");
    if (res.status !== "ok") return;

    expect(res.truncated).toBe(false);
    expect(res.skipped).toEqual([]);
    expect(res.scheduled).toEqual([
      {
        itemId: "X",
        method: "cash",
        startMonth: "2027-04",
        partsSen: [100000],
      },
      {
        itemId: "Y",
        method: "cash",
        startMonth: "2027-05",
        partsSen: [100000],
      },
    ]);

    const byMonth = Object.fromEntries(res.schedule.months.map((m) => [m.month, m]));
    expect(byMonth["2027-04"]?.netSen).toBe(50000);
    expect(byMonth["2027-05"]?.netSen).toBe(50000);
    for (const m of res.schedule.months) {
      if (m.month !== "2027-04" && m.month !== "2027-05") {
        const baseM = res.baselineSchedule.months.find((b) => b.month === m.month)!;
        expect(m.netSen).toBe(baseM.netSen);
      }
    }
  });

  it("WISH-02: fixed required cash 100000 in 2027-03 returns status infeasible with closestMissSen 10000 in 2027-03", () => {
    const res = optimiseWishlist(
      FIXTURE_F_SETUP,
      FIXTURE_F_PLANS,
      [
        {
          id: "X",
          name: "Item X",
          amountSen: 100000,
          allowedMethods: ["cash"],
          fixedMonth: "2027-03",
          required: true,
        },
      ],
      { safetyLevel: "no_red" },
    );
    expect(res.status).toBe("infeasible");
    if (res.status !== "infeasible") return;

    expect(res.scheduled).toEqual([]);
    expect(res.skipped).toEqual([
      {
        itemId: "X",
        reason: "no_feasible_slot",
        closestMissSen: 10000,
        closestMissMonth: "2027-03",
      },
    ]);
  });

  it("WISH-03: 3 items capped at 2027-05 pick priorities 1 and 2 (X 2027-04, Y 2027-05) and Z misses by 10000 at earliest tie 2026-12", () => {
    const res = optimiseWishlist(
      FIXTURE_F_SETUP,
      FIXTURE_F_PLANS,
      [
        {
          id: "X",
          name: "Item X",
          amountSen: 100000,
          priority: 1,
          latestMonth: "2027-05",
          allowedMethods: ["cash"],
        },
        {
          id: "Y",
          name: "Item Y",
          amountSen: 100000,
          priority: 2,
          latestMonth: "2027-05",
          allowedMethods: ["cash"],
        },
        {
          id: "Z",
          name: "Item Z",
          amountSen: 100000,
          priority: 3,
          latestMonth: "2027-05",
          allowedMethods: ["cash"],
        },
      ],
      { safetyLevel: "no_red" },
    );
    expect(res.status).toBe("ok");
    if (res.status !== "ok") return;

    expect(res.scheduled.map((s) => [s.itemId, s.startMonth])).toEqual([
      ["X", "2027-04"],
      ["Y", "2027-05"],
    ]);
    expect(res.skipped).toEqual([
      {
        itemId: "Z",
        reason: "no_feasible_slot",
        closestMissSen: 10000,
        closestMissMonth: "2026-12",
      },
    ]);
  });

  it("WISH-04: 140000 cash fits in 2027-04 as amber under no_red, and is skipped with closestMissSen 20000 in 2027-04 under stay_green", () => {
    const item: WishlistItem = {
      id: "A",
      name: "Gadget",
      amountSen: 140000,
      allowedMethods: ["cash"],
    };

    const noRed = optimiseWishlist(FIXTURE_F_SETUP, FIXTURE_F_PLANS, [item], {
      safetyLevel: "no_red",
    });
    expect(noRed.status).toBe("ok");
    if (noRed.status !== "ok") return;
    expect(noRed.scheduled[0]?.startMonth).toBe("2027-04");
    expect(
      noRed.schedule.months.find((m) => m.month === "2027-04")?.netSen,
    ).toBe(10000);
    expect(noRed.tightMonths).toEqual(["2027-04"]);

    const stayGreen = optimiseWishlist(FIXTURE_F_SETUP, FIXTURE_F_PLANS, [item], {
      safetyLevel: "stay_green",
    });
    expect(stayGreen.status).toBe("ok");
    if (stayGreen.status !== "ok") return;
    expect(stayGreen.scheduled).toEqual([]);
    expect(stayGreen.skipped).toEqual([
      {
        itemId: "A",
        reason: "no_feasible_slot",
        closestMissSen: 20000,
        closestMissMonth: "2027-04",
      },
    ]);
  });

  it("WISH-05: Laptop 300000 with defaults matches solvePurchase top option (n=6 from 2027-03, parts 50000 x6)", () => {
    const solverTop = solvePurchase(
      FIXTURE_F_SETUP,
      FIXTURE_F_PLANS,
      { name: "Laptop", amountSen: 300000 },
      [],
    ).options[0]!;
    expect(solverTop.term).toBe(6);
    expect(solverTop.purchase.month).toBe("2027-03");

    const res = optimiseWishlist(
      FIXTURE_F_SETUP,
      FIXTURE_F_PLANS,
      [{ id: "laptop", name: "Laptop", amountSen: 300000 }],
      { safetyLevel: "no_red" },
    );
    expect(res.status).toBe("ok");
    if (res.status !== "ok") return;

    expect(res.scheduled).toEqual([
      {
        itemId: "laptop",
        method: "instalment",
        termMonths: 6,
        startMonth: "2027-03",
        partsSen: [50000, 50000, 50000, 50000, 50000, 50000],
      },
    ]);
    expect(res.scheduled[0]?.startMonth).toBe(solverTop.purchase.month);
    expect(res.scheduled[0]?.termMonths).toBe(solverTop.term);
  });

  it("WISH-06: pseudo-plan buildSchedule output equals optimiser schedule on WISH-01/03/05, and corrupted schedule is rejected", () => {
    const cases: Array<{ items: WishlistItem[]; label: string }> = [
      {
        label: "WISH-01",
        items: [
          { id: "X", name: "X", amountSen: 100000, allowedMethods: ["cash"] },
          { id: "Y", name: "Y", amountSen: 100000, allowedMethods: ["cash"] },
        ],
      },
      {
        label: "WISH-03",
        items: [
          { id: "X", name: "X", amountSen: 100000, priority: 1, latestMonth: "2027-05", allowedMethods: ["cash"] },
          { id: "Y", name: "Y", amountSen: 100000, priority: 2, latestMonth: "2027-05", allowedMethods: ["cash"] },
          { id: "Z", name: "Z", amountSen: 100000, priority: 3, latestMonth: "2027-05", allowedMethods: ["cash"] },
        ],
      },
      {
        label: "WISH-05",
        items: [{ id: "laptop", name: "Laptop", amountSen: 300000 }],
      },
    ];

    for (const c of cases) {
      const res = optimiseWishlist(FIXTURE_F_SETUP, FIXTURE_F_PLANS, c.items, {
        safetyLevel: "no_red",
      });
      expect(res.status, c.label).toBe("ok");
      if (res.status !== "ok") continue;

      const pseudo = buildPseudoPlans(res);
      const independent = buildSchedule(FIXTURE_F_SETUP, [
        ...FIXTURE_F_PLANS,
        ...pseudo,
      ]);
      assertSchedulesMatch(res.schedule, independent);
      expect(
        verifyWishlistSchedule(FIXTURE_F_SETUP, FIXTURE_F_PLANS, res.scheduled, res.schedule),
      ).toBe(true);
    }

    // Corrupted schedule must fail verification and trigger error result via hook
    const wish1 = optimiseWishlist(
      FIXTURE_F_SETUP,
      FIXTURE_F_PLANS,
      cases[0]!.items,
      { safetyLevel: "no_red" },
    );
    expect(wish1.status).toBe("ok");
    if (wish1.status === "ok") {
      const corrupted: Schedule = {
        ...wish1.schedule,
        months: wish1.schedule.months.map((m, i) =>
          i === 4 ? { ...m, netSen: m.netSen + 1 } : m,
        ),
      };
      expect(
        verifyWishlistSchedule(
          FIXTURE_F_SETUP,
          FIXTURE_F_PLANS,
          wish1.scheduled,
          corrupted,
        ),
      ).toBe(false);

      const corruptedRes = optimiseWishlist(
        FIXTURE_F_SETUP,
        FIXTURE_F_PLANS,
        cases[0]!.items,
        { safetyLevel: "no_red" },
        {
          verifier: () => false,
        },
      );
      expect(corruptedRes).toMatchObject({
        status: "error",
        code: "verification_mismatch",
      });
    }
  });

  it("WISH-07: custom term 4 from 2027-03 yields 25000 x4, and interestByTermSen prefers cheaper feasible term over earlier high-interest term", () => {
    const customTermRes = optimiseWishlist(
      FIXTURE_F_SETUP,
      FIXTURE_F_PLANS,
      [
        {
          id: "T4",
          name: "Term4",
          amountSen: 100000,
          allowedMethods: ["instalment"],
          allowedTerms: [4],
          earliestMonth: "2027-03",
        },
      ],
      { safetyLevel: "no_red" },
    );
    expect(customTermRes.status).toBe("ok");
    if (customTermRes.status === "ok") {
      expect(customTermRes.scheduled).toEqual([
        {
          itemId: "T4",
          method: "instalment",
          termMonths: 4,
          startMonth: "2027-03",
          partsSen: [25000, 25000, 25000, 25000],
        },
      ]);
      const byYm = Object.fromEntries(
        customTermRes.schedule.months.map((m) => [m.month, m]),
      );
      expect(byYm["2027-03"]?.netSen).toBe(65000);
      expect(byYm["2027-04"]?.netSen).toBe(125000);
      expect(byYm["2027-05"]?.netSen).toBe(125000);
      expect(byYm["2027-06"]?.netSen).toBe(125000);
    }

    // Derivation:
    // Laptop = 300000, allowedTerms [3, 6], interestByTermSen {6: 12000}:
    // - 6mo from 2027-03 -> total 312000 = 52000 x6; Mar net 90000-52000=38000 (feasible), interest 12000.
    // - 3mo from 2027-04 -> total 300000 = 100000 x3; Apr..Jun net 150000-100000=50000 (feasible), interest 0.
    // Objective (4) min totalInterest (0 < 12000) beats Objective (5) startMonth (Apr vs Mar) => chooses 3mo from 2027-04.
    const cheaperWins = optimiseWishlist(
      FIXTURE_F_SETUP,
      FIXTURE_F_PLANS,
      [
        {
          id: "L2",
          name: "Laptop",
          amountSen: 300000,
          allowedMethods: ["instalment"],
          allowedTerms: [3, 6],
          interestByTermSen: { 6: 12000 },
        },
      ],
      { safetyLevel: "no_red" },
    );
    expect(cheaperWins.status).toBe("ok");
    if (cheaperWins.status === "ok") {
      expect(cheaperWins.scheduled[0]).toEqual({
        itemId: "L2",
        method: "instalment",
        termMonths: 3,
        startMonth: "2027-04",
        partsSen: [100000, 100000, 100000],
      });
    }
  });

  it("WISH-08: nodeBudget 10 returns truncated: true with a valid verified plan, while default budget returns truncated: false and optimum", () => {
    const items: WishlistItem[] = [
      { id: "A", name: "Item A", amountSen: 150000 },
      { id: "B", name: "Item B", amountSen: 150000 },
      { id: "C", name: "Item C", amountSen: 150000 },
    ];

    const limited = optimiseWishlist(FIXTURE_F_SETUP, FIXTURE_F_PLANS, items, {
      safetyLevel: "no_red",
      nodeBudget: 10,
    });
    expect(limited.status).toBe("ok");
    if (limited.status === "ok") {
      expect(limited.truncated).toBe(true);
      expect(limited.nodes).toBeGreaterThanOrEqual(10);
      expect(
        verifyWishlistSchedule(
          FIXTURE_F_SETUP,
          FIXTURE_F_PLANS,
          limited.scheduled,
          limited.schedule,
        ),
      ).toBe(true);
    }

    const full = optimiseWishlist(FIXTURE_F_SETUP, FIXTURE_F_PLANS, items, {
      safetyLevel: "no_red",
    });
    expect(full.status).toBe("ok");
    if (full.status === "ok") {
      expect(full.truncated).toBe(false);
      expect(full.scheduled).toHaveLength(3);
    }
  });

  it("WISH-09: matches independent brute-force optimum on 2-item and 3-item problems with constraints & mixed priorities", () => {
    function bruteForceBest(
      setup: Setup,
      plans: readonly Plan[],
      items: readonly WishlistItem[],
      options: WishlistOptions,
    ) {
      const windowMonths = buildWindowMonths(setup.startMonth, 12);
      const baseSchedule = buildSchedule(setup, plans);
      const baseThreshold =
        options.safetyLevel === "stay_green" ? setup.bufferSen : 0;
      const protectSen = (options.constraints ?? [])
        .filter((c): c is Extract<Constraint, { type: "protect_savings" }> => c.type === "protect_savings")
        .reduce((acc, c) => acc + c.amountSen, 0);
      const threshold = baseThreshold + protectSen;

      type Choice =
        | null
        | {
            itemId: string;
            method: "cash" | "instalment";
            termMonths?: number;
            startMonth: YearMonth;
            startIdx: number;
            partsSen: number[];
            interestSen: number;
            termValue: number;
          };

      function getChoices(item: WishlistItem): Choice[] {
        const out: Choice[] = [];
        const earliest = item.fixedMonth ?? item.earliestMonth ?? windowMonths[0]!;
        const latest = item.fixedMonth ?? item.latestMonth ?? windowMonths[11]!;
        const eIdx = windowMonths.indexOf(earliest);
        const lIdx = windowMonths.indexOf(latest);
        const methods = item.allowedMethods ?? ["cash", "instalment"];
        const terms = item.allowedTerms ?? [3, 6, 12];
        const noInst = (options.constraints ?? []).some((c) => c.type === "no_new_instalments");
        const maxTermConstraint = Math.min(
          Infinity,
          ...(options.constraints ?? [])
            .filter((c): c is Extract<Constraint, { type: "max_instalment_term" }> => c.type === "max_instalment_term")
            .map((c) => c.n),
        );

        for (let mIdx = eIdx; mIdx <= lIdx; mIdx += 1) {
          const ym = windowMonths[mIdx]!;
          if (methods.includes("cash")) {
            out.push({
              itemId: item.id,
              method: "cash",
              startMonth: ym,
              startIdx: mIdx,
              partsSen: [item.amountSen],
              interestSen: 0,
              termValue: 1,
            });
          }
          if (methods.includes("instalment") && !noInst) {
            for (const term of terms) {
              if (term > maxTermConstraint) continue;
              const interest = item.interestByTermSen?.[term] ?? 0;
              const parts = splitInstalments(item.amountSen + interest, term);
              out.push({
                itemId: item.id,
                method: "instalment",
                termMonths: term,
                startMonth: ym,
                startIdx: mIdx,
                partsSen: parts,
                interestSen: interest,
                termValue: term,
              });
            }
          }
        }
        if (!item.required) out.push(null);
        return out;
      }

      const K = items.length;
      const allChoices = items.map(getChoices);
      const placements: Choice[] = new Array(K).fill(null);
      const bestState: {
        value: {
          key: number[];
          summary: Array<[string, string, number, string]>;
        } | null;
      } = { value: null };

      function scoreTuple(choices: Choice[]): number[] {
        let count = 0;
        let weightSum = 0;
        let interest = 0;
        let startIdxSum = 0;
        let termSum = 0;
        const perItemTie: number[] = [];
        for (let i = 0; i < K; i += 1) {
          const ch = choices[i]!;
          const prio = items[i]!.priority ?? i + 1;
          const weight = K + 1 - prio;
          if (ch) {
            count += 1;
            weightSum += weight;
            interest += ch.interestSen;
            startIdxSum += ch.startIdx;
            termSum += ch.termValue;
            perItemTie.push(ch.startIdx, ch.termValue);
          } else {
            perItemTie.push(999, 999);
          }
        }
        return [-count, -weightSum, interest, startIdxSum, termSum, ...perItemTie];
      }

      function tupleBetter(a: number[], b: number[]): boolean {
        for (let i = 0; i < a.length; i += 1) {
          if (a[i]! !== b[i]!) return a[i]! < b[i]!;
        }
        return false;
      }

      function search(idx: number) {
        if (idx === K) {
          const pseudo: Plan[] = [];
          const touched = new Set<YearMonth>();
          for (const ch of placements) {
            if (!ch) continue;
            const sIdx = toMonthIndex(ch.startMonth);
            for (let k = 0; k < ch.partsSen.length; k += 1) {
              const ym = fromMonthIndex(sIdx + k);
              if (windowMonths.includes(ym)) touched.add(ym);
              pseudo.push({
                id: `__bf:${ch.itemId}:${k}`,
                name: ch.itemId,
                monthlyAmountSen: ch.partsSen[k]!,
                remainingInstalments: 1,
                firstDueMonth: ym,
              });
            }
          }
          const sch = buildSchedule(setup, [...plans, ...pseudo]);
          for (const m of sch.months) {
            if (touched.has(m.month) && m.netSen < threshold) return;
            for (const c of options.constraints ?? []) {
              if (c.type === "max_outflow_in_month" && c.month === m.month && m.outflowSen > c.amountSen) {
                return;
              }
            }
          }
          const tup = scoreTuple(placements);
          if (!bestState.value || tupleBetter(tup, bestState.value.key)) {
            bestState.value = {
              key: tup,
              summary: placements
                .filter((c): c is NonNullable<Choice> => c !== null)
                .map((c) => [c.itemId, c.method, c.termValue, c.startMonth]),
            };
          }
          return;
        }
        for (const ch of allChoices[idx]!) {
          placements[idx] = ch;
          search(idx + 1);
        }
      }

      search(0);
      return { bestTuple: bestState.value, baseSchedule };
    }

    // Case 1: 2 items, reversed priority (item 0 prio 2, item 1 prio 1), capped 2027-03..2027-05
    const items2: WishlistItem[] = [
      {
        id: "P2",
        name: "P2",
        amountSen: 100000,
        priority: 2,
        earliestMonth: "2027-03",
        latestMonth: "2027-05",
        allowedMethods: ["cash", "instalment"],
        allowedTerms: [3, 6],
        interestByTermSen: { 3: 5000, 6: 0 },
      },
      {
        id: "P1",
        name: "P1",
        amountSen: 120000,
        priority: 1,
        earliestMonth: "2027-03",
        latestMonth: "2027-05",
        allowedMethods: ["cash", "instalment"],
        allowedTerms: [3, 6],
      },
    ];
    const opts2: WishlistOptions = {
      safetyLevel: "no_red",
      constraints: [{ type: "max_outflow_in_month", month: "2027-04", amountSen: 390000 }],
    };
    const res2 = optimiseWishlist(FIXTURE_F_SETUP, FIXTURE_F_PLANS, items2, opts2);
    const bf2 = bruteForceBest(FIXTURE_F_SETUP, FIXTURE_F_PLANS, items2, opts2);
    expect(res2.status).toBe("ok");
    if (res2.status === "ok" && bf2.bestTuple) {
      const got2 = res2.scheduled.map((s) => [
        s.itemId,
        s.method,
        s.termMonths ?? 1,
        s.startMonth,
      ]);
      expect(got2).toEqual(bf2.bestTuple.summary);
    }

    // Case 2: 3 items across 2027-02..2027-04 with stay_green
    const items3: WishlistItem[] = [
      { id: "I1", name: "I1", amountSen: 80000, priority: 3, earliestMonth: "2027-02", latestMonth: "2027-04", allowedMethods: ["cash", "instalment"], allowedTerms: [2, 3] },
      { id: "I2", name: "I2", amountSen: 90000, priority: 1, earliestMonth: "2027-02", latestMonth: "2027-04", allowedMethods: ["cash", "instalment"], allowedTerms: [2, 3] },
      { id: "I3", name: "I3", amountSen: 120000, priority: 2, earliestMonth: "2027-02", latestMonth: "2027-04", allowedMethods: ["cash", "instalment"], allowedTerms: [2, 3] },
    ];
    const opts3: WishlistOptions = { safetyLevel: "stay_green" };
    const res3 = optimiseWishlist(FIXTURE_F_SETUP, FIXTURE_F_PLANS, items3, opts3);
    const bf3 = bruteForceBest(FIXTURE_F_SETUP, FIXTURE_F_PLANS, items3, opts3);
    expect(res3.status).toBe("ok");
    if (res3.status === "ok" && bf3.bestTuple) {
      // Compare in original item list order
      const byId = new Map(
        res3.scheduled.map((s) => [
          s.itemId,
          [s.itemId, s.method, s.termMonths ?? 1, s.startMonth],
        ]),
      );
      const got3 = items3
        .map((it) => byId.get(it.id))
        .filter((x): x is [string, string, number, string] => Boolean(x));
      expect(got3).toEqual(bf3.bestTuple.summary);
    }
  });

  it("validates inputs and returns typed errors for earliest > latest, amount < min term, priority < 1, > 5 items, and unknown month", () => {
    const rEarliest = optimiseWishlist(
      FIXTURE_F_SETUP,
      FIXTURE_F_PLANS,
      [
        {
          id: "E",
          name: "Bad range",
          amountSen: 10000,
          earliestMonth: "2027-05",
          latestMonth: "2027-03",
        },
      ],
      { safetyLevel: "no_red" },
    );
    expect(rEarliest).toMatchObject({
      status: "error",
      code: "earliest_after_latest",
    });

    const rAmount = optimiseWishlist(
      FIXTURE_F_SETUP,
      FIXTURE_F_PLANS,
      [
        {
          id: "S",
          name: "Tiny",
          amountSen: 2,
          allowedMethods: ["instalment"],
          allowedTerms: [3, 6],
        },
      ],
      { safetyLevel: "no_red" },
    );
    expect(rAmount).toMatchObject({
      status: "error",
      code: "amount_too_small_for_term",
    });

    const rPriority = optimiseWishlist(
      FIXTURE_F_SETUP,
      FIXTURE_F_PLANS,
      [{ id: "P", name: "Zero prio", amountSen: 10000, priority: 0 }],
      { safetyLevel: "no_red" },
    );
    expect(rPriority).toMatchObject({
      status: "error",
      code: "invalid_priority",
    });

    const sixItems: WishlistItem[] = Array.from({ length: 6 }, (_, i) => ({
      id: `X${i}`,
      name: `Item ${i}`,
      amountSen: 10000,
    }));
    const rTooMany = optimiseWishlist(FIXTURE_F_SETUP, FIXTURE_F_PLANS, sixItems, {
      safetyLevel: "no_red",
    });
    expect(rTooMany).toMatchObject({
      status: "error",
      code: "too_many_items",
    });

    const rUnknownMonth = optimiseWishlist(
      FIXTURE_F_SETUP,
      FIXTURE_F_PLANS,
      [{ id: "M", name: "Out of window", amountSen: 10000, fixedMonth: "2029-01" }],
      { safetyLevel: "no_red" },
    );
    expect(rUnknownMonth).toMatchObject({
      status: "error",
      code: "unknown_month",
    });
  });

  it("marks skipped items as excluded_by_constraints when constraints block an otherwise safe slot and computes closestMiss against best partial plan on infeasible multi-item inputs", () => {
    const noInst = optimiseWishlist(
      FIXTURE_F_SETUP,
      FIXTURE_F_PLANS,
      [
        {
          id: "INST",
          name: "Instalment Only",
          amountSen: 60000,
          allowedMethods: ["instalment"],
          allowedTerms: [3],
        },
      ],
      {
        safetyLevel: "no_red",
        constraints: [{ type: "no_new_instalments" }],
      },
    );
    expect(noInst.status).toBe("ok");
    if (noInst.status === "ok") {
      expect(noInst.scheduled).toEqual([]);
      expect(noInst.skipped[0]?.reason).toBe("excluded_by_constraints");
    }

    const capBlocked = optimiseWishlist(
      FIXTURE_F_SETUP,
      FIXTURE_F_PLANS,
      [
        {
          id: "CAP",
          name: "April Purchase",
          amountSen: 100000,
          fixedMonth: "2027-04",
          allowedMethods: ["cash"],
        },
      ],
      {
        safetyLevel: "no_red",
        constraints: [{ type: "max_outflow_in_month", month: "2027-04", amountSen: 300000 }],
      },
    );
    expect(capBlocked.status).toBe("ok");
    if (capBlocked.status === "ok") {
      expect(capBlocked.scheduled).toEqual([]);
      expect(capBlocked.skipped[0]?.reason).toBe("excluded_by_constraints");
    }

    // Infeasible with two required items sharing 2027-04: R1 fits, R2 blocked against partial plan with R1
    const twoReq = optimiseWishlist(
      FIXTURE_F_SETUP,
      FIXTURE_F_PLANS,
      [
        { id: "R1", name: "R1", amountSen: 100000, fixedMonth: "2027-04", allowedMethods: ["cash"], required: true, priority: 1 },
        { id: "R2", name: "R2", amountSen: 100000, fixedMonth: "2027-04", allowedMethods: ["cash"], required: true, priority: 2 },
      ],
      { safetyLevel: "no_red" },
    );
    expect(twoReq.status).toBe("infeasible");
    if (twoReq.status === "infeasible") {
      expect(twoReq.scheduled.map((s) => s.itemId)).toEqual(["R1"]);
      expect(twoReq.skipped).toEqual([
        {
          itemId: "R2",
          reason: "no_feasible_slot",
          closestMissSen: 50000,
          closestMissMonth: "2027-04",
        },
      ]);
    }
  });
});
