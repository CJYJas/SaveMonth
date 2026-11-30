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
