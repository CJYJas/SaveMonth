import {
  normaliseMoney,
  type Purchase,
  type Schedule,
} from "@safemonth/core";
import {
  localeMonthTokenPattern,
  matchLocaleMonth,
  type SupportedLanguage,
} from "./localeMonths";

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

function monthNumberForToken(token: string): number | null {
  const mapped = MONTH_NAME_NUMBER[token.toLowerCase()];
  if (mapped) return mapped;
  return matchLocaleMonth(token);
}

function monthTokenPattern(): string {
  return `${MONTH_TOKEN_PATTERN}|${localeMonthTokenPattern()}`;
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

  // 3. Check named months with explicit year (e.g. "March 2027", "三月 2027").
  const consumedSpans: Array<[number, number]> = [];
  const monthYearRegex = new RegExp(
    `(${monthTokenPattern()})\\s*(\\d{4})\\b`,
    "gi",
  );
  for (const match of text.matchAll(monthYearRegex)) {
    const start = match.index ?? 0;
    consumedSpans.push([start, start + match[0].length]);
    const monthNum = monthNumberForToken(match[1] ?? "");
    const year = match[2] ?? "";
    if (!monthNum) continue;
    const ym = `${year}-${String(monthNum).padStart(2, "0")}`;
    if (!allowedMonths.has(ym)) {
      mismatches.push(`Ungrounded month "${match[0]}"`);
    }
  }

  // 4. Check standalone month names (e.g. "March", "Mac", "三月", "மார்ச்").
  const bareMonthRegex = new RegExp(`(${monthTokenPattern()})`, "gi");
  for (const match of text.matchAll(bareMonthRegex)) {
    const pos = match.index ?? 0;
    if (consumedSpans.some(([s, e]) => pos >= s && pos < e)) {
      continue;
    }
    const monthNum = monthNumberForToken(match[1] ?? "");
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
  language: SupportedLanguage = "en",
): string {
  const redMonths = schedule.months.filter((m) => m.status === "red");
  const amberMonths = schedule.months.filter((m) => m.status === "amber");

  const prefix = purchase
    ? TEMPLATE_WITH_PURCHASE[language](
        purchase.name,
        formatSenToRM(purchase.amountSen),
        purchase.method,
        purchase.month,
      )
    : TEMPLATE_WITHOUT_PURCHASE[language];

  if (redMonths.length > 0) {
    const redSummary = redMonths
      .map((m) => `${m.month} (net ${formatSenToRM(m.netSen)})`)
      .join(", ");
    return `${prefix}${TEMPLATE_RED[language](redMonths.length, redSummary, formatSenToRM(schedule.totalCostSen))}`;
  }

  if (amberMonths.length > 0) {
    const amberSummary = amberMonths
      .map((m) => `${m.month} (net ${formatSenToRM(m.netSen)})`)
      .join(", ");
    return `${prefix}${TEMPLATE_AMBER[language](amberMonths.length, amberSummary, formatSenToRM(schedule.totalCostSen))}`;
  }

  return `${prefix}${TEMPLATE_GREEN[language](formatSenToRM(schedule.totalCostSen))}`;
}

const TEMPLATE_WITH_PURCHASE: Record<
  SupportedLanguage,
  (name: string, rm: string, method: string, month: string) => string
> = {
  en: (name, rm, method, month) =>
    `With ${name} (${rm} ${method} in ${month}), `,
  ms: (name, rm, method, month) =>
    `Dengan ${name} (${rm} ${method} pada ${month}), `,
  zh: (name, rm, method, month) =>
    `若在${month}以${method}方式购买${name}（${rm}），`,
  ta: (name, rm, method, month) =>
    `${month} மாதத்தில் ${name} (${rm} ${method}) வாங்கினால், `,
};

const TEMPLATE_WITHOUT_PURCHASE: Record<SupportedLanguage, string> = {
  en: "Across your 12-month schedule, ",
  ms: "Merentasi jadual 12 bulan anda, ",
  zh: "纵观您的12个月计划，",
  ta: "உங்கள் 12 மாத திட்டத்தில், ",
};

const TEMPLATE_RED: Record<
  SupportedLanguage,
  (count: number, summary: string, total: string) => string
> = {
  en: (c, s, t) =>
    `${c} month(s) turn red: ${s}. Total plan & purchase commitments: ${t}.`,
  ms: (c, s, t) =>
    `${c} bulan menjadi merah: ${s}. Jumlah komitmen plan & pembelian: ${t}.`,
  zh: (c, s, t) => `${c} 个月变成红色：${s}。计划与购买总承诺：${t}。`,
  ta: (c, s, t) => `${c} மாதங்கள் சிவப்பாக மாறுகின்றன: ${s}. மொத்த கடமைகள்: ${t}.`,
};

const TEMPLATE_AMBER: Record<
  SupportedLanguage,
  (count: number, summary: string, total: string) => string
> = {
  en: (c, s, t) =>
    `no months turn red, with ${c} amber month(s): ${s}. Total commitments: ${t}.`,
  ms: (c, s, t) =>
    `tiada bulan merah, dengan ${c} bulan ambar: ${s}. Jumlah komitmen: ${t}.`,
  zh: (c, s, t) => `没有月份变红，${c} 个月为黄色：${s}。总承诺：${t}。`,
  ta: (c, s, t) =>
    `சிவப்பு மாதங்கள் இல்லை, ${c} மாதங்கள் அம்பர்: ${s}. மொத்த கடமைகள்: ${t}.`,
};

const TEMPLATE_GREEN: Record<SupportedLanguage, (total: string) => string> = {
  en: (t) => `all 12 months remain green. Total commitments: ${t}.`,
  ms: (t) => `kesemua 12 bulan kekal hijau. Jumlah komitmen: ${t}.`,
  zh: (t) => `全部12个月保持绿色。总承诺：${t}。`,
  ta: (t) => `அனைத்து 12 மாதங்களும் பச்சையாக உள்ளன. மொத்த கடமைகள்: ${t}.`,
};

/** Deterministic summary when fixing a red month falls back to template. */
export function buildFixTemplateExplanation(
  verifiedFixes: ReadonlyArray<{ label: string; schedule: Schedule }>,
  rejectedCandidates: ReadonlyArray<{ label: string; reason: string }>,
  language: SupportedLanguage = "en",
): string {
  if (verifiedFixes.length === 0) {
    const tried =
      rejectedCandidates.length > 0
        ? ` ${FIX_TEMPLATE_TRIED[language]}${rejectedCandidates.map((r) => `${r.label} (${r.reason})`).join("; ")}.`
        : FIX_TEMPLATE_NO_FIX[language];
    return tried;
  }

  const best = verifiedFixes[0];
  if (!best) {
    return FIX_TEMPLATE_NO_FIX[language];
  }
  const rejectedNote =
    rejectedCandidates.length > 0
      ? ` ${FIX_TEMPLATE_REJECTED[language](rejectedCandidates.length, rejectedCandidates.map((r) => `${r.label} (${r.reason})`).join("; "))}`
      : "";
  return `${FIX_TEMPLATE_VERIFIED[language](best.label, formatSenToRM(best.schedule.totalCostSen))}${rejectedNote}`;
}

const FIX_TEMPLATE_NO_FIX: Record<SupportedLanguage, string> = {
  en: "No verified fix removes all red months without creating a new red month.",
  ms: "Tiada pembetulan disahkan membuang semua bulan merah tanpa mencipta bulan merah baharu.",
  zh: "没有经验证的修复能在不产生新红色月份的情况下消除所有红色月份。",
  ta: "புதிய சிவப்பு மாதத்தை உருவாக்காமல் அனைத்து சிவப்பு மாதங்களையும் அகற்ற சரிபார்க்கப்பட்ட தீர்வு இல்லை.",
};

const FIX_TEMPLATE_TRIED: Record<SupportedLanguage, string> = {
  en: "Tried: ",
  ms: "Dicuba: ",
  zh: "已尝试：",
  ta: "முயற்சிக்கப்பட்டது: ",
};

const FIX_TEMPLATE_VERIFIED: Record<
  SupportedLanguage,
  (label: string, total: string) => string
> = {
  en: (label, total) =>
    `Verified fix: ${label} clears all red months (total commitments ${total}).`,
  ms: (label, total) =>
    `Pembetulan disahkan: ${label} membuang semua bulan merah (jumlah komitmen ${total}).`,
  zh: (label, total) => `经验证的修复：${label}消除所有红色月份（总承诺 ${total}）。`,
  ta: (label, total) =>
    `சரிபார்க்கப்பட்ட தீர்வு: ${label} அனைத்து சிவப்பு மாதங்களையும் அகற்றுகிறது (மொத்த கடமைகள் ${total}).`,
};

const FIX_TEMPLATE_REJECTED: Record<
  SupportedLanguage,
  (count: number, list: string) => string
> = {
  en: (c, list) => ` Rejected ${c} option(s): ${list}.`,
  ms: (c, list) => ` ${c} pilihan ditolak: ${list}.`,
  zh: (c, list) => ` 拒绝了 ${c} 个选项：${list}。`,
  ta: (c, list) => ` ${c} விருப்பங்கள் நிராகரிக்கப்பட்டன: ${list}.`,
};
