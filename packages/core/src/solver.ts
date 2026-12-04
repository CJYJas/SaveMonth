import { buildSchedule } from "./engine";
import { buildWindowMonths, resolveMonthSetup, type Schedule, toMonthIndex } from "./schedule";
import type { Constraint, Plan, Purchase, Setup, YearMonth } from "./schemas";

export type InstalmentTerm = 3 | 6 | 12;

export type InterestByTermSen = Partial<Record<InstalmentTerm, number>>;

export interface PurchaseTarget {
  name: string;
  amountSen: number;
}

export interface SolverOption {
  purchase: Purchase;
  schedule: Schedule;
  totalCostSen: number;
  term: 1 | InstalmentTerm;
}

export interface SolveResult {
  options: SolverOption[];
  baselineRedMonths: YearMonth[];
  assumesZeroInterest: boolean;
}

const TERMS: ReadonlyArray<1 | InstalmentTerm> = [1, 3, 6, 12];

function satisfiesConstraints(
  schedule: Schedule,
  setup: Setup,
  term: 1 | InstalmentTerm,
  constraints: readonly Constraint[],
): boolean {
  const affectedMonths = schedule.months.filter(
    (m) => m.purchaseOutflowSen > 0,
  );
  if (affectedMonths.length === 0) {
    return false;
  }

  // Feasibility rule: no red month among affected months.
  if (affectedMonths.some((m) => m.status === "red")) {
    return false;
  }

  for (const constraint of constraints) {
    switch (constraint.type) {
      case "no_new_instalments":
        if (term > 1) return false;
        break;
      case "max_instalment_term":
        if (term > constraint.n) return false;
        break;
      case "protect_savings": {
        if (
          affectedMonths.some(
            (m) =>
              m.netSen <
              resolveMonthSetup(setup, m.month).bufferSen + constraint.amountSen,
          )
        ) {
          return false;
        }
        break;
      }
      case "max_outflow_in_month": {
        const targetMonth = schedule.months.find(
          (m) => m.month === constraint.month,
        );
        if (targetMonth && targetMonth.outflowSen > constraint.amountSen) {
          return false;
        }
        break;
      }
    }
  }

  return true;
}

/**
 * Exhaustive discrete option search over method ∈ {cash, instalment n ∈ {3, 6, 12}}
 * and startMonth ∈ 12-month window. Purely computes every candidate via buildSchedule.
 */
export function solvePurchase(
  setup: Setup,
  plans: readonly Plan[],
  target: PurchaseTarget,
  constraints: readonly Constraint[],
  interestByTermSen?: InterestByTermSen,
): SolveResult {
  if (!Number.isInteger(target.amountSen) || target.amountSen <= 0) {
    throw new Error("Purchase amountSen must be a positive integer");
  }

  const baseline = buildSchedule(setup, plans);
  const baselineRedMonths = baseline.months
    .filter((m) => m.status === "red")
    .map((m) => m.month);

  const windowMonths = buildWindowMonths(setup.startMonth, 12);
  const options: SolverOption[] = [];

  for (const term of TERMS) {
    const interestSen =
      term === 1 ? 0 : (interestByTermSen?.[term] ?? 0);
    if (!Number.isInteger(interestSen) || interestSen < 0) {
      throw new Error("Interest must be a non-negative integer");
    }

    for (const month of windowMonths) {
      const purchase: Purchase =
        term === 1
          ? {
              name: target.name,
              amountSen: target.amountSen,
              month,
              method: "cash",
            }
          : {
              name: target.name,
              amountSen: target.amountSen,
              month,
              method: "instalment",
              n: term,
              totalInterestSen: interestSen,
            };

      const schedule = buildSchedule(setup, plans, purchase);
      if (!satisfiesConstraints(schedule, setup, term, constraints)) {
        continue;
      }

      options.push({
        purchase,
        schedule,
        totalCostSen: target.amountSen + interestSen,
        term,
      });
    }
  }

  options.sort((a, b) => {
    if (a.totalCostSen !== b.totalCostSen) {
      return a.totalCostSen - b.totalCostSen;
    }
    const monthDiff =
      toMonthIndex(a.purchase.month) - toMonthIndex(b.purchase.month);
    if (monthDiff !== 0) {
      return monthDiff;
    }
    return a.term - b.term;
  });

  const assumesZeroInterest =
    !interestByTermSen ||
    ([3, 6, 12] as const).every((t) => (interestByTermSen[t] ?? 0) === 0);

  return {
    options,
    baselineRedMonths,
    assumesZeroInterest,
  };
}
