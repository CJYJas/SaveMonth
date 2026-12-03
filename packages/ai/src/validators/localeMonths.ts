/**
 * Locale month tables built from the browser/Node `Intl` database (LOCALE-01).
 * Pure and stateless; never edits the core normaliser (EN+MS stay as-is there).
 *
 * Chosen Intl tags (verified in Node 24):
 * - zh: bare `zh` maximises to zh-Hans-CN; `zh-Hans-MY` renders identical
 *   simplified month names, so `zh-Hans-MY` is used to reflect Malaysian Chinese.
 * - ta: `ta-MY` (Tamil month names are identical across ta regions).
 */
export type SupportedLanguage = "en" | "ms" | "zh" | "ta";

export const SUPPORTED_LANGUAGES: readonly SupportedLanguage[] = [
  "en",
  "ms",
  "zh",
  "ta",
];

const INTL_TAGS: Record<SupportedLanguage, string> = {
  en: "en-MY",
  ms: "ms-MY",
  zh: "zh-Hans-MY",
  ta: "ta-MY",
};

export interface LocaleMonthTable {
  long: string[];
  short: string[];
}

let cachedTables: Record<SupportedLanguage, LocaleMonthTable> | null = null;

function monthsForTag(tag: string): LocaleMonthTable {
  const longFmt = new Intl.DateTimeFormat(tag, { month: "long" });
  const shortFmt = new Intl.DateTimeFormat(tag, { month: "short" });
  const long: string[] = [];
  const short: string[] = [];
  for (let m = 0; m < 12; m += 1) {
    // A mid-month date avoids any era/calendar edge cases.
    const date = new Date(Date.UTC(2026, m, 15));
    long.push(longFmt.format(date));
    short.push(shortFmt.format(date));
  }
  return { long, short };
}

export function buildLocaleMonthTables(): Record<SupportedLanguage, LocaleMonthTable> {
  if (!cachedTables) {
    cachedTables = Object.fromEntries(
      SUPPORTED_LANGUAGES.map((lang) => [lang, monthsForTag(INTL_TAGS[lang])]),
    ) as Record<SupportedLanguage, LocaleMonthTable>;
  }
  return cachedTables;
}

let matchIndex: Record<string, number> | null = null;

function buildMatchIndex(): Record<string, number> {
  if (matchIndex) return matchIndex;
  const index: Record<string, number> = {};
  // Also accept the core normaliser's EN+MS names so grounding stays backward
  // compatible with abbreviations like "Jan", "Dis".
  const extra: Array<[string, number]> = [
    ["jan", 1], ["january", 1], ["januari", 1],
    ["feb", 2], ["february", 2], ["februari", 2],
    ["mar", 3], ["march", 3], ["mac", 3],
    ["apr", 4], ["april", 4],
    ["may", 5], ["mei", 5],
    ["jun", 6], ["june", 6],
    ["jul", 7], ["july", 7], ["julai", 7],
    ["aug", 8], ["august", 8], ["ogos", 8],
    ["sep", 9], ["sept", 9], ["september", 9],
    ["oct", 10], ["october", 10], ["okt", 10], ["oktober", 10],
    ["nov", 11], ["november", 11],
    ["dec", 12], ["december", 12], ["dis", 12], ["disember", 12],
  ];
  for (const [name, num] of extra) {
    index[name] = num;
  }
  const tables = buildLocaleMonthTables();
  for (const lang of SUPPORTED_LANGUAGES) {
    tables[lang].long.forEach((name, i) => {
      index[name.toLowerCase()] = i + 1;
    });
    tables[lang].short.forEach((name, i) => {
      const key = name.toLowerCase();
      if (!(key in index)) index[key] = i + 1;
    });
  }
  matchIndex = index;
  return index;
}

/** Map a localised month name (any supported language) to 1-12, or null. */
export function matchLocaleMonth(text: string): number | null {
  const key = text.trim().toLowerCase();
  if (!key) return null;
  return buildMatchIndex()[key] ?? null;
}

/** Build the grounding alternation pattern from all supported month names. */
export function localeMonthTokenPattern(): string {
  const names = new Set<string>();
  const tables = buildLocaleMonthTables();
  for (const lang of SUPPORTED_LANGUAGES) {
    for (const name of [...tables[lang].long, ...tables[lang].short]) {
      names.add(name);
    }
  }
  // Longest first so the regex prefers "September" over "Sep".
  return [...names]
    .sort((a, b) => b.length - a.length)
    .map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
    .join("|");
}
