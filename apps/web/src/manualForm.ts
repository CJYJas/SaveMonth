import {
  buildWindowMonths,
  type DateAssumption,
  type MonthOverride,
  normaliseDateToMonth,
  normaliseMoney,
  type Plan,
  PlanSchema,
  type Setup,
  SetupSchema,
  type YearMonth,
} from "@safemonth/core";

export interface SetupFormFields {
  income: string;
  fixedCosts: string;
  buffer: string;
  startMonth: string;
}

export interface MonthlyOverrideFields {
  monthlyIncome: string;
  fixedExpenses: string;
  safetyBuffer: string;
}

export type MonthlyOverrideErrors = Partial<
  Record<keyof MonthlyOverrideFields, string>
>;

export interface PlanFormFields {
  name: string;
  monthlyAmount: string;
  remainingInstalments: string;
  firstDueMonth: string;
}

export type SetupFormResult =
  | { ok: true; value: Setup; assumptions: { startMonth?: DateAssumption[] } }
  | {
      ok: false;
      errors: Partial<Record<keyof SetupFormFields, string>>;
      overrideErrors?: Record<YearMonth, MonthlyOverrideErrors>;
      assumptions: { startMonth?: DateAssumption[] };
    };

export type PlanFormResult =
  | {
      ok: true;
      value: Plan;
      assumptions: { firstDueMonth?: DateAssumption[] };
    }
  | {
      ok: false;
      errors: Partial<Record<keyof PlanFormFields, string>>;
      assumptions: { firstDueMonth?: DateAssumption[] };
    };

/** Remove empty entries and any months outside `allowedMonths`, returning `undefined` when none remain. */
export function pruneMonthlyOverrides(
  overrides: Readonly<Record<string, MonthOverride | undefined>> | undefined,
  allowedMonths?: ReadonlySet<YearMonth>,
): Record<YearMonth, MonthOverride> | undefined {
  if (!overrides) return undefined;
  const cleaned: Record<YearMonth, MonthOverride> = {};
  for (const [ym, raw] of Object.entries(overrides)) {
    if (!raw) continue;
    if (allowedMonths && !allowedMonths.has(ym)) continue;
    const entry: MonthOverride = {
      ...(raw.monthlyIncomeSen !== undefined
        ? { monthlyIncomeSen: raw.monthlyIncomeSen }
        : {}),
      ...(raw.fixedExpensesSen !== undefined
        ? { fixedExpensesSen: raw.fixedExpensesSen }
        : {}),
      ...(raw.safetyBufferSen !== undefined
        ? { safetyBufferSen: raw.safetyBufferSen }
        : {}),
    };
    if (Object.keys(entry).length > 0) {
      cleaned[ym] = entry;
    }
  }
  return Object.keys(cleaned).length > 0 ? cleaned : undefined;
}

/** Parse and validate manual Setup form strings (plus optional 12-month overrides) into integer-sen Setup via core. */
export function parseSetupForm(
  fields: SetupFormFields,
  overrideDrafts?: Readonly<Record<string, MonthlyOverrideFields>>,
  invalidOverrideMessage?: string,
): SetupFormResult {
  const errors: Partial<Record<keyof SetupFormFields, string>> = {};
  const overrideErrors: Record<YearMonth, MonthlyOverrideErrors> = {};
  const assumptions: { startMonth?: DateAssumption[] } = {};

  const incomeRes = normaliseMoney(fields.income);
  if (!incomeRes.ok) {
    errors.income = incomeRes.reason;
  }

  const fixedRes = normaliseMoney(fields.fixedCosts);
  if (!fixedRes.ok) {
    errors.fixedCosts = fixedRes.reason;
  }

  const bufferRes = normaliseMoney(fields.buffer);
  if (!bufferRes.ok) {
    errors.buffer = bufferRes.reason;
  }

  const monthRes = normaliseDateToMonth(fields.startMonth);
  if (!monthRes.ok) {
    errors.startMonth = monthRes.reason;
  } else if (monthRes.assumptions.length > 0) {
    assumptions.startMonth = monthRes.assumptions;
  }

  const windowSet = monthRes.ok
    ? new Set(buildWindowMonths(monthRes.value, 12))
    : undefined;
  const parsedOverrides: Record<YearMonth, MonthOverride> = {};

  if (overrideDrafts) {
    const parseOptMoney = (
      raw: string,
      ym: YearMonth,
      field: keyof MonthlyOverrideFields,
    ): number | undefined => {
      const trimmed = raw.trim();
      if (!trimmed) return undefined;
      const res = normaliseMoney(trimmed);
      if (!res.ok) {
        overrideErrors[ym] = {
          ...(overrideErrors[ym] ?? {}),
          [field]: invalidOverrideMessage ?? res.reason,
        };
        return undefined;
      }
      return res.value;
    };

    for (const [ym, draft] of Object.entries(overrideDrafts)) {
      if (windowSet && !windowSet.has(ym)) continue;
      const monthlyIncomeSen = parseOptMoney(
        draft.monthlyIncome,
        ym,
        "monthlyIncome",
      );
      const fixedExpensesSen = parseOptMoney(
        draft.fixedExpenses,
        ym,
        "fixedExpenses",
      );
      const safetyBufferSen = parseOptMoney(
        draft.safetyBuffer,
        ym,
        "safetyBuffer",
      );
      if (
        monthlyIncomeSen !== undefined ||
        fixedExpensesSen !== undefined ||
        safetyBufferSen !== undefined
      ) {
        parsedOverrides[ym] = {
          ...(monthlyIncomeSen !== undefined ? { monthlyIncomeSen } : {}),
          ...(fixedExpensesSen !== undefined ? { fixedExpensesSen } : {}),
          ...(safetyBufferSen !== undefined ? { safetyBufferSen } : {}),
        };
      }
    }
  }

  const hasOverrideErrors = Object.keys(overrideErrors).length > 0;
  if (
    !incomeRes.ok ||
    !fixedRes.ok ||
    !bufferRes.ok ||
    !monthRes.ok ||
    hasOverrideErrors
  ) {
    return {
      ok: false,
      errors,
      ...(hasOverrideErrors ? { overrideErrors } : {}),
      assumptions,
    };
  }

  const cleanedOverrides = pruneMonthlyOverrides(parsedOverrides, windowSet);
  const parsed = SetupSchema.safeParse({
    incomeSen: incomeRes.value,
    fixedCostsSen: fixedRes.value,
    bufferSen: bufferRes.value,
    startMonth: monthRes.value,
    ...(cleanedOverrides ? { monthlyOverrides: cleanedOverrides } : {}),
  });

  if (!parsed.success) {
    errors.income = parsed.error.issues[0]?.message ?? "Invalid setup values";
    return { ok: false, errors, assumptions };
  }

  return { ok: true, value: parsed.data, assumptions };
}

/** Parse and validate manual Plan form strings into an integer-sen Plan via core. */
export function parsePlanForm(
  fields: PlanFormFields,
  id: string,
): PlanFormResult {
  const errors: Partial<Record<keyof PlanFormFields, string>> = {};
  const assumptions: { firstDueMonth?: DateAssumption[] } = {};

  const trimmedName = fields.name.trim();
  if (!trimmedName) {
    errors.name = "Plan name is required";
  }

  const amountRes = normaliseMoney(fields.monthlyAmount);
  if (!amountRes.ok) {
    errors.monthlyAmount = amountRes.reason;
  } else if (amountRes.value <= 0) {
    errors.monthlyAmount = "Monthly amount must be greater than RM 0";
  }

  const trimmedCount = fields.remainingInstalments.trim();
  const isPositiveInt = /^\d+$/.test(trimmedCount);
  const count = isPositiveInt ? Number.parseInt(trimmedCount, 10) : 0;
  if (!isPositiveInt || count < 1) {
    errors.remainingInstalments = "Enter a whole number of instalments (>= 1)";
  }

  const dueRes = normaliseDateToMonth(fields.firstDueMonth);
  if (!dueRes.ok) {
    errors.firstDueMonth = dueRes.reason;
  } else if (dueRes.assumptions.length > 0) {
    assumptions.firstDueMonth = dueRes.assumptions;
  }

  if (
    !trimmedName ||
    !amountRes.ok ||
    amountRes.value <= 0 ||
    !isPositiveInt ||
    count < 1 ||
    !dueRes.ok
  ) {
    return { ok: false, errors, assumptions };
  }

  const parsed = PlanSchema.safeParse({
    id,
    name: trimmedName,
    monthlyAmountSen: amountRes.value,
    remainingInstalments: count,
    firstDueMonth: dueRes.value,
  });

  if (!parsed.success) {
    errors.name = parsed.error.issues[0]?.message ?? "Invalid plan values";
    return { ok: false, errors, assumptions };
  }

  return { ok: true, value: parsed.data, assumptions };
}
