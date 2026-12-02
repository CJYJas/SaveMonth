import { z } from "zod";
import { normaliseDateToMonth, type Plan } from "@safemonth/core";
import {
  extractUserText,
  normaliseRawIntent,
  RawIntentOutputSchema,
  stripJsonFences,
  type ParsedIntent,
  type ParseIntentRequest,
  type RawIntentOutput,
} from "./intent";
import { INTENTS_JSON_SCHEMA, INTENTS_SYSTEM_PROMPT } from "./prompts/intents";
import {
  completeWithCascade,
  mergeProvenance,
  type CompletionProvenance,
} from "./provider";

export const MAX_BATCH_INTENT_ITEMS = 6;
export const BATCH_START_MONTH_PROMPT = "Do all of these start this month?";

const RawIntentsOutputSchema = z.object({
  items: z.array(RawIntentOutputSchema),
});

export interface ParseIntentsResult {
  items: ParsedIntent[];
  plans: ParsedIntent[];
  purchases: ParsedIntent[];
  truncatedCount: number;
  needsBatchStartMonthConfirm: boolean;
  batchStartMonthPrompt: string | null;
  provenance?: CompletionProvenance;
}

/**
 * Parse natural speech/text containing one or more plans and/or purchases into verified drafts.
 * Keeps up to 6 non-unclear items, separates purchases from existing plans, and flags unstated plan start months.
 */
export async function parseIntents(
  req: ParseIntentRequest,
): Promise<ParseIntentsResult> {
  const userText = extractUserText(req.input);
  let provenance: CompletionProvenance | undefined;
  let parsedRawItems: RawIntentOutput[] = [];

  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const routed = await completeWithCascade(
        {
          role: "reader",
          system: INTENTS_SYSTEM_PROMPT,
          messages: [{ role: "user", content: req.input }],
          jsonSchema: INTENTS_JSON_SCHEMA,
          ...(req.temperature !== undefined
            ? { temperature: req.temperature }
            : {}),
        },
        req.routing,
        { allowFallback: false },
      );
      provenance = mergeProvenance(provenance, routed.provenance);
      if (!routed.response.text) continue;
      const jsonVal: unknown = JSON.parse(stripJsonFences(routed.response.text));
      const checked = RawIntentsOutputSchema.safeParse(jsonVal);
      if (checked.success) {
        parsedRawItems = checked.data.items;
        break;
      }
      const single = RawIntentOutputSchema.safeParse(jsonVal);
      if (single.success) {
        parsedRawItems = [single.data];
        break;
      }
    } catch {
      // Retry once, then fall back cleanly with zero cards
    }
  }

  const nonUnclear = parsedRawItems.filter((item) => item.kind !== "unclear");
  const truncatedCount = Math.max(
    0,
    nonUnclear.length - MAX_BATCH_INTENT_ITEMS,
  );
  const keptRaw = nonUnclear.slice(0, MAX_BATCH_INTENT_ITEMS);

  const items: ParsedIntent[] = keptRaw
    .map((rawItem) =>
      normaliseRawIntent(rawItem, userText, req.setup, provenance, {
        defaultUnstatedPlanStartMonth: true,
      }),
    )
    .filter((item) => {
      if (item.kind === "plan") {
        // Drop bogus plan cards where no name, amount, or tenure grounded at all
        return (
          item.fields.name.value !== null ||
          item.fields.monthlyAmountSen.value !== null ||
          item.fields.remainingInstalments.value !== null
        );
      }
      if (item.kind === "purchase") {
        return (
          item.fields.name.value !== null ||
          item.fields.amountSen.value !== null
        );
      }
      return false;
    });

  const plans = items.filter((item) => item.kind === "plan");
  const purchases = items.filter((item) => item.kind === "purchase");
  const needsBatchStartMonthConfirm = plans.some(
    (plan) => plan.fields.firstDueMonth.flagged === true,
  );

  return {
    items,
    plans,
    purchases,
    truncatedCount,
    needsBatchStartMonthConfirm,
    batchStartMonthPrompt: needsBatchStartMonthConfirm
      ? BATCH_START_MONTH_PROMPT
      : null,
    ...(provenance ? { provenance } : {}),
  };
}

/**
 * Confirm one start month across all batch plans whose `firstDueMonth` was defaulted/flagged.
 */
export function confirmBatchStartMonth(
  plans: readonly ParsedIntent[],
  startMonth: string,
): ParsedIntent[] {
  const normalised = normaliseDateToMonth(startMonth);
  const resolved = normalised.ok ? normalised.value : startMonth;

  return plans.map((plan) => {
    if (plan.kind !== "plan" || !plan.fields.firstDueMonth.flagged) {
      return plan;
    }
    return {
      ...plan,
      fields: {
        ...plan.fields,
        firstDueMonth: {
          value: resolved,
          sourceText: resolved,
        },
      },
      missing: plan.missing.filter((field) => field !== "firstDueMonth"),
      assumptions: plan.assumptions.filter(
        (note) => !note.startsWith("firstDueMonth:"),
      ),
    };
  });
}

function isPlanCardCompleteAndUnflagged(plan: ParsedIntent): boolean {
  if (plan.kind !== "plan") return false;
  const f = plan.fields;
  if (Object.values(f).some((field) => field.flagged === true)) {
    return false;
  }
  return (
    (f.name.value?.trim().length ?? 0) > 0 &&
    f.monthlyAmountSen.value !== null &&
    f.monthlyAmountSen.value > 0 &&
    f.remainingInstalments.value !== null &&
    f.remainingInstalments.value >= 1 &&
    f.firstDueMonth.value !== null
  );
}

/**
 * Enable "Confirm all" only when at least one plan exists and zero cards have unresolved/flagged fields.
 */
export function canConfirmAllBatchPlans(
  plans: readonly ParsedIntent[],
): boolean {
  return (
    plans.length > 0 && plans.every((plan) => isPlanCardCompleteAndUnflagged(plan))
  );
}

/**
 * Convert batch plan drafts (including unconfirmed defaulted start months) into temporary `Plan[]` for preview schedules.
 */
export function plansToPreviewPlans(
  plans: readonly ParsedIntent[],
  idPrefix = "preview-plan",
): Plan[] {
  const result: Plan[] = [];
  plans.forEach((plan, index) => {
    if (plan.kind !== "plan") return;
    const f = plan.fields;
    if (
      f.monthlyAmountSen.value === null ||
      f.monthlyAmountSen.value <= 0 ||
      f.remainingInstalments.value === null ||
      f.remainingInstalments.value < 1 ||
      !f.firstDueMonth.value
    ) {
      return;
    }
    const name = f.name.value?.trim() || `Plan ${index + 1}`;
    result.push({
      id: `${idPrefix}-${index + 1}`,
      name,
      monthlyAmountSen: f.monthlyAmountSen.value,
      remainingInstalments: f.remainingInstalments.value,
      firstDueMonth: f.firstDueMonth.value,
    });
  });
  return result;
}
