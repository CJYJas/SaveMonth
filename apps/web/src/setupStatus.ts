import {
  normaliseDateToMonth,
  normaliseMoney,
  type DateAssumption,
  type Setup,
  SetupSchema,
  type YearMonth,
} from "@safemonth/core";

export type SetupStatus = "missing" | "complete";

export interface SetupStatusInput {
  incomeSen?: number | null | undefined;
  fixedCostsSen?: number | null | undefined;
  bufferSen?: number | null | undefined;
  startMonth?: string | null | undefined;
}

/**
 * Pure derived setup completeness state:
 * - "complete" requires positive monthly income and non-negative fixed costs.
 * - safety cushion defaults to 0 sen ("No cushion") when omitted.
 */
export function deriveSetupStatus(
  setup: SetupStatusInput | null | undefined,
): SetupStatus {
  if (!setup) return "missing";
  if (
    typeof setup.incomeSen !== "number" ||
    !Number.isInteger(setup.incomeSen) ||
    setup.incomeSen <= 0
  ) {
    return "missing";
  }
  if (
    typeof setup.fixedCostsSen !== "number" ||
    !Number.isInteger(setup.fixedCostsSen) ||
    setup.fixedCostsSen < 0
  ) {
    return "missing";
  }
  return "complete";
}

export function currentCalendarMonth(): YearMonth {
  const now = new Date();
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}

export interface InlineBasicsFields {
  income: string;
  fixedCosts: string;
  buffer: string;
  startMonth: string;
}

export type InlineBasicsParseResult =
  | { ok: true; value: Setup; assumptions: { startMonth?: DateAssumption[] } }
  | {
      ok: false;
      errors: Partial<Record<keyof InlineBasicsFields, string>>;
    };

/**
 * Parse inline basics card inputs in integer sen.
 * - Income must be > 0 sen.
 * - Fixed costs must be >= 0 sen.
 * - Safety cushion defaults to 0 sen when left blank.
 */
export function parseInlineBasicsForm(
  fields: InlineBasicsFields,
  messages: {
    incomeRequired: string;
    fixedRequired: string;
    bufferInvalid: string;
    monthInvalid: string;
  },
): InlineBasicsParseResult {
  const errors: Partial<Record<keyof InlineBasicsFields, string>> = {};
  const assumptions: { startMonth?: DateAssumption[] } = {};

  const incomeRes = fields.income.trim()
    ? normaliseMoney(fields.income)
    : { ok: false as const, reason: messages.incomeRequired };
  if (!incomeRes.ok || incomeRes.value <= 0) {
    errors.income = messages.incomeRequired;
  }

  const fixedRes = fields.fixedCosts.trim()
    ? normaliseMoney(fields.fixedCosts)
    : { ok: false as const, reason: messages.fixedRequired };
  if (!fixedRes.ok || fixedRes.value < 0) {
    errors.fixedCosts = messages.fixedRequired;
  }

  let bufferSen = 0;
  if (fields.buffer.trim()) {
    const bufferRes = normaliseMoney(fields.buffer);
    if (!bufferRes.ok || bufferRes.value < 0) {
      errors.buffer = messages.bufferInvalid;
    } else {
      bufferSen = bufferRes.value;
    }
  }

  const rawMonth = fields.startMonth.trim() || currentCalendarMonth();
  const monthRes = normaliseDateToMonth(rawMonth);
  if (!monthRes.ok) {
    errors.startMonth = messages.monthInvalid;
  } else if (monthRes.assumptions.length > 0) {
    assumptions.startMonth = monthRes.assumptions;
  }

  if (
    errors.income ||
    errors.fixedCosts ||
    errors.buffer ||
    errors.startMonth ||
    !incomeRes.ok ||
    !fixedRes.ok ||
    !monthRes.ok
  ) {
    return { ok: false, errors };
  }

  const parsed = SetupSchema.safeParse({
    incomeSen: incomeRes.value,
    fixedCostsSen: fixedRes.value,
    bufferSen,
    startMonth: monthRes.value,
  });
  if (!parsed.success) {
    errors.income = messages.incomeRequired;
    return { ok: false, errors };
  }
  return { ok: true, value: parsed.data, assumptions };
}

const WELCOME_DISMISSED_KEY = "safemonth:welcomeDismissed:v1";

export function readWelcomeDismissed(): boolean {
  try {
    if (typeof window === "undefined" || !window.localStorage) return false;
    return window.localStorage.getItem(WELCOME_DISMISSED_KEY) === "1";
  } catch {
    return false;
  }
}

export function writeWelcomeDismissed(dismissed: boolean): void {
  try {
    if (typeof window === "undefined" || !window.localStorage) return;
    if (dismissed) {
      window.localStorage.setItem(WELCOME_DISMISSED_KEY, "1");
    } else {
      window.localStorage.removeItem(WELCOME_DISMISSED_KEY);
    }
  } catch {
    // Graceful no-op when storage is unavailable
  }
}
