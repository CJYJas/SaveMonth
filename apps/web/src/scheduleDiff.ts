import type {
  MonthStatus,
  Purchase,
  Schedule,
  YearMonth,
} from "@safemonth/core";
import { formatSenToRM } from "./format";

export interface ScheduleMonthDiff {
  month: YearMonth;
  beforeStatus: MonthStatus;
  afterStatus: MonthStatus;
  beforeNetSen: number;
  afterNetSen: number;
  deltaNetSen: number;
  beforeOutflowSen: number;
  afterOutflowSen: number;
}

export interface ScheduleChangedRange {
  startMonth: YearMonth;
  endMonth: YearMonth;
  monthCount: number;
  beforeStatus: MonthStatus;
  afterStatus: MonthStatus;
  beforeNetSen: number;
  afterNetSen: number;
  worstAfterNetSen: number;
  deltaNetSen: number;
  months: ScheduleMonthDiff[];
}

export interface ScheduleDiffSummary {
  headline: string;
  changedMonths: ScheduleMonthDiff[];
  ranges: ScheduleChangedRange[];
  deltaTotalCostSen: number;
  redMonthsAfter: YearMonth[];
  amberMonthsAfter: YearMonth[];
}

const STATUS_SEVERITY: Record<MonthStatus, number> = {
  green: 0,
  amber: 1,
  red: 2,
};

function worstStatus(a: MonthStatus, b: MonthStatus): MonthStatus {
  return STATUS_SEVERITY[a] >= STATUS_SEVERITY[b] ? a : b;
}

function formatRangeSpan(range: ScheduleChangedRange): string {
  return range.startMonth === range.endMonth
    ? range.startMonth
    : `${range.startMonth} to ${range.endMonth}`;
}

/**
 * Pure schedule comparison wrapper (never modifies `@safemonth/core` engine logic).
 * Groups consecutive changed months into compact ranges and builds one verdict sentence.
 */
export function computeScheduleDiff(
  baseline: Schedule,
  simulated: Schedule,
  purchase?: Purchase,
): ScheduleDiffSummary {
  const baselineByMonth = new Map(baseline.months.map((m) => [m.month, m]));
  const changedByIndex: Array<{ idx: number; diff: ScheduleMonthDiff }> = [];

  for (let i = 0; i < simulated.months.length; i += 1) {
    const after = simulated.months[i]!;
    const before = baselineByMonth.get(after.month) ?? after;
    const isChanged =
      before.netSen !== after.netSen ||
      before.outflowSen !== after.outflowSen ||
      before.status !== after.status;

    if (isChanged) {
      changedByIndex.push({
        idx: i,
        diff: {
          month: after.month,
          beforeStatus: before.status,
          afterStatus: after.status,
          beforeNetSen: before.netSen,
          afterNetSen: after.netSen,
          deltaNetSen: after.netSen - before.netSen,
          beforeOutflowSen: before.outflowSen,
          afterOutflowSen: after.outflowSen,
        },
      });
    }
  }

  const ranges: ScheduleChangedRange[] = [];
  let activeGroup: Array<{ idx: number; diff: ScheduleMonthDiff }> = [];

  function flushGroup() {
    if (activeGroup.length === 0) return;
    const first = activeGroup[0]!.diff;
    const last = activeGroup[activeGroup.length - 1]!.diff;
    let beforeS = first.beforeStatus;
    let afterS = first.afterStatus;
    let worstNet = first.afterNetSen;

    for (const item of activeGroup) {
      beforeS = worstStatus(beforeS, item.diff.beforeStatus);
      afterS = worstStatus(afterS, item.diff.afterStatus);
      if (item.diff.afterNetSen < worstNet) {
        worstNet = item.diff.afterNetSen;
      }
    }

    ranges.push({
      startMonth: first.month,
      endMonth: last.month,
      monthCount: activeGroup.length,
      beforeStatus: beforeS,
      afterStatus: afterS,
      beforeNetSen: first.beforeNetSen,
      afterNetSen: first.afterNetSen,
      worstAfterNetSen: worstNet,
      deltaNetSen: first.deltaNetSen,
      months: activeGroup.map((g) => g.diff),
    });
    activeGroup = [];
  }

  for (const entry of changedByIndex) {
    const prev = activeGroup[activeGroup.length - 1];
    if (!prev || entry.idx === prev.idx + 1) {
      activeGroup.push(entry);
    } else {
      flushGroup();
      activeGroup.push(entry);
    }
  }
  flushGroup();

  const redAfter = simulated.months.filter((m) => m.status === "red");
  const amberAfter = simulated.months.filter((m) => m.status === "amber");
  const rangeSummary =
    ranges.length > 0 ? ranges.map(formatRangeSpan).join(", ") : "your 12-month window";

  const subject = purchase ? `${purchase.name} (${formatSenToRM(purchase.amountSen)})` : "This schedule";
  let headline: string;
  if (redAfter.length > 0) {
    const worstRed = redAfter.reduce((min, cur) =>
      cur.netSen < min.netSen ? cur : min,
    );
    headline = `${subject} leaves ${redAfter.length} shortfall month${
      redAfter.length > 1 ? "s" : ""
    } (${worstRed.month} drops to ${formatSenToRM(worstRed.netSen)} across ${rangeSummary}).`;
  } else if (amberAfter.length > 0) {
    const lowest = amberAfter.reduce((min, cur) =>
      cur.netSen < min.netSen ? cur : min,
    );
    headline = `${subject} fits without a shortfall, tightening ${amberAfter.length} buffer month${
      amberAfter.length > 1 ? "s" : ""
    } (lowest ${lowest.month} at ${formatSenToRM(lowest.netSen)}).`;
  } else if (changedByIndex.length === 0) {
    headline = "All 12 months stay safe above your buffer with no change from baseline.";
  } else {
    headline = `${subject} fits safely — all 12 months stay green above your buffer across ${rangeSummary}.`;
  }

  return {
    headline,
    changedMonths: changedByIndex.map((g) => g.diff),
    ranges,
    deltaTotalCostSen: simulated.totalCostSen - baseline.totalCostSen,
    redMonthsAfter: redAfter.map((m) => m.month),
    amberMonthsAfter: amberAfter.map((m) => m.month),
  };
}

/**
 * Clamp model prose cleanly to at most `maxSentences` sentences without splitting decimal RM figures.
 */
export function clampSentences(text: string, maxSentences = 2): string {
  const clean = text.trim();
  if (!clean) return "";
  const sentences = clean.split(/(?<=[.!?])\s+(?=[A-Z\u00C0-\u024F0-9])/);
  if (sentences.length <= maxSentences) return clean;
  return sentences.slice(0, maxSentences).join(" ");
}
