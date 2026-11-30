import type { YearMonth } from "./schemas";

export type MonthStatus = "green" | "amber" | "red";

export interface ScheduleMonth {
  month: YearMonth;
  incomeSen: number;
  fixedCostsSen: number;
  plansOutflowSen: number;
  purchaseOutflowSen: number;
  outflowSen: number;
  netSen: number;
  status: MonthStatus;
}

export interface Schedule {
  months: ScheduleMonth[];
  totalCostSen: number;
  windowOutflowSen: number;
}

/** Convert YYYY-MM into a monotonic zero-based month index for integer arithmetic. */
export function toMonthIndex(ym: YearMonth): number {
  const [yearStr, monthStr] = ym.split("-");
  const year = Number.parseInt(yearStr ?? "", 10);
  const month = Number.parseInt(monthStr ?? "", 10);
  return year * 12 + (month - 1);
}

/** Convert a monotonic month index back to YYYY-MM. */
export function fromMonthIndex(index: number): YearMonth {
  const year = Math.floor(index / 12);
  const month = (index % 12) + 1;
  return `${year}-${String(month).padStart(2, "0")}`;
}

/** Build `count` consecutive YYYY-MM strings starting at `startMonth`. */
export function buildWindowMonths(
  startMonth: YearMonth,
  count = 12,
): YearMonth[] {
  const startIdx = toMonthIndex(startMonth);
  const months: YearMonth[] = [];
  for (let i = 0; i < count; i += 1) {
    months.push(fromMonthIndex(startIdx + i));
  }
  return months;
}
