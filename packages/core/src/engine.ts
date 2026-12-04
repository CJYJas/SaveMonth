import {
  buildWindowMonths,
  type MonthStatus,
  resolveMonthSetup,
  type Schedule,
  type ScheduleMonth,
  toMonthIndex,
} from "./schedule";
import type { Plan, Purchase, Setup, YearMonth } from "./schemas";

export type PrepayResult =
  | { ok: true; plans: Plan[] }
  | { ok: false; reason: string };

/**
 * Split `totalCostSen` into `n` integer parts, rounding each down to whole sen
 * and adding any remainder to the final part.
 */
export function splitInstalments(totalCostSen: number, n: number): number[] {
  if (!Number.isInteger(totalCostSen) || totalCostSen < 0) {
    throw new Error("totalCostSen must be a non-negative integer");
  }
  if (!Number.isInteger(n) || n < 1) {
    throw new Error("n must be an integer >= 1");
  }

  const basePart = Math.floor(totalCostSen / n);
  const remainder = totalCostSen - basePart * n;
  const parts: number[] = [];

  for (let i = 0; i < n; i += 1) {
    parts.push(i === n - 1 ? basePart + remainder : basePart);
  }
  return parts;
}

function classifyStatus(netSen: number, bufferSen: number): MonthStatus {
  if (netSen >= bufferSen) {
    return "green";
  }
  if (netSen >= 0) {
    return "amber";
  }
  return "red";
}

function getPurchaseTotalCostSen(purchase: Purchase): number {
  if (purchase.method === "cash") {
    return purchase.amountSen;
  }
  return purchase.amountSen + (purchase.totalInterestSen ?? 0);
}

/**
 * Purely transform `plans` by prepaying `planId` in `month`.
 * Instalments due before `month` remain scheduled; instalments from `max(month, firstDue)`
 * through `lastDue` collapse into a single lump-sum plan in `month`.
 */
export function prepayPlan(
  plans: readonly Plan[],
  planId: string,
  month: YearMonth,
  startMonth?: YearMonth,
): PrepayResult {
  const prepayIdx = toMonthIndex(month);
  if (startMonth !== undefined && prepayIdx < toMonthIndex(startMonth)) {
    return {
      ok: false,
      reason: "Prepayment month cannot be before startMonth",
    };
  }

  const target = plans.find((p) => p.id === planId);
  if (!target) {
    return { ok: false, reason: `Plan "${planId}" not found` };
  }

  const firstIdx = toMonthIndex(target.firstDueMonth);
  const lastIdx = firstIdx + target.remainingInstalments - 1;

  if (prepayIdx > lastIdx) {
    return {
      ok: false,
      reason: `Plan "${planId}" has already ended by ${month}`,
    };
  }

  const effectiveStartIdx = Math.max(prepayIdx, firstIdx);
  const lumpInstalments = lastIdx - effectiveStartIdx + 1;
  const lumpAmountSen = lumpInstalments * target.monthlyAmountSen;

  const nextPlans: Plan[] = [];
  for (const plan of plans) {
    if (plan.id !== planId) {
      nextPlans.push({ ...plan });
      continue;
    }

    if (prepayIdx > firstIdx) {
      nextPlans.push({
        ...plan,
        remainingInstalments: prepayIdx - firstIdx,
      });
    }

    nextPlans.push({
      id: `${plan.id}:prepay`,
      name: `${plan.name} (prepaid)`,
      monthlyAmountSen: lumpAmountSen,
      remainingInstalments: 1,
      firstDueMonth: month,
    });
  }

  return { ok: true, plans: nextPlans };
}

/**
 * Pure 12-month cash-flow engine.
 * All money values are integer sen; does not mutate inputs or read clock/randomness.
 */
export function buildSchedule(
  setup: Setup,
  plans: readonly Plan[],
  purchase?: Purchase,
): Schedule {
  const startIdx = toMonthIndex(setup.startMonth);

  let purchaseIdx = -1;
  let purchaseParts: number[] = [];
  if (purchase) {
    purchaseIdx = toMonthIndex(purchase.month);
    if (purchaseIdx < startIdx) {
      throw new Error("purchase.month must be >= setup.startMonth");
    }
    purchaseParts =
      purchase.method === "cash"
        ? [purchase.amountSen]
        : splitInstalments(getPurchaseTotalCostSen(purchase), purchase.n);
  }

  const planRanges = plans.map((plan) => {
    const firstIdx = toMonthIndex(plan.firstDueMonth);
    const lastIdx = firstIdx + plan.remainingInstalments - 1;
    return { plan, firstIdx, lastIdx };
  });

  const windowMonths = buildWindowMonths(setup.startMonth, 12);
  const months: ScheduleMonth[] = [];
  let windowOutflowSen = 0;

  for (const month of windowMonths) {
    const monthIdx = toMonthIndex(month);

    let plansOutflowSen = 0;
    for (const { plan, firstIdx, lastIdx } of planRanges) {
      if (monthIdx >= firstIdx && monthIdx <= lastIdx) {
        plansOutflowSen += plan.monthlyAmountSen;
      }
    }

    let purchaseOutflowSen = 0;
    if (purchase) {
      const offset = monthIdx - purchaseIdx;
      if (offset >= 0 && offset < purchaseParts.length) {
        purchaseOutflowSen = purchaseParts[offset] ?? 0;
      }
    }

    const resolved = resolveMonthSetup(setup, month);
    const outflowSen =
      resolved.fixedCostsSen + plansOutflowSen + purchaseOutflowSen;
    const netSen = resolved.incomeSen - outflowSen;
    windowOutflowSen += outflowSen;

    months.push({
      month,
      incomeSen: resolved.incomeSen,
      fixedCostsSen: resolved.fixedCostsSen,
      plansOutflowSen,
      purchaseOutflowSen,
      outflowSen,
      netSen,
      status: classifyStatus(netSen, resolved.bufferSen),
    });
  }

  let totalCostSen = 0;
  for (const { plan, firstIdx, lastIdx } of planRanges) {
    const counted = Math.max(0, lastIdx - Math.max(firstIdx, startIdx) + 1);
    totalCostSen += counted * plan.monthlyAmountSen;
  }
  if (purchase) {
    totalCostSen += getPurchaseTotalCostSen(purchase);
  }

  return {
    months,
    totalCostSen,
    windowOutflowSen,
  };
}
