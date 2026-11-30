export type DateAssumption =
  | "slash-date-assumed-dd-mm"
  | "slash-date-mm-dd";

export type NormaliseResult<T, A extends string = never> =
  | { ok: true; value: T; assumptions: A[] }
  | { ok: false; reason: string };

export interface InstalmentValue {
  instalments?: number;
  monthlyAmountSen: number;
}

const MONTH_NAME_MAP: Readonly<Record<string, number>> = {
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

function ok<T, A extends string = never>(
  value: T,
  assumptions: A[] = [],
): NormaliseResult<T, A> {
  return { ok: true, value, assumptions };
}

function fail(reason: string): { ok: false; reason: string } {
  return { ok: false, reason };
}

function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

function daysInMonth(year: number, month: number): number {
  switch (month) {
    case 2:
      return isLeapYear(year) ? 29 : 28;
    case 4:
    case 6:
    case 9:
    case 11:
      return 30;
    default:
      return 31;
  }
}

function isValidCalendarDate(year: number, month: number, day: number): boolean {
  return (
    Number.isInteger(year) &&
    year >= 1900 &&
    year <= 2100 &&
    month >= 1 &&
    month <= 12 &&
    day >= 1 &&
    day <= daysInMonth(year, month)
  );
}

function formatYearMonth(year: number, month: number): string {
  return `${year}-${String(month).padStart(2, "0")}`;
}

/**
 * Parse a Malaysian Ringgit amount string into integer sen without floats.
 * Rejects empty, negative, or ambiguous European/grouped decimal formats.
 */
export function normaliseMoney(input: string): NormaliseResult<number> {
  const trimmed = input.trim();
  if (!trimmed) {
    return fail("Amount is empty");
  }

  // Strip optional RM or MYR prefix before inspecting numeric characters.
  const withoutCurrency = trimmed.replace(/^(?:RM|MYR)\s*/i, "").trim();
  if (!withoutCurrency) {
    return fail("Amount has currency prefix only");
  }

  if (withoutCurrency.startsWith("-") || withoutCurrency.startsWith("(")) {
    return fail("Negative amounts are not allowed");
  }

  // Accept either plain digits or valid comma-grouped thousands, plus optional 1-2 decimal digits.
  const match = /^(?:(\d+)|(\d{1,3}(?:,\d{3})+))(?:\.(\d{1,2}))?$/.exec(
    withoutCurrency,
  );
  if (!match) {
    return fail("Ambiguous or invalid money format");
  }

  const rawInt = (match[1] ?? match[2] ?? "").replace(/,/g, "");
  const rawDec = (match[3] ?? "").padEnd(2, "0");

  const ringgit = Number.parseInt(rawInt, 10);
  const sen = Number.parseInt(rawDec, 10);
  const totalSen = ringgit * 100 + sen;

  if (!Number.isSafeInteger(totalSen)) {
    return fail("Amount exceeds safe integer range");
  }

  return ok(totalSen);
}

/**
 * Parse instalment expressions like "12 x RM100" or "RM100/bulan".
 */
export function normaliseInstalment(
  input: string,
): NormaliseResult<InstalmentValue> {
  const trimmed = input.trim();
  if (!trimmed) {
    return fail("Instalment expression is empty");
  }

  const timesMatch = /^(\d+)\s*[x×]\s*(.+)$/i.exec(trimmed);
  if (timesMatch) {
    const count = Number.parseInt(timesMatch[1] ?? "", 10);
    const amountRes = normaliseMoney(timesMatch[2] ?? "");
    if (!Number.isInteger(count) || count < 1) {
      return fail("Instalment count must be at least 1");
    }
    if (!amountRes.ok) {
      return amountRes;
    }
    if (amountRes.value <= 0) {
      return fail("Monthly amount must be positive");
    }
    return ok({ instalments: count, monthlyAmountSen: amountRes.value });
  }

  const perMonthMatch =
    /^(.+?)(?:\s*\/\s*(?:bulan|bln|month|mth|mo)|\s+(?:per\s+month|sebulan))$/i.exec(
      trimmed,
    );
  if (perMonthMatch) {
    const amountRes = normaliseMoney(perMonthMatch[1] ?? "");
    if (!amountRes.ok) {
      return amountRes;
    }
    if (amountRes.value <= 0) {
      return fail("Monthly amount must be positive");
    }
    return ok({ monthlyAmountSen: amountRes.value });
  }

  return fail("Unrecognised instalment format");
}

function parseNamedDate(trimmed: string): NormaliseResult<string, DateAssumption> | null {
  // "15 Dis 2026"
  const dmy = /^(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})$/.exec(trimmed);
  if (dmy) {
    const day = Number.parseInt(dmy[1] ?? "", 10);
    const month = MONTH_NAME_MAP[(dmy[2] ?? "").toLowerCase()];
    const year = Number.parseInt(dmy[3] ?? "", 10);
    if (!month || !isValidCalendarDate(year, month, day)) {
      return fail("Invalid calendar date");
    }
    return ok(formatYearMonth(year, month));
  }

  // "Dec 15 2026" or "Dec 15, 2026"
  const mdy = /^([A-Za-z]+)\s+(\d{1,2}),?\s+(\d{4})$/.exec(trimmed);
  if (mdy) {
    const month = MONTH_NAME_MAP[(mdy[1] ?? "").toLowerCase()];
    const day = Number.parseInt(mdy[2] ?? "", 10);
    const year = Number.parseInt(mdy[3] ?? "", 10);
    if (!month || !isValidCalendarDate(year, month, day)) {
      return fail("Invalid calendar date");
    }
    return ok(formatYearMonth(year, month));
  }

  // "Dis 2026" or "Dec 2026"
  const my = /^([A-Za-z]+)\s+(\d{4})$/.exec(trimmed);
  if (my) {
    const month = MONTH_NAME_MAP[(my[1] ?? "").toLowerCase()];
    const year = Number.parseInt(my[2] ?? "", 10);
    if (!month || year < 1900 || year > 2100) {
      return fail("Invalid month/year");
    }
    return ok(formatYearMonth(year, month));
  }

  return null;
}

function parseSlashDate(trimmed: string): NormaliseResult<string, DateAssumption> | null {
  const slash = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(trimmed);
  if (!slash) {
    return null;
  }

  const first = Number.parseInt(slash[1] ?? "", 10);
  const second = Number.parseInt(slash[2] ?? "", 10);
  const year = Number.parseInt(slash[3] ?? "", 10);

  if (first === 0 || second === 0) {
    return fail("Invalid slash date");
  }

  if (first > 12) {
    return isValidCalendarDate(year, second, first)
      ? ok(formatYearMonth(year, second))
      : fail("Impossible calendar date");
  }

  if (second > 12) {
    return isValidCalendarDate(year, first, second)
      ? ok(formatYearMonth(year, first), ["slash-date-mm-dd"])
      : fail("Impossible calendar date");
  }

  // Both <= 12: equal day/month has no ambiguity; otherwise assume DD/MM and flag.
  if (!isValidCalendarDate(year, second, first)) {
    return fail("Impossible calendar date");
  }

  return first === second
    ? ok(formatYearMonth(year, second))
    : ok(formatYearMonth(year, second), ["slash-date-assumed-dd-mm"]);
}

/**
 * Parse a date or month string (English, Malay, ISO, or slash format) to YYYY-MM.
 * Ambiguous slash dates return a DD/MM or MM/DD guess with an assumption flag.
 */
export function normaliseDateToMonth(
  input: string,
): NormaliseResult<string, DateAssumption> {
  const trimmed = input.trim();
  if (!trimmed) {
    return fail("Date is empty");
  }

  // ISO YYYY-MM or YYYY-MM-DD
  const isoYm = /^(\d{4})-(\d{2})$/.exec(trimmed);
  if (isoYm) {
    const year = Number.parseInt(isoYm[1] ?? "", 10);
    const month = Number.parseInt(isoYm[2] ?? "", 10);
    if (!isValidCalendarDate(year, month, 1)) {
      return fail("Invalid YYYY-MM date");
    }
    return ok(formatYearMonth(year, month));
  }

  const isoYmd = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (isoYmd) {
    const year = Number.parseInt(isoYmd[1] ?? "", 10);
    const month = Number.parseInt(isoYmd[2] ?? "", 10);
    const day = Number.parseInt(isoYmd[3] ?? "", 10);
    if (!isValidCalendarDate(year, month, day)) {
      return fail("Impossible ISO calendar date");
    }
    return ok(formatYearMonth(year, month));
  }

  const slashResult = parseSlashDate(trimmed);
  if (slashResult) {
    return slashResult;
  }

  const namedResult = parseNamedDate(trimmed);
  if (namedResult) {
    return namedResult;
  }

  return fail("Unrecognised date format");
}
