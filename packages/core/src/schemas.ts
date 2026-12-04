import { z } from "zod";

/** Calendar month string in YYYY-MM format (e.g. "2026-12"). */
export const YearMonthSchema = z
  .string()
  .regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Expected YYYY-MM month format");

export type YearMonth = z.infer<typeof YearMonthSchema>;

/** Optional per-month budget adjustments keyed by YYYY-MM (integer sen). */
export const MonthOverrideSchema = z.object({
  monthlyIncomeSen: z.number().int().nonnegative().optional(),
  fixedExpensesSen: z.number().int().nonnegative().optional(),
  safetyBufferSen: z.number().int().nonnegative().optional(),
});

export type MonthOverride = z.infer<typeof MonthOverrideSchema>;

/** Baseline monthly cash-flow setup; all monetary amounts are integer sen. */
export const SetupSchema = z.object({
  incomeSen: z.number().int().nonnegative(),
  fixedCostsSen: z.number().int().nonnegative(),
  bufferSen: z.number().int().nonnegative(),
  startMonth: YearMonthSchema,
  monthlyOverrides: z.record(YearMonthSchema, MonthOverrideSchema).optional(),
});

export type Setup = z.infer<typeof SetupSchema>;

/** Existing instalment or BNPL plan; remainingInstalments counts the firstDueMonth. */
export const PlanSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  monthlyAmountSen: z.number().int().positive(),
  remainingInstalments: z.number().int().min(1),
  firstDueMonth: YearMonthSchema,
});

export type Plan = z.infer<typeof PlanSchema>;

/** Candidate purchase paid either upfront as cash or split over n >= 2 instalments. */
export const PurchaseSchema = z.discriminatedUnion("method", [
  z.object({
    name: z.string().min(1),
    amountSen: z.number().int().positive(),
    month: YearMonthSchema,
    method: z.literal("cash"),
  }),
  z.object({
    name: z.string().min(1),
    amountSen: z.number().int().positive(),
    month: YearMonthSchema,
    method: z.literal("instalment"),
    n: z.number().int().min(2),
    totalInterestSen: z.number().int().min(0).default(0),
  }),
]);

export type Purchase = z.infer<typeof PurchaseSchema>;

/**
 * User constraint for option search.
 *
 * Interpretations recorded per ENGINE_SPEC:
 * - `max_outflow_in_month` caps total monthly outflow:
 *   `outflow(m) = fixedCostsSen + sum(activePlans(m)) + purchaseOutflow(m) <= amountSen`.
 * - `protect_savings` sets spare-money threshold `bufferSen + amountSen` on affected months (`purchaseOutflowSen > 0`).
 */
export const ConstraintSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("no_new_instalments") }),
  z.object({
    type: z.literal("protect_savings"),
    amountSen: z.number().int().nonnegative(),
  }),
  z.object({
    type: z.literal("max_outflow_in_month"),
    month: YearMonthSchema,
    amountSen: z.number().int().nonnegative(),
  }),
  z.object({
    type: z.literal("max_instalment_term"),
    n: z.number().int().min(1),
  }),
]);

export type Constraint = z.infer<typeof ConstraintSchema>;

/** Validated inputs for buildSchedule, enforcing purchase.month >= setup.startMonth. */
export const ScheduleInputSchema = z
  .object({
    setup: SetupSchema,
    plans: z.array(PlanSchema),
    purchase: PurchaseSchema.optional(),
  })
  .refine(
    (data) => !data.purchase || data.purchase.month >= data.setup.startMonth,
    {
      message: "purchase.month must be >= setup.startMonth",
      path: ["purchase", "month"],
    },
  );

export type ScheduleInput = z.infer<typeof ScheduleInputSchema>;
