import { fromMonthIndex, toMonthIndex } from "./schedule";
import type { Plan, Setup, YearMonth } from "./schemas";

export interface DebtFreeInfo {
  /** First YYYY-MM from `setup.startMonth` onward with zero active plans, or `null` if no plans are active. */
  instalmentFreeFrom: YearMonth | null;
}

/**
 * Pure insight helper deriving when existing instalment commitments clear.
 * Does not modify `engine.ts` rules.
 */
export function debtFreeInfo(
  setup: Setup,
  plans: readonly Plan[],
): DebtFreeInfo {
  if (plans.length === 0) {
    return { instalmentFreeFrom: null };
  }

  const startIdx = toMonthIndex(setup.startMonth);
  let maxLastActiveIdx: number | null = null;

  for (const plan of plans) {
    const firstIdx = toMonthIndex(plan.firstDueMonth);
    const lastIdx = firstIdx + plan.remainingInstalments - 1;
    if (lastIdx < startIdx) {
      continue;
    }
    if (maxLastActiveIdx === null || lastIdx > maxLastActiveIdx) {
      maxLastActiveIdx = lastIdx;
    }
  }

  if (maxLastActiveIdx === null) {
    return { instalmentFreeFrom: null };
  }

  return {
    instalmentFreeFrom: fromMonthIndex(maxLastActiveIdx + 1),
  };
}
