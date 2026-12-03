import type { YearMonth } from "@safemonth/core";

/**
 * Format integer sen into a Malaysian Ringgit display string without floats.
 * Example: 90000 -> "RM 900.00", -210000 -> "-RM 2,100.00".
 */
export function formatSenToRM(sen: number): string {
  const safeSen = Math.trunc(sen);
  const isNegative = safeSen < 0;
  const absDigits = String(Math.abs(safeSen)).padStart(3, "0");
  const ringgitRaw = absDigits.slice(0, -2);
  const senPart = absDigits.slice(-2);
  const grouped = ringgitRaw.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${isNegative ? "-" : ""}RM ${grouped}.${senPart}`;
}

/**
 * Format non-negative integer sen as a plain decimal input string without floats.
 * Example: 400000 -> "4000.00".
 */
export function formatSenInput(sen: number): string {
  const safeSen = Math.max(0, Math.trunc(sen));
  const digits = String(safeSen).padStart(3, "0");
  return `${digits.slice(0, -2)}.${digits.slice(-2)}`;
}

/**
 * Format YYYY-MM as a localized month name (e.g. "March", "Mac", "3月", "மார்ச்") using Intl.
 */
export function formatMonthName(
  ym: YearMonth,
  intlLocale = "en-MY",
): string {
  const [yearStr, monthStr] = ym.split("-");
  const year = Number.parseInt(yearStr ?? "", 10);
  const month = Number.parseInt(monthStr ?? "", 10);
  if (!Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12) {
    return ym;
  }
  try {
    return new Intl.DateTimeFormat(intlLocale, {
      month: "long",
      timeZone: "UTC",
    }).format(new Date(Date.UTC(year, month - 1, 1)));
  } catch {
    return ym;
  }
}

/**
 * Format YYYY-MM with localized month name and year (e.g. "December 2026", "Disember 2026").
 */
export function formatMonthYear(
  ym: YearMonth,
  intlLocale = "en-MY",
): string {
  const [yearStr, monthStr] = ym.split("-");
  const year = Number.parseInt(yearStr ?? "", 10);
  const month = Number.parseInt(monthStr ?? "", 10);
  if (!Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12) {
    return ym;
  }
  try {
    return new Intl.DateTimeFormat(intlLocale, {
      month: "long",
      year: "numeric",
      timeZone: "UTC",
    }).format(new Date(Date.UTC(year, month - 1, 1)));
  } catch {
    return ym;
  }
}
