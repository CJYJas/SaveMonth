import { z } from "zod";
import {
  buildSchedule,
  buildWindowMonths,
  normaliseDateToMonth,
  normaliseMoney,
  type Plan,
  type Purchase,
  type Setup,
} from "@safemonth/core";
import { INTENT_JSON_SCHEMA, INTENT_SYSTEM_PROMPT } from "./prompts/intent";
import {
  completeWithCascade,
  mergeProvenance,
  type CompletionProvenance,
  type MessagePart,
  type RoleRouting,
} from "./provider";
import type { PlanDraft } from "./reader";

export type IntentKind = "plan" | "purchase" | "unclear";

export interface IntentField<T> {
  value: T | null;
  sourceText: string;
  flagged?: boolean;
  assumption?: string;
}

export interface ParsedIntentFields {
  name: IntentField<string>;
  amountSen: IntentField<number>;
  method: IntentField<"cash" | "instalment">;
  n: IntentField<number>;
  month: IntentField<string>;
  totalInterestSen: IntentField<number>;
  monthlyAmountSen: IntentField<number>;
  remainingInstalments: IntentField<number>;
  firstDueMonth: IntentField<string>;
}

export interface ParsedIntent {
  kind: IntentKind;
  fields: ParsedIntentFields;
  missing: string[];
  assumptions: string[];
  provenance?: CompletionProvenance;
}

export interface IntentQuestion {
  field: string;
  prompt: string;
  chips: string[];
}

export interface ParseIntentRequest {
  input: string | MessagePart[];
  setup: Setup;
  existingPlans?: readonly Plan[];
  routing: RoleRouting;
  temperature?: number;
}

export const RawFieldSchema = z.object({
  value: z.string().nullable(),
  sourceText: z.string(),
});

export const RawIntentOutputSchema = z.object({
  kind: z.enum(["plan", "purchase", "unclear"]),
  fields: z.object({
    name: RawFieldSchema.optional(),
    amount: RawFieldSchema.optional(),
    method: RawFieldSchema.optional(),
    n: RawFieldSchema.optional(),
    month: RawFieldSchema.optional(),
    totalInterest: RawFieldSchema.optional(),
    monthlyAmount: RawFieldSchema.optional(),
    remainingInstalments: RawFieldSchema.optional(),
    firstDueMonth: RawFieldSchema.optional(),
  }),
});

export type RawIntentOutput = z.infer<typeof RawIntentOutputSchema>;
type RawField = z.infer<typeof RawFieldSchema>;

const MONTH_NAME_TO_NUMBER: Readonly<Record<string, number>> = {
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

export function stripJsonFences(text: string): string {
  const trimmed = text.trim();
  const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed);
  return fenced?.[1]?.trim() ?? trimmed;
}

export function emptyIntentFields(): ParsedIntentFields {
  return {
    name: { value: null, sourceText: "" },
    amountSen: { value: null, sourceText: "" },
    method: { value: null, sourceText: "" },
    n: { value: null, sourceText: "" },
    month: { value: null, sourceText: "" },
    totalInterestSen: { value: null, sourceText: "" },
    monthlyAmountSen: { value: null, sourceText: "" },
    remainingInstalments: { value: null, sourceText: "" },
    firstDueMonth: { value: null, sourceText: "" },
  };
}

function normalizeWhitespaceLower(text: string): string {
  return text.trim().replace(/\s+/g, " ").toLowerCase();
}

export function extractUserText(input: string | MessagePart[]): string | null {
  if (typeof input === "string") return input;
  const textParts = input
    .filter((p): p is { type: "text"; text: string } => p.type === "text")
    .map((p) => p.text)
    .join(" ");
  return textParts.trim() ? textParts : null;
}

function sourceAppearsInInput(
  sourceText: string,
  userText: string | null,
): boolean {
  if (!userText) return true; // Screenshot-only input has no text string to match against
  const cleanSource = normalizeWhitespaceLower(sourceText);
  if (!cleanSource) return false;
  return normalizeWhitespaceLower(userText).includes(cleanSource);
}

const SPOKEN_UNITS: Readonly<Record<string, number>> = {
  sifar: 0,
  kosong: 0,
  zero: 0,
  satu: 1,
  se: 1,
  one: 1,
  dua: 2,
  two: 2,
  tiga: 3,
  three: 3,
  empat: 4,
  four: 4,
  lima: 5,
  five: 5,
  enam: 6,
  six: 6,
  tujuh: 7,
  seven: 7,
  lapan: 8,
  delapan: 8,
  eight: 8,
  sembilan: 9,
  nine: 9,
  sepuluh: 10,
  ten: 10,
  sebelas: 11,
  eleven: 11,
  twelve: 12,
  thirteen: 13,
  fourteen: 14,
  fifteen: 15,
  sixteen: 16,
  seventeen: 17,
  eighteen: 18,
  nineteen: 19,
  twenty: 20,
  thirty: 30,
  forty: 40,
  fifty: 50,
  sixty: 60,
  seventy: 70,
  eighty: 80,
  ninety: 90,
};

const SPOKEN_SKIP_TOKENS = new Set<string>([
  "and",
  "dan",
  "ringgit",
  "rm",
  "myr",
  "sen",
  "cent",
  "cents",
  "bulan",
  "bln",
  "month",
  "months",
  "mo",
  "mos",
  "tahun",
  "thn",
  "year",
  "years",
  "yr",
  "yrs",
  "more",
  "lebih",
  "x",
]);

const SPOKEN_A_FOLLOWERS = new Set<string>([
  "hundred",
  "thousand",
  "million",
  "year",
  "years",
  "yr",
  "yrs",
  "month",
  "months",
  "mo",
  "mos",
]);

/**
 * Deterministically parse Malay & English spoken number words into an integer
 * (e.g., "dua ribu ringgit" -> 2000, "seribu lima ratus" -> 1500, "dua belas bulan" -> 12).
 * Returns null if no spoken number words are present.
 */
export function parseSpokenNumberWords(text: string): number | null {
  const normalized = text
    .toLowerCase()
    .replace(/-/g, " ")
    .replace(/\bseribu\b/g, "satu ribu")
    .replace(/\bseratus\b/g, "satu ratus")
    .replace(/\bsetahun\b/g, "satu tahun")
    .replace(/\bsebulan\b/g, "satu bulan")
    .replace(/[^a-z\s]/g, " ")
    .trim();

  if (!normalized) return null;
  const tokens = normalized.split(/\s+/);

  let total = 0;
  let current = 0;
  let started = false;

  for (let i = 0; i < tokens.length; i += 1) {
    const tok = tokens[i]!;
    if (tok === "a") {
      const next = tokens[i + 1];
      if (next && SPOKEN_A_FOLLOWERS.has(next)) {
        current += 1;
        started = true;
        continue;
      }
      if (started) break;
      continue;
    }

    const unit = SPOKEN_UNITS[tok];
    if (unit !== undefined) {
      current += unit;
      started = true;
      continue;
    }

    if (tok === "belas") {
      const digit = current % 10;
      if (!started || digit < 1 || digit > 9) break;
      current = current - digit + digit + 10;
      continue;
    }

    if (tok === "puluh") {
      const digit = current % 10;
      if (!started || digit < 1 || digit > 9) break;
      current = current - digit + digit * 10;
      continue;
    }

    if (tok === "ratus" || tok === "hundred") {
      current = (current === 0 ? 1 : current) * 100;
      started = true;
      continue;
    }

    if (tok === "ribu" || tok === "thousand") {
      total += (current === 0 ? 1 : current) * 1000;
      current = 0;
      started = true;
      continue;
    }

    if (tok === "juta" || tok === "million") {
      total += (current === 0 ? 1 : current) * 1_000_000;
      current = 0;
      started = true;
      continue;
    }

    if (SPOKEN_SKIP_TOKENS.has(tok)) {
      continue;
    }

    if (started) {
      break;
    }
  }

  return started ? total + current : null;
}

function extractMoneyCandidateFromSource(sourceText: string): string | null {
  const clean = sourceText.trim();
  if (!clean) return null;
  const direct = normaliseMoney(clean);
  if (direct.ok) return clean;
  const match = /(?:rm\s*)?\d[\d,]*(?:\.\d{1,2})?/i.exec(clean);
  return match ? match[0] : null;
}

function parseSpokenMoneySen(sourceText: string): number | null {
  const spoken = parseSpokenNumberWords(sourceText);
  if (spoken === null) return null;
  const onlySen =
    /\b(?:sen|cents?)\b/i.test(sourceText) &&
    !/\b(?:rm|myr|ringgit)\b/i.test(sourceText);
  return onlySen ? spoken : spoken * 100;
}

function parseVerifiedMoney(
  raw: RawField | undefined,
  userText: string | null,
  allowZero: boolean,
): IntentField<number> | null {
  if (!raw || raw.value === null) return null;
  const parsed = normaliseMoney(raw.value);
  const parsedSen = parsed.ok
    ? parsed.value
    : parseSpokenMoneySen(raw.value);
  if (parsedSen === null) return null;
  if (allowZero ? parsedSen < 0 : parsedSen <= 0) return null;

  if (!sourceAppearsInInput(raw.sourceText, userText)) return null;
  const sourceToken = extractMoneyCandidateFromSource(raw.sourceText);
  if (sourceToken) {
    const sourceNorm = normaliseMoney(sourceToken);
    if (!sourceNorm.ok || sourceNorm.value !== parsedSen) return null;
    return { value: parsedSen, sourceText: raw.sourceText };
  }

  const spokenSen = parseSpokenMoneySen(raw.sourceText);
  if (spokenSen === null || spokenSen !== parsedSen) return null;

  return { value: parsedSen, sourceText: raw.sourceText };
}

function parseTenureMonths(rawText: string): number | null {
  const clean = rawText.trim().toLowerCase();
  if (!clean) return null;

  if (/^\d+$/.test(clean)) {
    const val = Number.parseInt(clean, 10);
    return Number.isInteger(val) && val >= 1 ? val : null;
  }

  const yearMatch =
    /(\d+)\s*(?:more\s+)?(?:years?|yrs?|tahun|thn)\b/i.exec(clean);
  if (yearMatch?.[1]) {
    const val = Number.parseInt(yearMatch[1], 10) * 12;
    return Number.isInteger(val) && val >= 1 ? val : null;
  }

  const monthMatch =
    /(\d+)\s*(?:more\s+)?(?:months?|mos?|bulan|bln)\b/i.exec(clean);
  if (monthMatch?.[1]) {
    const val = Number.parseInt(monthMatch[1], 10);
    return Number.isInteger(val) && val >= 1 ? val : null;
  }

  const spoken = parseSpokenNumberWords(clean);
  if (spoken !== null && spoken >= 1) {
    const isYears = /\b(?:years?|yrs?|tahun|thn|setahun)\b/i.test(clean);
    return isYears ? spoken * 12 : spoken;
  }

  return null;
}

function parseVerifiedTenure(
  raw: RawField | undefined,
  userText: string | null,
): IntentField<number> | null {
  if (!raw || raw.value === null) return null;
  const parsed = parseTenureMonths(raw.value);
  if (parsed === null) return null;

  if (!sourceAppearsInInput(raw.sourceText, userText)) return null;
  const sourceParsed = parseTenureMonths(raw.sourceText);
  if (sourceParsed === null || sourceParsed !== parsed) return null;

  return { value: parsed, sourceText: raw.sourceText };
}

function resolveDateString(
  text: string,
  startMonth: string,
): { ok: true; value: string; assumptions: string[] } | { ok: false } {
  const coreRes = normaliseDateToMonth(text);
  if (coreRes.ok) {
    return {
      ok: true,
      value: coreRes.value,
      assumptions: [...coreRes.assumptions],
    };
  }

  const clean = text.trim().toLowerCase().replace(/^starting\s+|^in\s+/i, "");
  const bareMonth = MONTH_NAME_TO_NUMBER[clean];
  if (bareMonth) {
    const startYear = Number.parseInt(startMonth.slice(0, 4), 10);
    const startMon = Number.parseInt(startMonth.slice(5, 7), 10);
    const year = bareMonth >= startMon ? startYear : startYear + 1;
    return {
      ok: true,
      value: `${year}-${String(bareMonth).padStart(2, "0")}`,
      assumptions: [],
    };
  }

  return { ok: false };
}

function sourceMatchesResolvedMonth(
  sourceText: string,
  resolvedYYYYMM: string,
): boolean {
  const full = normaliseDateToMonth(sourceText);
  if (full.ok) {
    return full.value === resolvedYYYYMM;
  }

  const tokens = sourceText.toLowerCase().match(/[a-z]+|\d{4}/g) ?? [];
  let sourceMonthNum: number | null = null;
  let sourceYear: string | null = null;
  for (const tok of tokens) {
    if (/^\d{4}$/.test(tok)) {
      sourceYear = tok;
    } else if (MONTH_NAME_TO_NUMBER[tok] !== undefined) {
      sourceMonthNum = MONTH_NAME_TO_NUMBER[tok]!;
    }
  }
  if (sourceMonthNum === null) return false;
  const targetMonthNum = Number.parseInt(resolvedYYYYMM.slice(5, 7), 10);
  if (sourceMonthNum !== targetMonthNum) return false;
  if (sourceYear && sourceYear !== resolvedYYYYMM.slice(0, 4)) return false;
  return true;
}

function parseVerifiedDate(
  raw: RawField | undefined,
  userText: string | null,
  startMonth: string,
): IntentField<string> | null {
  if (!raw || raw.value === null) return null;
  const resolved = resolveDateString(raw.value, startMonth);
  if (!resolved.ok) return null;

  if (!sourceAppearsInInput(raw.sourceText, userText)) return null;
  if (!sourceMatchesResolvedMonth(raw.sourceText, resolved.value)) return null;

  const flagged = resolved.assumptions.length > 0;
  return {
    value: resolved.value,
    sourceText: raw.sourceText,
    ...(flagged ? { flagged: true, assumption: resolved.assumptions[0] } : {}),
  };
}

function parseMethod(
  raw: RawField | undefined,
  userText: string | null,
): IntentField<"cash" | "instalment"> | null {
  if (!raw || raw.value === null) return null;
  const text = raw.value.trim().toLowerCase();
  let normalized: "cash" | "instalment" | null = null;
  if (/^(cash|tunai|full|upfront|once)$/.test(text)) {
    normalized = "cash";
  } else if (
    /(instalment|installment|monthly|bnpl|ansuran|bayar.*bulan|split)/.test(text)
  ) {
    normalized = "instalment";
  }
  if (!normalized) return null;
  if (!sourceAppearsInInput(raw.sourceText, userText)) return null;
  return { value: normalized, sourceText: raw.sourceText };
}

function parseVerifiedName(
  raw: RawField | undefined,
  userText: string | null,
): IntentField<string> | null {
  if (!raw || raw.value === null) return null;
  const name = raw.value.trim();
  if (!name) return null;
  if (!sourceAppearsInInput(raw.sourceText, userText)) return null;
  return { value: name, sourceText: raw.sourceText };
}

export interface NormaliseRawIntentOptions {
  defaultUnstatedPlanStartMonth?: boolean;
}

/**
 * Ground and normalise a raw model-extracted intent item against verbatim `userText`.
 */
export function normaliseRawIntent(
  parsedRaw: RawIntentOutput | null,
  userText: string | null,
  setup: Setup,
  provenance?: CompletionProvenance,
  options?: NormaliseRawIntentOptions,
): ParsedIntent {
  const fields = emptyIntentFields();
  if (!parsedRaw || parsedRaw.kind === "unclear") {
    return {
      kind: "unclear",
      fields,
      missing: ["kind"],
      assumptions: [],
      ...(provenance ? { provenance } : {}),
    };
  }

  const f = parsedRaw.fields;
  const nameField = parseVerifiedName(f.name, userText);
  if (nameField) fields.name = nameField;

  const missing: string[] = [];
  const assumptions: string[] = [];

  if (parsedRaw.kind === "purchase") {
    const amountField = parseVerifiedMoney(f.amount, userText, false);
    if (amountField) {
      fields.amountSen = amountField;
    } else {
      missing.push("amountSen");
    }

    const nField = parseVerifiedTenure(f.n, userText);
    if (nField) {
      fields.n = nField;
    }

    const methodField = parseMethod(f.method, userText);
    if (methodField) {
      fields.method = methodField;
    } else if (nField && nField.value && nField.value >= 2) {
      fields.method = {
        value: "instalment",
        sourceText: nField.sourceText,
      };
    } else {
      missing.push("method");
    }

    if (fields.method.value === "instalment" && fields.n.value === null) {
      missing.push("n");
    }

    const monthField = parseVerifiedDate(f.month, userText, setup.startMonth);
    if (monthField) {
      fields.month = monthField;
      if (monthField.assumption) {
        assumptions.push(`month: ${monthField.assumption}`);
      }
    } else {
      missing.push("month");
      const windowMonths = buildWindowMonths(setup.startMonth);
      const nextMonth = windowMonths[1] ?? setup.startMonth;
      const assumption = `Defaulted start month to next month (${nextMonth})`;
      fields.month = {
        value: nextMonth,
        sourceText: "",
        flagged: true,
        assumption,
      };
      assumptions.push(`month: ${assumption}`);
    }

    const interestField = parseVerifiedMoney(f.totalInterest, userText, true);
    if (interestField) {
      fields.totalInterestSen = interestField;
    } else if (
      fields.method.value === "instalment" ||
      (fields.n.value !== null && fields.n.value >= 2)
    ) {
      const assumption = "Defaulted interest to 0% (RM 0.00)";
      fields.totalInterestSen = {
        value: 0,
        sourceText: "",
        flagged: true,
        assumption,
      };
      assumptions.push(`totalInterestSen: ${assumption}`);
    }

    return {
      kind: "purchase",
      fields,
      missing,
      assumptions,
      ...(provenance ? { provenance } : {}),
    };
  }

  // kind === "plan"
  const monthlyField = parseVerifiedMoney(f.monthlyAmount, userText, false);
  if (monthlyField) {
    fields.monthlyAmountSen = monthlyField;
  } else {
    missing.push("monthlyAmountSen");
  }

  const remainingField = parseVerifiedTenure(f.remainingInstalments, userText);
  if (remainingField) {
    fields.remainingInstalments = remainingField;
  } else {
    missing.push("remainingInstalments");
  }

  const dueField = parseVerifiedDate(
    f.firstDueMonth,
    userText,
    setup.startMonth,
  );
  if (dueField) {
    fields.firstDueMonth = dueField;
    if (dueField.assumption) {
      assumptions.push(`firstDueMonth: ${dueField.assumption}`);
    }
  } else if (options?.defaultUnstatedPlanStartMonth) {
    const assumption = `Defaulted start month to current schedule start month (${setup.startMonth})`;
    fields.firstDueMonth = {
      value: setup.startMonth,
      sourceText: "",
      flagged: true,
      assumption,
    };
    missing.push("firstDueMonth");
    assumptions.push(`firstDueMonth: ${assumption}`);
  } else {
    missing.push("firstDueMonth");
  }

  if (!fields.name.value) {
    missing.push("name");
  }

  return {
    kind: "plan",
    fields,
    missing,
    assumptions,
    ...(provenance ? { provenance } : {}),
  };
}

/**
 * Parse natural speech/text or screenshot input into a grounded `ParsedIntent`.
 * Runs through `completeWithCascade` (`reader` role); never fails outright and never invents unstated amounts/terms.
 */
export async function parseIntent(
  req: ParseIntentRequest,
): Promise<ParsedIntent> {
  const userText = extractUserText(req.input);
  let provenance: CompletionProvenance | undefined;
  let parsedRaw: RawIntentOutput | null = null;

  // Attempt extraction via cascade; retry once on invalid JSON output.
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const routed = await completeWithCascade(
        {
          role: "reader",
          system: INTENT_SYSTEM_PROMPT,
          messages: [{ role: "user", content: req.input }],
          jsonSchema: INTENT_JSON_SCHEMA,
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
      const checked = RawIntentOutputSchema.safeParse(jsonVal);
      if (checked.success) {
        parsedRaw = checked.data;
        break;
      }
    } catch {
      // Fall back cleanly after retry
    }
  }

  return normaliseRawIntent(parsedRaw, userText, req.setup, provenance);
}

function measureMonthImpact(
  setup: Setup,
  existingPlans: readonly Plan[],
  intent: ParsedIntent,
  candidateMonths: readonly string[],
): number {
  if (candidateMonths.length < 2 || intent.fields.amountSen.value === null) {
    return 0;
  }
  const amountSen = intent.fields.amountSen.value;
  const method = intent.fields.method.value ?? "cash";
  const n = intent.fields.n.value ?? 6;
  const schedules = candidateMonths.map((month) => {
    const purchase: Purchase =
      method === "instalment" && n >= 2
        ? {
            name: intent.fields.name.value ?? "Purchase",
            amountSen,
            month,
            method: "instalment",
            n,
            totalInterestSen: intent.fields.totalInterestSen.value ?? 0,
          }
        : {
            name: intent.fields.name.value ?? "Purchase",
            amountSen,
            month,
            method: "cash",
          };
    return buildSchedule(setup, existingPlans, purchase);
  });

  let maxDelta = 0;
  for (let i = 0; i < schedules.length; i += 1) {
    for (let j = i + 1; j < schedules.length; j += 1) {
      let delta = 0;
      const a = schedules[i]!;
      const b = schedules[j]!;
      for (let m = 0; m < a.months.length; m += 1) {
        delta += Math.abs(
          (a.months[m]?.netSen ?? 0) - (b.months[m]?.netSen ?? 0),
        );
      }
      if (delta > maxDelta) maxDelta = delta;
    }
  }
  return maxDelta;
}

/**
 * Pick the highest-impact single clarifying question and return tappable chips.
 * Missing required fields (never defaulted) rank before flagged default confirmations.
 */
export function nextIntentQuestion(
  intent: ParsedIntent,
  setup: Setup,
  existingPlans: readonly Plan[],
): IntentQuestion | null {
  if (intent.kind === "unclear") {
    return {
      field: "kind",
      prompt: "Are you checking a new purchase or adding an existing plan?",
      chips: ["Check a new purchase", "Add existing plan"],
    };
  }

  const windowMonths = buildWindowMonths(setup.startMonth);

  if (intent.kind === "purchase") {
    if (intent.fields.amountSen.value === null) {
      return {
        field: "amountSen",
        prompt: "How much does it cost?",
        chips: ["RM 500", "RM 1,500", "RM 2,500", "RM 4,000"],
      };
    }
    if (intent.fields.method.value === null) {
      return {
        field: "method",
        prompt: "How will you pay for it?",
        chips: ["Cash", "3 months", "6 months", "12 months"],
      };
    }
    if (
      intent.fields.method.value === "instalment" &&
      intent.fields.n.value === null
    ) {
      return {
        field: "n",
        prompt: "How many monthly instalments?",
        chips: ["3 months", "6 months", "12 months"],
      };
    }
    if (intent.fields.month.flagged) {
      const monthChoices = windowMonths.slice(0, 3);
      // Rank by VOI impact across the 3 nearest start months if measurable
      const impact = measureMonthImpact(
        setup,
        existingPlans,
        intent,
        monthChoices,
      );
      const preferred =
        impact > 0 && intent.fields.month.value
          ? [
              intent.fields.month.value,
              ...monthChoices.filter((m) => m !== intent.fields.month.value),
            ]
          : monthChoices;
      return {
        field: "month",
        prompt: "Which month will payments start?",
        chips: preferred,
      };
    }
    if (!intent.fields.name.value) {
      return {
        field: "name",
        prompt: "What item is this purchase for?",
        chips: ["Phone", "Laptop", "Appliance"],
      };
    }
    return null;
  }

  // kind === "plan": follow core required precedence (monthlyAmount > firstDueMonth > remainingInstalments > name)
  if (intent.fields.monthlyAmountSen.value === null) {
    return {
      field: "monthlyAmountSen",
      prompt: "What is the monthly instalment amount?",
      chips: ["RM 200", "RM 500", "RM 600", "RM 1,000"],
    };
  }
  if (intent.fields.firstDueMonth.value === null) {
    return {
      field: "firstDueMonth",
      prompt: "When is the next due month?",
      chips: windowMonths.slice(0, 3),
    };
  }
  if (intent.fields.remainingInstalments.value === null) {
    return {
      field: "remainingInstalments",
      prompt: "How many instalments are remaining?",
      chips: ["3", "4", "6", "12"],
    };
  }
  if (!intent.fields.name.value) {
    return {
      field: "name",
      prompt: "What is this plan called?",
      chips: ["Phone plan", "Laptop BNPL", "Credit card EPP"],
    };
  }
  return null;
}

/**
 * Apply a chip tap or typed answer to a `ParsedIntent`, updating missing/flagged state cleanly.
 */
export function answerIntentQuestion(
  intent: ParsedIntent,
  field: string,
  answer: string,
  setup: Setup,
): ParsedIntent {
  const next: ParsedIntent = {
    ...intent,
    fields: { ...intent.fields },
    missing: [...intent.missing],
    assumptions: [...intent.assumptions],
  };

  if (field === "kind") {
    const lower = answer.trim().toLowerCase();
    next.kind = lower.includes("plan") ? "plan" : "purchase";
    next.missing = next.missing.filter((m) => m !== "kind");
    return next;
  }

  if (field === "amountSen" || field === "monthlyAmountSen" || field === "totalInterestSen") {
    const res = normaliseMoney(answer);
    if (res.ok && (field === "totalInterestSen" ? res.value >= 0 : res.value > 0)) {
      next.fields[field] = { value: res.value, sourceText: answer.trim() };
      next.missing = next.missing.filter((m) => m !== field);
      next.assumptions = next.assumptions.filter((a) => !a.startsWith(`${field}:`));
    }
    return next;
  }

  if (field === "method") {
    const lower = answer.trim().toLowerCase();
    if (lower.includes("cash") || lower.includes("tunai")) {
      next.fields.method = { value: "cash", sourceText: answer.trim() };
      next.fields.n = { value: null, sourceText: "" };
      next.missing = next.missing.filter((m) => m !== "method" && m !== "n");
    } else {
      const tenure = parseTenureMonths(answer);
      next.fields.method = { value: "instalment", sourceText: answer.trim() };
      if (tenure !== null && tenure >= 2) {
        next.fields.n = { value: tenure, sourceText: answer.trim() };
      }
      next.missing = next.missing.filter(
        (m) => m !== "method" && (tenure !== null ? m !== "n" : true),
      );
    }
    return next;
  }

  if (field === "n" || field === "remainingInstalments") {
    const tenure = parseTenureMonths(answer);
    if (tenure !== null && (field === "remainingInstalments" ? tenure >= 1 : tenure >= 2)) {
      next.fields[field] = { value: tenure, sourceText: answer.trim() };
      next.missing = next.missing.filter((m) => m !== field);
    }
    return next;
  }

  if (field === "month" || field === "firstDueMonth") {
    const resolved = resolveDateString(answer, setup.startMonth);
    if (resolved.ok) {
      next.fields[field] = { value: resolved.value, sourceText: answer.trim() };
      next.missing = next.missing.filter((m) => m !== field);
      next.assumptions = next.assumptions.filter((a) => !a.startsWith(`${field}:`));
    }
    return next;
  }

  if (field === "name") {
    const trimmed = answer.trim();
    if (trimmed) {
      next.fields.name = { value: trimmed, sourceText: trimmed };
      next.missing = next.missing.filter((m) => m !== "name");
    }
  }

  return next;
}

/**
 * Convert a `"purchase"` intent with sufficient fields into an engine `Purchase` for live preview.
 */
export function intentToPurchase(intent: ParsedIntent): Purchase | null {
  if (intent.kind !== "purchase") return null;
  const amountSen = intent.fields.amountSen.value;
  const month = intent.fields.month.value;
  const method = intent.fields.method.value;
  if (amountSen === null || amountSen <= 0 || !month || !method) return null;

  const name = intent.fields.name.value?.trim() || "Planned purchase";
  if (method === "cash") {
    return { name, amountSen, month, method: "cash" };
  }
  const n = intent.fields.n.value;
  if (n === null || n < 2) return null;
  return {
    name,
    amountSen,
    month,
    method: "instalment",
    n,
    totalInterestSen: intent.fields.totalInterestSen.value ?? 0,
  };
}

/**
 * Convert a `"plan"` intent into a `PlanDraft` for explicit `ConfirmPlanCard` review.
 * Flagged/missing fields remain flagged so saving is blocked until the user resolves/accepts them.
 */
export function intentToPlanDraft(intent: ParsedIntent): PlanDraft {
  const flaggedFields: Array<
    "name" | "monthlyAmount" | "remainingInstalments" | "firstDueMonth"
  > = [];
  if (!intent.fields.name.value || intent.fields.name.flagged) {
    flaggedFields.push("name");
  }
  if (
    intent.fields.monthlyAmountSen.value === null ||
    intent.fields.monthlyAmountSen.flagged
  ) {
    flaggedFields.push("monthlyAmount");
  }
  if (
    intent.fields.remainingInstalments.value === null ||
    intent.fields.remainingInstalments.flagged
  ) {
    flaggedFields.push("remainingInstalments");
  }
  if (
    !intent.fields.firstDueMonth.value ||
    intent.fields.firstDueMonth.flagged
  ) {
    flaggedFields.push("firstDueMonth");
  }

  const assumptions: PlanDraft["assumptions"] = {};
  if (intent.fields.firstDueMonth.assumption) {
    assumptions.firstDueMonth = [intent.fields.firstDueMonth.assumption];
  }

  return {
    values: {
      name: intent.fields.name.value,
      monthlyAmountSen: intent.fields.monthlyAmountSen.value,
      remainingInstalments: intent.fields.remainingInstalments.value,
      firstDueMonth: intent.fields.firstDueMonth.value,
      totalAmountSen: intent.fields.amountSen.value,
      totalInstalments: intent.fields.n.value,
      outstandingAmountSen: null,
    },
    sourceTexts: {
      ...(intent.fields.name.sourceText
        ? { name: intent.fields.name.sourceText }
        : {}),
      ...(intent.fields.monthlyAmountSen.sourceText
        ? { monthlyAmount: intent.fields.monthlyAmountSen.sourceText }
        : {}),
      ...(intent.fields.remainingInstalments.sourceText
        ? {
            remainingInstalments:
              intent.fields.remainingInstalments.sourceText,
          }
        : {}),
      ...(intent.fields.firstDueMonth.sourceText
        ? { firstDueMonth: intent.fields.firstDueMonth.sourceText }
        : {}),
    },
    confidence: {
      name: intent.fields.name.value ? 1 : 0,
      monthlyAmount: intent.fields.monthlyAmountSen.value !== null ? 1 : 0,
      remainingInstalments:
        intent.fields.remainingInstalments.value !== null ? 1 : 0,
      firstDueMonth: intent.fields.firstDueMonth.value ? 1 : 0,
      totalAmount: intent.fields.amountSen.value !== null ? 1 : 0,
      totalInstalments: intent.fields.n.value !== null ? 1 : 0,
      outstandingAmount: 0,
    },
    flaggedFields,
    assumptions,
    arithmeticErrors: [],
  };
}
