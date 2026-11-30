import {
  normaliseMoney,
  type Purchase,
  type Schedule,
} from "@safemonth/core";

export interface GroundingResult {
  ok: boolean;
  mismatches: string[];
}

const MONTH_NAME_NUMBER: Readonly<Record<string, number>> = {
  jan: 1,
  january: 1,
  januari: 1,
  feb: 2,
  february: 2,
  februari: 2,
  mar: 3,
  march: 3,
  mac: 3,
  apr: 4,
  april: 4,
  may: 5,
  mei: 5,
  jun: 6,
  june: 6,
  jul: 7,
  july: 7,
  julai: 7,
  aug: 8,
  august: 8,
  ogos: 8,
  sep: 9,
  sept: 9,
  september: 9,
  oct: 10,
  october: 10,
  okt: 10,
  oktober: 10,
  nov: 11,
  november: 11,
  dec: 12,
  december: 12,
  dis: 12,
  disember: 12,
};

const MONTH_TOKEN_PATTERN =
  "January|Januari|February|Februari|March|Mac|April|May|Mei|June|Jun|July|Julai|August|Ogos|September|Sept|October|Okt|Oktober|November|December|Disember|Jan|Feb|Mar|Apr|Aug|Sep|Oct|Nov|Dec|Dis";

/** Format integer sen into RM string without floats (e.g. -210000 -> "-RM 2,100.00"). */
export function formatSenToRM(sen: number): string {
  const safeSen = Math.trunc(sen);
  const isNegative = safeSen < 0;
  const digits = String(Math.abs(safeSen)).padStart(3, "0");
  const ringgit = digits.slice(0, -2).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${isNegative ? "-" : ""}RM ${ringgit}.${digits.slice(-2)}`;
}

function collectAllowedSets(
  primarySchedule: Schedule,
  extraAllowedSen: readonly number[],
  extraSchedules: readonly Schedule[],
): {
  allowedSen: Set<number>;
  allowedMonths: Set<string>;
  allowedMonthNumbers: Set<number>;
} {
  const allowedSen = new Set<number>(extraAllowedSen);
  const allowedMonths = new Set<string>();
  const allowedMonthNumbers = new Set<number>();

  for (const schedule of [primarySchedule, ...extraSchedules]) {
    allowedSen.add(schedule.totalCostSen);
    allowedSen.add(schedule.windowOutflowSen);
    for (const m of schedule.months) {
      allowedMonths.add(m.month);
      const monthPart = Number.parseInt(m.month.slice(5, 7), 10);
      if (Number.isInteger(monthPart)) {
        allowedMonthNumbers.add(monthPart);
      }
      allowedSen.add(m.incomeSen);
      allowedSen.add(m.fixedCostsSen);
      allowedSen.add(m.plansOutflowSen);
      allowedSen.add(m.purchaseOutflowSen);
      allowedSen.add(m.outflowSen);
      allowedSen.add(m.netSen);
      if (m.netSen < 0) {
        allowedSen.add(Math.abs(m.netSen));
      }
    }
  }

  return { allowedSen, allowedMonths, allowedMonthNumbers };
}

/**
 * Verify that every RM/MYR figure and month mentioned in `text`
 * matches a verified value in the engine schedule or tool results.
 */
export function verifyExplanationGrounding(
  text: string,
  schedule: Schedule,
  extraAllowedSen: readonly number[] = [],
  extraSchedules: readonly Schedule[] = [],
): GroundingResult {
  const { allowedSen, allowedMonths, allowedMonthNumbers } = collectAllowedSets(
    schedule,
    extraAllowedSen,
    extraSchedules,
  );
  const mismatches: string[] = [];

  // 1. Check every RM / MYR monetary figure.
  const rmRegex = /([-−])?\s*(?:RM|MYR)\s*([-−])?\s*(\d[\d.,]*)/gi;
  for (const match of text.matchAll(rmRegex)) {
    const raw = match[0];
    const isNegative = Boolean(match[1] || match[2]);
    const numericPart = (match[3] ?? "").replace(/[.,]+$/, "");
    const parsed = normaliseMoney(`RM${numericPart}`);
    if (!parsed.ok) {
      mismatches.push(`Unparseable amount "${raw.trim()}"`);
      continue;
    }
    const signedSen = isNegative ? -parsed.value : parsed.value;
    if (!allowedSen.has(signedSen)) {
      mismatches.push(`Ungrounded amount "${raw.trim()}"`);
    }
  }

  // 2. Check explicit YYYY-MM references.
  const ymRegex = /\b(\d{4}-\d{2})\b/g;
  for (const match of text.matchAll(ymRegex)) {
    const ym = match[1] ?? "";
    if (!allowedMonths.has(ym)) {
      mismatches.push(`Ungrounded month "${ym}"`);
    }
  }

  // 3. Check named months with explicit year (e.g. "March 2027").
  const consumedSpans: Array<[number, number]> = [];
  const monthYearRegex = new RegExp(
    `\\b(${MONTH_TOKEN_PATTERN})\\s+(\\d{4})\\b`,
    "gi",
  );
  for (const match of text.matchAll(monthYearRegex)) {
    const start = match.index ?? 0;
    consumedSpans.push([start, start + match[0].length]);
    const monthNum = MONTH_NAME_NUMBER[(match[1] ?? "").toLowerCase()];
    const year = match[2] ?? "";
    if (!monthNum) continue;
    const ym = `${year}-${String(monthNum).padStart(2, "0")}`;
    if (!allowedMonths.has(ym)) {
      mismatches.push(`Ungrounded month "${match[0]}"`);
    }
  }

  // 4. Check standalone month names (e.g. "March" or "Mac").
  const bareMonthRegex = new RegExp(`\\b(${MONTH_TOKEN_PATTERN})\\b`, "gi");
  for (const match of text.matchAll(bareMonthRegex)) {
    const pos = match.index ?? 0;
    if (consumedSpans.some(([s, e]) => pos >= s && pos < e)) {
      continue;
    }
    const monthNum = MONTH_NAME_NUMBER[(match[1] ?? "").toLowerCase()];
    if (monthNum && !allowedMonthNumbers.has(monthNum)) {
      mismatches.push(`Ungrounded month "${match[0]}"`);
    }
  }

  return {
    ok: mismatches.length === 0,
    mismatches,
  };
}

/** Deterministic fallback explanation built solely from verified core Schedule values. */
export function buildWhatIfTemplateExplanation(
  schedule: Schedule,
  purchase?: Purchase,
): string {
  const redMonths = schedule.months.filter((m) => m.status === "red");
  const amberMonths = schedule.months.filter((m) => m.status === "amber");

  const prefix = purchase
    ? `With ${purchase.name} (${formatSenToRM(purchase.amountSen)} ${purchase.method} in ${purchase.month}), `
    : "Across your 12-month schedule, ";

  if (redMonths.length > 0) {
    const redSummary = redMonths
      .map((m) => `${m.month} (net ${formatSenToRM(m.netSen)})`)
      .join(", ");
    return `${prefix}${redMonths.length} month(s) turn red: ${redSummary}. Total plan & purchase commitments: ${formatSenToRM(schedule.totalCostSen)}.`;
  }

  if (amberMonths.length > 0) {
    const amberSummary = amberMonths
      .map((m) => `${m.month} (net ${formatSenToRM(m.netSen)})`)
      .join(", ");
    return `${prefix}no months turn red, with ${amberMonths.length} amber month(s): ${amberSummary}. Total commitments: ${formatSenToRM(schedule.totalCostSen)}.`;
  }

  return `${prefix}all 12 months remain green. Total commitments: ${formatSenToRM(schedule.totalCostSen)}.`;
}

/** Deterministic summary when fixing a red month falls back to template. */
export function buildFixTemplateExplanation(
  verifiedFixes: ReadonlyArray<{ label: string; schedule: Schedule }>,
  rejectedCandidates: ReadonlyArray<{ label: string; reason: string }>,
): string {
  if (verifiedFixes.length === 0) {
    const tried =
      rejectedCandidates.length > 0
        ? ` Tried: ${rejectedCandidates.map((r) => `${r.label} (${r.reason})`).join("; ")}.`
        : "";
    return `No verified fix removes all red months without creating a new red month.${tried}`;
  }

  const best = verifiedFixes[0];
  if (!best) {
    return "No verified fix removes all red months.";
  }
  const rejectedNote =
    rejectedCandidates.length > 0
      ? ` Rejected ${rejectedCandidates.length} option(s): ${rejectedCandidates.map((r) => `${r.label} (${r.reason})`).join("; ")}.`
      : "";
  return `Verified fix: ${best.label} clears all red months (total commitments ${formatSenToRM(best.schedule.totalCostSen)}).${rejectedNote}`;
}
