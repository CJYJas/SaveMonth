import { buildWindowMonths, type Schedule, toMonthIndex } from "./schedule";
import type { Plan, Purchase, Setup, YearMonth } from "./schemas";
import { type InstalmentTerm, solvePurchase } from "./solver";

export interface BehindProposal {
  purchase: Purchase;
  schedule: Schedule;
  totalCostSen: number;
  term: 1 | InstalmentTerm;
  /** Affected months (purchaseOutflowSen > 0) whose schedule status is "amber". */
  tightMonths: YearMonth[];
}

export interface BehindSolveResult {
  overdueAmountSen: number;
  allowedStartMonths: YearMonth[];
  baselineRedMonths: YearMonth[];
  proposals: BehindProposal[];
}

/**
 * Mode B ("I'm behind") wrapper around core `solvePurchase`.
 * Does not modify engine or solver rules: post-filters allowed starts to
 * `startMonth..startMonth+2`, re-ranks by earliest start month then shorter term,
 * and computes `tightMonths` (amber affected months) per proposal.
 */
export function solveBehindProposals(
  setup: Setup,
  plans: readonly Plan[],
  overdueAmountSen: number,
): BehindSolveResult {
  if (!Number.isInteger(overdueAmountSen) || overdueAmountSen <= 0) {
    throw new Error("Overdue amountSen must be a positive integer");
  }

  const allowedStartMonths = buildWindowMonths(setup.startMonth, 3);
  const allowedStartSet = new Set<YearMonth>(allowedStartMonths);

  const solved = solvePurchase(
    setup,
    plans,
    { name: "Overdue amount", amountSen: overdueAmountSen },
    [],
  );

  const filtered = solved.options.filter((opt) =>
    allowedStartSet.has(opt.purchase.month),
  );

  filtered.sort((a, b) => {
    const startCmp =
      toMonthIndex(a.purchase.month) - toMonthIndex(b.purchase.month);
    if (startCmp !== 0) return startCmp;
    return a.term - b.term;
  });

  const proposals: BehindProposal[] = filtered.map((opt) => ({
    purchase: opt.purchase,
    schedule: opt.schedule,
    totalCostSen: opt.totalCostSen,
    term: opt.term,
    tightMonths: opt.schedule.months
      .filter((m) => m.purchaseOutflowSen > 0 && m.status === "amber")
      .map((m) => m.month),
  }));

  return {
    overdueAmountSen,
    allowedStartMonths,
    baselineRedMonths: solved.baselineRedMonths,
    proposals,
  };
}
