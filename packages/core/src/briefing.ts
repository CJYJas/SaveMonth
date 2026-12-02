import { buildSchedule } from "./engine";
import { debtFreeInfo } from "./insights";
import { toMonthIndex } from "./schedule";
import type { Plan, Setup, YearMonth } from "./schemas";

export type BriefingStatus = "shortfall" | "tight" | "clear" | "empty";

export interface BriefingTightestMonth {
  month: YearMonth;
  netSen: number;
}

export interface BriefingPeakStack {
  month: YearMonth;
  planIds: string[];
  plansOutflowSen: number;
  /** Integer tenths of a percent (e.g. 325 means 32.5%). */
  incomeShareTenthsPct: number;
}

export interface ProactiveBriefing {
  status: BriefingStatus;
  redMonths: YearMonth[];
  amberMonths: YearMonth[];
  tightest: BriefingTightestMonth | null;
  peakStack: BriefingPeakStack | null;
  instalmentFreeFrom: YearMonth | null;
}

function computeIncomeShareTenthsPct(
  plansOutflowSen: number,
  incomeSen: number,
): number {
  if (incomeSen <= 0 || plansOutflowSen <= 0) return 0;
  const numerator = BigInt(plansOutflowSen) * 1000n * 2n + BigInt(incomeSen);
  const denominator = BigInt(incomeSen) * 2n;
  return Number(numerator / denominator);
}

/**
 * Pure proactive schedule briefing wrapping `buildSchedule` and `debtFreeInfo`.
 * Does not modify `engine.ts`; all money is integer sen and share is integer tenths of a percent.
 */
export function buildBriefing(
  setup: Setup,
  plans: readonly Plan[],
): ProactiveBriefing {
  const schedule = buildSchedule(setup, plans);
  const { instalmentFreeFrom } = debtFreeInfo(setup, plans);

  const redMonths: YearMonth[] = [];
  const amberMonths: YearMonth[] = [];
  let tightest: BriefingTightestMonth | null = null;

  for (const m of schedule.months) {
    if (m.status === "red") redMonths.push(m.month);
    if (m.status === "amber") amberMonths.push(m.month);
    if (tightest === null || m.netSen < tightest.netSen) {
      tightest = { month: m.month, netSen: m.netSen };
    }
  }

  if (plans.length === 0) {
    return {
      status: "empty",
      redMonths,
      amberMonths,
      tightest,
      peakStack: null,
      instalmentFreeFrom: null,
    };
  }

  const planRanges = plans.map((plan) => {
    const firstIdx = toMonthIndex(plan.firstDueMonth);
    const lastIdx = firstIdx + plan.remainingInstalments - 1;
    return { plan, firstIdx, lastIdx };
  });

  let peakStack: BriefingPeakStack | null = null;
  for (const m of schedule.months) {
    const mIdx = toMonthIndex(m.month);
    const activeIds: string[] = [];
    for (const { plan, firstIdx, lastIdx } of planRanges) {
      if (mIdx >= firstIdx && mIdx <= lastIdx) {
        activeIds.push(plan.id);
      }
    }
    if (activeIds.length === 0) continue;

    if (
      peakStack === null ||
      activeIds.length > peakStack.planIds.length ||
      (activeIds.length === peakStack.planIds.length &&
        m.plansOutflowSen > peakStack.plansOutflowSen)
    ) {
      peakStack = {
        month: m.month,
        planIds: activeIds,
        plansOutflowSen: m.plansOutflowSen,
        incomeShareTenthsPct: computeIncomeShareTenthsPct(
          m.plansOutflowSen,
          setup.incomeSen,
        ),
      };
    }
  }

  const status: BriefingStatus =
    redMonths.length > 0
      ? "shortfall"
      : amberMonths.length > 0
        ? "tight"
        : "clear";

  return {
    status,
    redMonths,
    amberMonths,
    tightest,
    peakStack,
    instalmentFreeFrom,
  };
}
