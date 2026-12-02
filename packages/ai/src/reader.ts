import { z } from "zod";
import {
  buildSchedule,
  normaliseDateToMonth,
  normaliseMoney,
  type Plan,
  type Setup,
} from "@safemonth/core";
import { READER_JSON_SCHEMA, READER_SYSTEM_PROMPT } from "./prompts/reader";
import {
  completeWithCascade,
  type CompletionProvenance,
  mergeProvenance,
  type MessagePart,
  type RoleRouting,
} from "./provider";

const SAMPLE_COUNT = 3;
const DEFAULT_READER_TEMPERATURE = 0.7;
const MAX_QUESTIONS_PER_PLAN = 2;

export type ReaderFieldKey =
  | "name"
  | "monthlyAmount"
  | "remainingInstalments"
  | "firstDueMonth"
  | "totalAmount"
  | "totalInstalments"
  | "outstandingAmount";

type RequiredFieldKey =
  | "name"
  | "monthlyAmount"
  | "remainingInstalments"
  | "firstDueMonth";

const REQUIRED_FIELDS: readonly RequiredFieldKey[] = [
  "name",
  "monthlyAmount",
  "remainingInstalments",
  "firstDueMonth",
];

const TIE_BREAK_ORDER: readonly ReaderFieldKey[] = [
  "monthlyAmount",
  "firstDueMonth",
  "remainingInstalments",
  "name",
  "totalAmount",
  "totalInstalments",
  "outstandingAmount",
];

const RawFieldSchema = z.object({
  value: z.string().nullable(),
  sourceText: z.string(),
});

const RawPlanSchema = z.object({
  name: RawFieldSchema,
  monthlyAmount: RawFieldSchema,
  remainingInstalments: RawFieldSchema,
  firstDueMonth: RawFieldSchema,
  provider: RawFieldSchema.optional(),
  totalAmount: RawFieldSchema.optional(),
  totalInstalments: RawFieldSchema.optional(),
  outstandingAmount: RawFieldSchema.optional(),
});

const RawReaderOutputSchema = z.object({
  plans: z.array(RawPlanSchema).min(1),
});

type RawPlan = z.infer<typeof RawPlanSchema>;

export type FieldConfidence = number | "uncalibrated";

export interface PlanDraftValues {
  name: string | null;
  monthlyAmountSen: number | null;
  remainingInstalments: number | null;
  firstDueMonth: string | null;
  totalAmountSen: number | null;
  totalInstalments: number | null;
  outstandingAmountSen: number | null;
  provider?: string | null;
}

/**
 * Returns true if at least one core plan value (item, amount, tenure, due month, or provider) was extracted.
 */
export function hasExtractedCoreValues(values: PlanDraftValues): boolean {
  return (
    values.name !== null ||
    values.monthlyAmountSen !== null ||
    values.totalAmountSen !== null ||
    values.outstandingAmountSen !== null ||
    values.remainingInstalments !== null ||
    values.totalInstalments !== null ||
    values.firstDueMonth !== null ||
    (values.provider !== undefined && values.provider !== null)
  );
}

export interface PlanDraft {
  values: PlanDraftValues;
  sourceTexts: Partial<Record<ReaderFieldKey, string>>;
  confidence: Record<ReaderFieldKey, FieldConfidence>;
  flaggedFields: ReaderFieldKey[];
  assumptions: Partial<Record<ReaderFieldKey, string[]>>;
  arithmeticErrors: string[];
}

export interface ReaderQuestion {
  field: ReaderFieldKey;
  prompt: string;
  candidates: string[];
}

export interface ReaderSession {
  setup: Setup;
  existingPlans: readonly Plan[];
  draft: PlanDraft;
  candidatesByField: Record<ReaderFieldKey, Array<string | number>>;
  userResolvedFields: Set<ReaderFieldKey>;
  questionsAsked: number;
  askedVoiQuestion: boolean;
  provenance?: CompletionProvenance;
}

export type ExtractPlanResult =
  | { status: "confirm"; draft: PlanDraft; provenance?: CompletionProvenance }
  | {
      status: "question";
      question: ReaderQuestion;
      session: ReaderSession;
      provenance?: CompletionProvenance;
    }
  | {
      status: "manual_form";
      reason:
        | "provider_failed"
        | "parse_failed"
        | "too_many_missing_fields"
        | "arithmetic_failed_twice"
        | "too_many_questions";
      errorCode?: string;
      partialDraft?: PlanDraft;
      provenance?: CompletionProvenance;
    };

export interface ExtractPlanRequest {
  input: string | MessagePart[];
  setup: Setup;
  existingPlans: readonly Plan[];
  routing: RoleRouting;
  temperature?: number;
}

function stripJsonFences(text: string): string {
  const trimmed = text.trim();
  const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed);
  return fenced?.[1]?.trim() ?? trimmed;
}

function parsePositiveInt(raw: string): number | null {
  const trimmed = raw.trim();
  if (/^\d+$/.test(trimmed)) {
    const val = Number.parseInt(trimmed, 10);
    return Number.isInteger(val) && val >= 1 ? val : null;
  }
  const monthsMatch = /^(\d+)\s*(?:months?|mos?|bulan|bln)$/i.exec(trimmed);
  if (monthsMatch?.[1]) {
    const val = Number.parseInt(monthsMatch[1], 10);
    return Number.isInteger(val) && val >= 1 ? val : null;
  }
  const yearsMatch = /^(\d+)\s*(?:years?|yrs?|tahun|thn)$/i.exec(trimmed);
  if (yearsMatch?.[1]) {
    const val = Number.parseInt(yearsMatch[1], 10) * 12;
    return Number.isInteger(val) && val >= 1 ? val : null;
  }
  return null;
}

function aggregateProvider(samples: readonly RawPlan[]): string | null {
  const counts = new Map<string, number>();
  const ordered: string[] = [];
  for (const sample of samples) {
    const raw = sample.provider?.value?.trim();
    if (!raw) continue;
    if (!counts.has(raw)) ordered.push(raw);
    counts.set(raw, (counts.get(raw) ?? 0) + 1);
  }
  let best: string | null = null;
  let bestCount = 0;
  for (const candidate of ordered) {
    const c = counts.get(candidate) ?? 0;
    if (c > bestCount) {
      bestCount = c;
      best = candidate;
    }
  }
  return best;
}

interface NormalisedFieldEntry<T> {
  value: T | null;
  rejected: boolean;
  assumptions: string[];
  sourceText: string;
}

function normaliseSampleField(
  field: ReaderFieldKey,
  raw: z.infer<typeof RawFieldSchema> | undefined,
): NormalisedFieldEntry<string | number> {
  if (!raw || raw.value === null) {
    return {
      value: null,
      rejected: false,
      assumptions: [],
      sourceText: raw?.sourceText ?? "",
    };
  }

  const text = raw.value.trim();
  if (!text) {
    return {
      value: null,
      rejected: false,
      assumptions: [],
      sourceText: raw.sourceText,
    };
  }

  switch (field) {
    case "name":
      return {
        value: text,
        rejected: false,
        assumptions: [],
        sourceText: raw.sourceText,
      };
    case "monthlyAmount":
    case "totalAmount":
    case "outstandingAmount": {
      const res = normaliseMoney(text);
      return res.ok && res.value > 0
        ? {
            value: res.value,
            rejected: false,
            assumptions: [],
            sourceText: raw.sourceText,
          }
        : {
            value: null,
            rejected: true,
            assumptions: [],
            sourceText: raw.sourceText,
          };
    }
    case "remainingInstalments":
    case "totalInstalments": {
      const parsed = parsePositiveInt(text);
      return parsed !== null
        ? {
            value: parsed,
            rejected: false,
            assumptions: [],
            sourceText: raw.sourceText,
          }
        : {
            value: null,
            rejected: true,
            assumptions: [],
            sourceText: raw.sourceText,
          };
    }
    case "firstDueMonth": {
      const res = normaliseDateToMonth(text);
      return res.ok
        ? {
            value: res.value,
            rejected: false,
            assumptions: res.assumptions,
            sourceText: raw.sourceText,
          }
        : {
            value: null,
            rejected: true,
            assumptions: [],
            sourceText: raw.sourceText,
          };
    }
  }
}

interface AggregatedField {
  modalValue: string | number | null;
  candidates: Array<string | number>;
  agreement: number;
  flagged: boolean;
  assumptions: string[];
  sourceText: string;
}

function aggregateField(
  field: ReaderFieldKey,
  samples: readonly RawPlan[],
): AggregatedField {
  const counts = new Map<string | number, number>();
  const orderedCandidates: Array<string | number> = [];
  const allAssumptions: string[] = [];
  let anyRejected = false;
  let sourceText = "";

  for (const sample of samples) {
    const entry = normaliseSampleField(field, sample[field]);
    if (!sourceText && entry.sourceText) {
      sourceText = entry.sourceText;
    }
    if (entry.rejected) {
      anyRejected = true;
    }
    for (const a of entry.assumptions) {
      if (!allAssumptions.includes(a)) allAssumptions.push(a);
    }
    if (entry.value !== null) {
      if (!counts.has(entry.value)) {
        orderedCandidates.push(entry.value);
      }
      counts.set(entry.value, (counts.get(entry.value) ?? 0) + 1);
    }
  }

  let modalValue: string | number | null = null;
  let modalCount = 0;
  for (const candidate of orderedCandidates) {
    const c = counts.get(candidate) ?? 0;
    if (c > modalCount) {
      modalCount = c;
      modalValue = candidate;
    }
  }

  const rawAgreement = modalCount / SAMPLE_COUNT;
  const cappedAgreement =
    allAssumptions.length > 0 ? Math.min(rawAgreement, 0.5) : rawAgreement;

  const flagged =
    modalValue !== null
      ? rawAgreement < 1 || anyRejected || allAssumptions.length > 0
      : anyRejected ||
        samples.some((s) => s[field] !== undefined && s[field]?.value === null);

  return {
    modalValue,
    candidates: orderedCandidates,
    agreement: cappedAgreement,
    flagged,
    assumptions: allAssumptions,
    sourceText,
  };
}

function evaluateArithmetic(values: PlanDraftValues): {
  errors: string[];
  involvedFields: Set<ReaderFieldKey>;
} {
  const errors: string[] = [];
  const involvedFields = new Set<ReaderFieldKey>();

  // (a) monthly × totalInstalments ≈ totalAmount ± totalInstalments sen
  if (
    values.monthlyAmountSen !== null &&
    values.totalInstalments !== null &&
    values.totalAmountSen !== null
  ) {
    const product = values.monthlyAmountSen * values.totalInstalments;
    if (Math.abs(product - values.totalAmountSen) > values.totalInstalments) {
      errors.push("monthlyAmount × totalInstalments disagrees with totalAmount");
      involvedFields.add("monthlyAmount");
      involvedFields.add("totalInstalments");
      involvedFields.add("totalAmount");
    }
  }

  // (b) monthly × remainingInstalments ≈ outstandingAmount ± remainingInstalments sen
  if (
    values.monthlyAmountSen !== null &&
    values.remainingInstalments !== null &&
    values.outstandingAmountSen !== null
  ) {
    const product = values.monthlyAmountSen * values.remainingInstalments;
    if (
      Math.abs(product - values.outstandingAmountSen) >
      values.remainingInstalments
    ) {
      errors.push(
        "monthlyAmount × remainingInstalments disagrees with outstandingAmount",
      );
      involvedFields.add("monthlyAmount");
      involvedFields.add("remainingInstalments");
      involvedFields.add("outstandingAmount");
    }
  }

  // (c) remainingInstalments <= totalInstalments
  if (
    values.remainingInstalments !== null &&
    values.totalInstalments !== null &&
    values.remainingInstalments > values.totalInstalments
  ) {
    errors.push("remainingInstalments exceeds totalInstalments");
    involvedFields.add("remainingInstalments");
    involvedFields.add("totalInstalments");
  }

  return { errors, involvedFields };
}

function makeCandidatePlan(
  values: PlanDraftValues,
  field: ReaderFieldKey,
  candidate: string | number,
): Plan | null {
  const name =
    field === "name" ? String(candidate) : (values.name ?? "Candidate plan");
  const monthlyAmountSen =
    field === "monthlyAmount"
      ? Number(candidate)
      : values.monthlyAmountSen;
  const remainingInstalments =
    field === "remainingInstalments"
      ? Number(candidate)
      : values.remainingInstalments;
  const firstDueMonth =
    field === "firstDueMonth"
      ? String(candidate)
      : values.firstDueMonth;

  if (
    monthlyAmountSen === null ||
    remainingInstalments === null ||
    firstDueMonth === null
  ) {
    return null;
  }

  return {
    id: "__voi_candidate__",
    name,
    monthlyAmountSen,
    remainingInstalments,
    firstDueMonth,
  };
}

export function computeVoiImpact(
  setup: Setup,
  existingPlans: readonly Plan[],
  values: PlanDraftValues,
  field: ReaderFieldKey,
  candidates: readonly (string | number)[],
): number {
  if (candidates.length < 2) {
    return 0;
  }
  if (
    field !== "monthlyAmount" &&
    field !== "remainingInstalments" &&
    field !== "firstDueMonth" &&
    field !== "name"
  ) {
    return 0;
  }

  const schedules = candidates
    .map((c) => makeCandidatePlan(values, field, c))
    .filter((p): p is Plan => p !== null)
    .map((p) => buildSchedule(setup, [...existingPlans, p]));

  if (schedules.length < 2) {
    return 0;
  }

  let maxImpact = 0;
  for (let i = 0; i < schedules.length; i += 1) {
    for (let j = i + 1; j < schedules.length; j += 1) {
      const a = schedules[i];
      const b = schedules[j];
      if (!a || !b) continue;
      let deltaSum = 0;
      for (let m = 0; m < 12; m += 1) {
        const netA = a.months[m]?.netSen ?? 0;
        const netB = b.months[m]?.netSen ?? 0;
        deltaSum += Math.abs(netA - netB);
      }
      if (deltaSum > maxImpact) {
        maxImpact = deltaSum;
      }
    }
  }
  return maxImpact;
}

function formatCandidateForQuestion(
  field: ReaderFieldKey,
  candidate: string | number,
): string {
  if (
    (field === "monthlyAmount" ||
      field === "totalAmount" ||
      field === "outstandingAmount") &&
    typeof candidate === "number"
  ) {
    const digits = String(candidate).padStart(3, "0");
    return `RM${digits.slice(0, -2)}.${digits.slice(-2)}`;
  }
  return String(candidate);
}

function buildQuestion(
  field: ReaderFieldKey,
  candidates: readonly (string | number)[],
): ReaderQuestion {
  const formatted = candidates.map((c) => formatCandidateForQuestion(field, c));
  const optionsText =
    formatted.length > 0 ? ` (seen: ${formatted.join(" vs ")})` : "";
  return {
    field,
    candidates: formatted,
    prompt: `Please confirm the value for ${field}${optionsText}.`,
  };
}

function selectNextQuestion(session: ReaderSession): ReaderFieldKey | null {
  const { draft, candidatesByField, userResolvedFields, setup, existingPlans } =
    session;

  // 1. Missing required fields are asked before VOI-ranked disagreements.
  for (const reqField of TIE_BREAK_ORDER) {
    if (!REQUIRED_FIELDS.includes(reqField as RequiredFieldKey)) continue;
    const isMissing =
      (reqField === "name" && draft.values.name === null) ||
      (reqField === "monthlyAmount" && draft.values.monthlyAmountSen === null) ||
      (reqField === "remainingInstalments" &&
        draft.values.remainingInstalments === null) ||
      (reqField === "firstDueMonth" && draft.values.firstDueMonth === null);

    if (isMissing && !userResolvedFields.has(reqField)) {
      return reqField;
    }
  }

  // 2. Ask if arithmetic failed or if the single VOI disagreement question hasn't been asked yet.
  const hasArithmeticError = draft.arithmeticErrors.length > 0;
  const unresolvedDisagreementFields = draft.flaggedFields.filter(
    (f) =>
      !userResolvedFields.has(f) && (candidatesByField[f]?.length ?? 0) >= 2,
  );

  if (!hasArithmeticError && (session.askedVoiQuestion || unresolvedDisagreementFields.length === 0)) {
    return null;
  }

  const eligibleFields = hasArithmeticError
    ? draft.flaggedFields.filter((f) => !userResolvedFields.has(f))
    : unresolvedDisagreementFields;

  if (eligibleFields.length === 0) {
    return hasArithmeticError
      ? draft.flaggedFields[0] ?? null
      : null;
  }

  const ranked = [...eligibleFields].sort((a, b) => {
    const candA = candidatesByField[a] ?? [];
    const candB = candidatesByField[b] ?? [];
    const voiA = computeVoiImpact(setup, existingPlans, draft.values, a, candA);
    const voiB = computeVoiImpact(setup, existingPlans, draft.values, b, candB);

    const measurableA = candA.length >= 2 && voiA > 0 ? 1 : 0;
    const measurableB = candB.length >= 2 && voiB > 0 ? 1 : 0;
    if (measurableA !== measurableB) return measurableB - measurableA;
    if (voiA !== voiB) return voiB - voiA;

    const multiA = candA.length >= 2 ? 1 : 0;
    const multiB = candB.length >= 2 ? 1 : 0;
    if (multiA !== multiB) return multiB - multiA;

    return TIE_BREAK_ORDER.indexOf(a) - TIE_BREAK_ORDER.indexOf(b);
  });

  return ranked[0] ?? null;
}

function recomputeDraftFlags(
  draft: PlanDraft,
  baseFlags: ReadonlySet<ReaderFieldKey>,
  userResolvedFields: ReadonlySet<ReaderFieldKey>,
): PlanDraft {
  const arith = evaluateArithmetic(draft.values);
  const flagged = new Set<ReaderFieldKey>();

  for (const f of baseFlags) {
    if (!userResolvedFields.has(f)) {
      flagged.add(f);
    }
  }
  for (const f of arith.involvedFields) {
    flagged.add(f);
  }

  return {
    ...draft,
    flaggedFields: TIE_BREAK_ORDER.filter((f) => flagged.has(f)),
    arithmeticErrors: arith.errors,
  };
}

/**
 * Extract an instalment plan from screenshot/text via 3-sample self-consistency.
 * Never auto-accepts; asks at most 2 questions or opens manual form on unresolvable failure.
 */
export async function extractPlan(
  req: ExtractPlanRequest,
): Promise<ExtractPlanResult> {
  const userContent =
    typeof req.input === "string" ? req.input : req.input;

  const validSamples: RawPlan[] = [];
  let anyProviderSucceeded = false;
  let uncalibrated = false;
  let provenance: CompletionProvenance | undefined;
  let lastErrorCode: string | undefined;

  for (let i = 0; i < SAMPLE_COUNT; i += 1) {
    try {
      const routed = await completeWithCascade(
        {
          role: "reader",
          system: READER_SYSTEM_PROMPT,
          messages: [{ role: "user", content: userContent }],
          jsonSchema: READER_JSON_SCHEMA,
          temperature: req.temperature ?? DEFAULT_READER_TEMPERATURE,
        },
        req.routing,
        { allowFallback: false },
      );
      provenance = mergeProvenance(provenance, routed.provenance);
      anyProviderSucceeded = true;
      if (!routed.provider.capabilities.temperature) {
        uncalibrated = true;
      }

      if (!routed.response.text) continue;
      const parsedJson: unknown = JSON.parse(
        stripJsonFences(routed.response.text),
      );
      const parsed = RawReaderOutputSchema.safeParse(parsedJson);
      if (parsed.success && parsed.data.plans[0]) {
        validSamples.push(parsed.data.plans[0]);
      }
    } catch (err) {
      lastErrorCode = err instanceof Error ? err.message : "provider_failed";
      // Failed sample lowers agreement or contributes to parse failure check.
    }
  }

  if (!anyProviderSucceeded) {
    return {
      status: "manual_form",
      reason: "provider_failed",
      ...(lastErrorCode ? { errorCode: lastErrorCode } : {}),
      ...(provenance ? { provenance } : {}),
    };
  }
  if (validSamples.length === 0) {
    return {
      status: "manual_form",
      reason: "parse_failed",
      ...(provenance ? { provenance } : {}),
    };
  }

  const aggregated: Record<ReaderFieldKey, AggregatedField> = {
    name: aggregateField("name", validSamples),
    monthlyAmount: aggregateField("monthlyAmount", validSamples),
    remainingInstalments: aggregateField("remainingInstalments", validSamples),
    firstDueMonth: aggregateField("firstDueMonth", validSamples),
    totalAmount: aggregateField("totalAmount", validSamples),
    totalInstalments: aggregateField("totalInstalments", validSamples),
    outstandingAmount: aggregateField("outstandingAmount", validSamples),
  };

  const values: PlanDraftValues = {
    name:
      typeof aggregated.name.modalValue === "string"
        ? aggregated.name.modalValue
        : null,
    monthlyAmountSen:
      typeof aggregated.monthlyAmount.modalValue === "number"
        ? aggregated.monthlyAmount.modalValue
        : null,
    remainingInstalments:
      typeof aggregated.remainingInstalments.modalValue === "number"
        ? aggregated.remainingInstalments.modalValue
        : null,
    firstDueMonth:
      typeof aggregated.firstDueMonth.modalValue === "string"
        ? aggregated.firstDueMonth.modalValue
        : null,
    totalAmountSen:
      typeof aggregated.totalAmount.modalValue === "number"
        ? aggregated.totalAmount.modalValue
        : null,
    totalInstalments:
      typeof aggregated.totalInstalments.modalValue === "number"
        ? aggregated.totalInstalments.modalValue
        : null,
    outstandingAmountSen:
      typeof aggregated.outstandingAmount.modalValue === "number"
        ? aggregated.outstandingAmount.modalValue
        : null,
    provider: aggregateProvider(validSamples),
  };

  const confidence = {} as Record<ReaderFieldKey, FieldConfidence>;
  const sourceTexts: Partial<Record<ReaderFieldKey, string>> = {};
  const assumptions: Partial<Record<ReaderFieldKey, string[]>> = {};
  const candidatesByField = {} as Record<
    ReaderFieldKey,
    Array<string | number>
  >;
  const baseFlags = new Set<ReaderFieldKey>();

  for (const key of TIE_BREAK_ORDER) {
    const agg = aggregated[key];
    confidence[key] = uncalibrated ? "uncalibrated" : agg.agreement;
    if (agg.sourceText) sourceTexts[key] = agg.sourceText;
    if (agg.assumptions.length > 0) assumptions[key] = agg.assumptions;
    candidatesByField[key] = agg.candidates;
    if (agg.flagged) baseFlags.add(key);
  }

  const initialDraft = recomputeDraftFlags(
    {
      values,
      sourceTexts,
      confidence,
      flaggedFields: [],
      assumptions,
      arithmeticErrors: [],
    },
    baseFlags,
    new Set(),
  );

  const missingRequiredCount = REQUIRED_FIELDS.filter((f) => {
    if (f === "name") return values.name === null;
    if (f === "monthlyAmount") return values.monthlyAmountSen === null;
    if (f === "remainingInstalments")
      return values.remainingInstalments === null;
    return values.firstDueMonth === null;
  }).length;

  if (missingRequiredCount > MAX_QUESTIONS_PER_PLAN) {
    return {
      status: "manual_form",
      reason: "too_many_missing_fields",
      ...(hasExtractedCoreValues(initialDraft.values)
        ? { partialDraft: initialDraft }
        : {}),
      ...(provenance ? { provenance } : {}),
    };
  }

  const session: ReaderSession = {
    setup: req.setup,
    existingPlans: req.existingPlans,
    draft: initialDraft,
    candidatesByField,
    userResolvedFields: new Set(),
    questionsAsked: 0,
    askedVoiQuestion: false,
    ...(provenance ? { provenance } : {}),
  };

  const nextField = selectNextQuestion(session);
  if (!nextField) {
    return {
      status: "confirm",
      draft: initialDraft,
      ...(provenance ? { provenance } : {}),
    };
  }

  const isMissingRequired =
    (nextField === "name" && values.name === null) ||
    (nextField === "monthlyAmount" && values.monthlyAmountSen === null) ||
    (nextField === "remainingInstalments" &&
      values.remainingInstalments === null) ||
    (nextField === "firstDueMonth" && values.firstDueMonth === null);

  const nextSession: ReaderSession = {
    ...session,
    questionsAsked: 1,
    askedVoiQuestion: !isMissingRequired,
  };

  return {
    status: "question",
    question: buildQuestion(nextField, candidatesByField[nextField] ?? []),
    session: nextSession,
    ...(provenance ? { provenance } : {}),
  };
}

/**
 * Apply the user's answer to the active reader question, re-run arithmetic checks,
 * and either ask at most one more question, proceed to confirm, or open manual form.
 */
export function answerReaderQuestion(
  session: ReaderSession,
  answer: string,
): ExtractPlanResult {
  const activeField =
    selectNextQuestion({
      ...session,
      questionsAsked: session.questionsAsked - 1,
      askedVoiQuestion: false,
    }) ??
    session.draft.flaggedFields.find((f) => !session.userResolvedFields.has(f));

  if (!activeField) {
    return {
      status: "confirm",
      draft: session.draft,
      ...(session.provenance ? { provenance: session.provenance } : {}),
    };
  }

  const nextValues: PlanDraftValues = { ...session.draft.values };
  const nextAssumptions = { ...session.draft.assumptions };
  let answerAccepted = false;

  switch (activeField) {
    case "name": {
      const trimmed = answer.trim();
      if (trimmed) {
        nextValues.name = trimmed;
        answerAccepted = true;
      }
      break;
    }
    case "monthlyAmount": {
      const res = normaliseMoney(answer);
      if (res.ok && res.value > 0) {
        nextValues.monthlyAmountSen = res.value;
        answerAccepted = true;
      }
      break;
    }
    case "totalAmount": {
      const res = normaliseMoney(answer);
      if (res.ok && res.value > 0) {
        nextValues.totalAmountSen = res.value;
        answerAccepted = true;
      }
      break;
    }
    case "outstandingAmount": {
      const res = normaliseMoney(answer);
      if (res.ok && res.value > 0) {
        nextValues.outstandingAmountSen = res.value;
        answerAccepted = true;
      }
      break;
    }
    case "remainingInstalments": {
      const parsed = parsePositiveInt(answer);
      if (parsed !== null) {
        nextValues.remainingInstalments = parsed;
        answerAccepted = true;
      }
      break;
    }
    case "totalInstalments": {
      const parsed = parsePositiveInt(answer);
      if (parsed !== null) {
        nextValues.totalInstalments = parsed;
        answerAccepted = true;
      }
      break;
    }
    case "firstDueMonth": {
      const res = normaliseDateToMonth(answer);
      if (res.ok) {
        nextValues.firstDueMonth = res.value;
        if (res.assumptions.length > 0) {
          nextAssumptions.firstDueMonth = res.assumptions;
        } else {
          delete nextAssumptions.firstDueMonth;
        }
        answerAccepted = true;
      }
      break;
    }
  }

  const nextResolved = new Set(session.userResolvedFields);
  if (answerAccepted) {
    nextResolved.add(activeField);
  }

  const baseFlags = new Set(session.draft.flaggedFields);
  const nextDraft = recomputeDraftFlags(
    {
      ...session.draft,
      values: nextValues,
      assumptions: nextAssumptions,
    },
    baseFlags,
    nextResolved,
  );

  const updatedSession: ReaderSession = {
    ...session,
    draft: nextDraft,
    userResolvedFields: nextResolved,
  };

  if (nextDraft.arithmeticErrors.length > 0) {
    if (updatedSession.questionsAsked >= MAX_QUESTIONS_PER_PLAN) {
      return {
        status: "manual_form",
        reason: "arithmetic_failed_twice",
        ...(hasExtractedCoreValues(nextDraft.values)
          ? { partialDraft: nextDraft }
          : {}),
        ...(session.provenance ? { provenance: session.provenance } : {}),
      };
    }
    const followUpField = selectNextQuestion(updatedSession);
    if (!followUpField) {
      return {
        status: "manual_form",
        reason: "arithmetic_failed_twice",
        ...(hasExtractedCoreValues(nextDraft.values)
          ? { partialDraft: nextDraft }
          : {}),
        ...(session.provenance ? { provenance: session.provenance } : {}),
      };
    }
    return {
      status: "question",
      question: buildQuestion(
        followUpField,
        updatedSession.candidatesByField[followUpField] ?? [],
      ),
      session: {
        ...updatedSession,
        questionsAsked: updatedSession.questionsAsked + 1,
      },
      ...(session.provenance ? { provenance: session.provenance } : {}),
    };
  }

  const nextField = selectNextQuestion(updatedSession);
  if (nextField) {
    if (updatedSession.questionsAsked >= MAX_QUESTIONS_PER_PLAN) {
      return {
        status: "manual_form",
        reason: "too_many_questions",
        ...(hasExtractedCoreValues(nextDraft.values)
          ? { partialDraft: nextDraft }
          : {}),
        ...(session.provenance ? { provenance: session.provenance } : {}),
      };
    }
    const isMissingRequired =
      (nextField === "name" && nextValues.name === null) ||
      (nextField === "monthlyAmount" && nextValues.monthlyAmountSen === null) ||
      (nextField === "remainingInstalments" &&
        nextValues.remainingInstalments === null) ||
      (nextField === "firstDueMonth" && nextValues.firstDueMonth === null);

    return {
      status: "question",
      question: buildQuestion(
        nextField,
        updatedSession.candidatesByField[nextField] ?? [],
      ),
      session: {
        ...updatedSession,
        questionsAsked: updatedSession.questionsAsked + 1,
        askedVoiQuestion: updatedSession.askedVoiQuestion || !isMissingRequired,
      },
      ...(session.provenance ? { provenance: session.provenance } : {}),
    };
  }

  return {
    status: "confirm",
    draft: nextDraft,
    ...(session.provenance ? { provenance: session.provenance } : {}),
  };
}
