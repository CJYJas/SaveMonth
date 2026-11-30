import {
  type DateAssumption,
  normaliseDateToMonth,
  normaliseMoney,
  type Plan,
  PlanSchema,
  type Setup,
  SetupSchema,
} from "@safemonth/core";

export interface SetupFormFields {
  income: string;
  fixedCosts: string;
  buffer: string;
  startMonth: string;
}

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

/** Parse and validate manual Setup form strings into integer-sen Setup via core. */
export function parseSetupForm(fields: SetupFormFields): SetupFormResult {
  const errors: Partial<Record<keyof SetupFormFields, string>> = {};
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

  if (
    !incomeRes.ok ||
    !fixedRes.ok ||
    !bufferRes.ok ||
    !monthRes.ok
  ) {
    return { ok: false, errors, assumptions };
  }

  const parsed = SetupSchema.safeParse({
    incomeSen: incomeRes.value,
    fixedCostsSen: fixedRes.value,
    bufferSen: bufferRes.value,
    startMonth: monthRes.value,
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
