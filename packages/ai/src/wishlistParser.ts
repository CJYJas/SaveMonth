import { z } from "zod";
import {
  buildWindowMonths,
  normaliseDateToMonth,
  normaliseMoney,
  type Plan,
  type Setup,
  type WishlistPlanResult,
  type YearMonth,
} from "@safemonth/core";
import {
  extractUserText,
  type IntentField,
  parseSpokenNumberWords,
  RawFieldSchema,
  stripJsonFences,
} from "./intent";
import {
  WISHLIST_JSON_SCHEMA,
  WISHLIST_PROMPT_VERSION,
  WISHLIST_SYSTEM_PROMPT,
} from "./prompts/wishlist";
import {
  completeWithCascade,
  type CompletionProvenance,
  mergeProvenance,
  type MessagePart,
  type RoleRouting,
} from "./provider";
import {
  formatSenToRM,
  verifyExplanationGrounding,
} from "./validators/grounding";
import {
  buildOutputLanguageSuffix,
  type OutputLanguage,
} from "./validators/language";
import {
  localeMonthTokenPattern,
  matchLocaleMonth,
} from "./validators/localeMonths";

export const MAX_WISHLIST_PARSED_ITEMS = 5;

const RawWishlistItemSchema = z.object({
  name: RawFieldSchema.optional(),
  amount: RawFieldSchema.optional(),
  earliestMonth: RawFieldSchema.optional(),
  latestMonth: RawFieldSchema.optional(),
  fixedMonth: RawFieldSchema.optional(),
  allowedMethods: RawFieldSchema.optional(),
  allowedTerms: RawFieldSchema.optional(),
  interest: RawFieldSchema.optional(),
  required: RawFieldSchema.optional(),
  priority: RawFieldSchema.optional(),
});

const RawWishlistOutputSchema = z.object({
  items: z.array(RawWishlistItemSchema),
  notUnderstood: z.array(z.string()).default([]),
});

export interface ParsedWishlistItem {
  id: string;
  name: IntentField<string>;
  amountSen: IntentField<number>;
  earliestMonth: IntentField<YearMonth>;
  latestMonth: IntentField<YearMonth>;
  allowedMethods: IntentField<Array<"cash" | "instalment">>;
  allowedTerms: IntentField<number[]>;
  interestSen: IntentField<number>;
  required: IntentField<boolean>;
  priority: IntentField<number>;
}

export interface ParseWishlistRequest {
  input: string | MessagePart[];
  setup: Setup;
  routing: RoleRouting;
  temperature?: number;
}

export interface ParseWishlistResult {
  items: ParsedWishlistItem[];
  notUnderstood: string[];
  truncatedCount: number;
  provenance?: CompletionProvenance;
}

export interface DraftWishlistNoteRequest {
  setup: Setup;
  plans: readonly Plan[];
  wishlistResult: WishlistPlanResult;
  routing: RoleRouting;
  outputLanguage?: OutputLanguage;
}

export interface DraftWishlistNoteResult {
  text: string;
  usedFallbackTemplate: boolean;
  provenance?: CompletionProvenance;
}

function normalizeWhitespaceLower(text: string): string {
  return text.trim().replace(/\s+/g, " ").toLowerCase();
}

function sourceAppearsInInput(
  sourceText: string,
  userText: string | null,
): boolean {
  if (!userText) return true;
  const cleanSource = normalizeWhitespaceLower(sourceText);
  if (!cleanSource) return false;
  return normalizeWhitespaceLower(userText).includes(cleanSource);
}

function parseSpokenMoneySen(sourceText: string): number | null {
  const spoken = parseSpokenNumberWords(sourceText);
  if (spoken === null) return null;
  const onlySen =
    /\b(?:sen|cents?)\b/i.test(sourceText) &&
    !/\b(?:rm|myr|ringgit)\b/i.test(sourceText);
  return onlySen ? spoken : spoken * 100;
}

function extractMoneyCandidateFromSource(sourceText: string): string | null {
  const clean = sourceText.trim();
  if (!clean) return null;
  const direct = normaliseMoney(clean);
  if (direct.ok) return clean;
  const match = /(?:rm\s*)?\d[\d,]*(?:\.\d{1,2})?/i.exec(clean);
  return match ? match[0] : null;
}

function verifyMoneyField(
  raw: z.infer<typeof RawFieldSchema> | undefined,
  userText: string | null,
): IntentField<number> {
  if (!raw || raw.value === null || !sourceAppearsInInput(raw.sourceText, userText)) {
    return { value: null, sourceText: "" };
  }
  const parsed = normaliseMoney(raw.value);
  const parsedSen = parsed.ok ? parsed.value : parseSpokenMoneySen(raw.value);
  if (parsedSen === null || parsedSen <= 0) {
    return { value: null, sourceText: "" };
  }
  const token = extractMoneyCandidateFromSource(raw.sourceText);
  if (token) {
    const srcNorm = normaliseMoney(token);
    if (!srcNorm.ok || srcNorm.value !== parsedSen) {
      return { value: null, sourceText: "" };
    }
    return { value: parsedSen, sourceText: raw.sourceText };
  }
  const spoken = parseSpokenMoneySen(raw.sourceText);
  if (spoken !== null && spoken === parsedSen) {
    return { value: parsedSen, sourceText: raw.sourceText };
  }
  return { value: null, sourceText: "" };
}

function stripMonthPrepositions(text: string): string {
  return text
    .trim()
    .replace(
      /^(?:in|by|before|not before|from|starting|until|pada|sebelum|tidak sebelum|mulai|dari|最晚|不早于)\s+/i,
      "",
    )
    .trim();
}

function resolveMonthTokenToWindow(
  text: string,
  windowMonths: readonly YearMonth[],
): YearMonth | null {
  const clean = stripMonthPrepositions(text);
  if (!clean) return null;

  const core = normaliseDateToMonth(clean);
  if (core.ok) {
    return windowMonths.includes(core.value) ? core.value : null;
  }

  let monthNum = matchLocaleMonth(clean);
  if (monthNum === null) {
    const digitMonth = /^(\d{1,2})\s*月$/.exec(clean);
    if (digitMonth?.[1]) {
      const m = Number.parseInt(digitMonth[1], 10);
      if (m >= 1 && m <= 12) monthNum = m;
    }
  }
  if (monthNum === null) {
    const monthRegex = new RegExp(`(${localeMonthTokenPattern()})`, "iu");
    const mMatch = monthRegex.exec(clean);
    if (mMatch?.[1]) {
      monthNum = matchLocaleMonth(mMatch[1]);
    }
  }
  if (monthNum === null) return null;

  const suffix = `-${String(monthNum).padStart(2, "0")}`;
  return windowMonths.find((wm) => wm.endsWith(suffix)) ?? null;
}

function verifyMonthField(
  raw: z.infer<typeof RawFieldSchema> | undefined,
  userText: string | null,
  windowMonths: readonly YearMonth[],
): IntentField<YearMonth> {
  if (!raw || raw.value === null || !sourceAppearsInInput(raw.sourceText, userText)) {
    return { value: null, sourceText: "" };
  }
  const resolvedVal = resolveMonthTokenToWindow(raw.value, windowMonths);
  const resolvedSrc = resolveMonthTokenToWindow(raw.sourceText, windowMonths);
  if (!resolvedVal || !resolvedSrc || resolvedVal !== resolvedSrc) {
    return { value: null, sourceText: "" };
  }
  return { value: resolvedVal, sourceText: raw.sourceText };
}

function verifyAllowedMethodsField(
  raw: z.infer<typeof RawFieldSchema> | undefined,
  userText: string | null,
): IntentField<Array<"cash" | "instalment">> {
  if (!raw || raw.value === null || !sourceAppearsInInput(raw.sourceText, userText)) {
    return { value: null, sourceText: "" };
  }
  const val = raw.value.trim().toLowerCase();
  const src = raw.sourceText.trim().toLowerCase();

  const srcCashCue =
    /\b(?:cash(?:\s+only)?|no\s+instalments?|tunai(?:\s+sahaja)?|bayar\s+penuh|tanpa\s+ansuran)\b/i.test(
      src,
    ) || /现金|只用现金|ரொக்கம்/.test(raw.sourceText);
  const srcInstalmentCue =
    /\b(?:instalments?|monthly|bnpl|ansuran|bulanan)\b/i.test(src) ||
    /\d+\s*(?:months?|mos?|bulan|bln|个月|மாதம்)/i.test(raw.sourceText) ||
    /分期|தவணை/.test(raw.sourceText);

  if (val === "cash" && srcCashCue) {
    return { value: ["cash"], sourceText: raw.sourceText };
  }
  if (val === "instalment" && srcInstalmentCue && !srcCashCue) {
    return { value: ["instalment"], sourceText: raw.sourceText };
  }
  return { value: null, sourceText: "" };
}

function extractTermNumbers(text: string): number[] {
  const found = new Set<number>();
  const matches = text.matchAll(/\b(\d{1,2})\b/g);
  for (const m of matches) {
    const n = Number.parseInt(m[1]!, 10);
    if (Number.isInteger(n) && n >= 2 && n <= 24) {
      found.add(n);
    }
  }
  const zhMatches = text.matchAll(/(\d{1,2})\s*个?月/g);
  for (const m of zhMatches) {
    const n = Number.parseInt(m[1]!, 10);
    if (Number.isInteger(n) && n >= 2 && n <= 24) {
      found.add(n);
    }
  }
  if (found.size === 0) {
    const spoken = parseSpokenNumberWords(text);
    if (spoken !== null && Number.isInteger(spoken)) {
      const isYears = /\b(?:years?|yrs?|tahun|thn|setahun)\b/i.test(text);
      const months = isYears ? spoken * 12 : spoken;
      if (months >= 2 && months <= 24) {
        found.add(months);
      }
    }
  }
  return [...found].sort((a, b) => a - b);
}

function verifyAllowedTermsField(
  raw: z.infer<typeof RawFieldSchema> | undefined,
  userText: string | null,
): IntentField<number[]> {
  if (!raw || raw.value === null || !sourceAppearsInInput(raw.sourceText, userText)) {
    return { value: null, sourceText: "" };
  }
  const valTerms = extractTermNumbers(raw.value);
  const srcTerms = extractTermNumbers(raw.sourceText);
  if (valTerms.length === 0 || srcTerms.length === 0) {
    return { value: null, sourceText: "" };
  }
  const srcSet = new Set(srcTerms);
  if (!valTerms.every((t) => srcSet.has(t))) {
    return { value: null, sourceText: "" };
  }
  return { value: valTerms, sourceText: raw.sourceText };
}

function verifyRequiredField(
  raw: z.infer<typeof RawFieldSchema> | undefined,
  userText: string | null,
): IntentField<boolean> {
  if (!raw || raw.value === null || !sourceAppearsInInput(raw.sourceText, userText)) {
    return { value: null, sourceText: "" };
  }
  if (raw.value.trim().toLowerCase() !== "true") {
    return { value: null, sourceText: "" };
  }
  const hasCue =
    /\b(?:must|need|required|essential|non[- ]?negotiable|wajib|mesti|perlu)\b/i.test(
      raw.sourceText,
    ) || /必须|一定|一定要|必需|கட்டாயம்|அவசியம்/.test(raw.sourceText);
  return hasCue
    ? { value: true, sourceText: raw.sourceText }
    : { value: null, sourceText: "" };
}

function verifyPriorityField(
  raw: z.infer<typeof RawFieldSchema> | undefined,
  userText: string | null,
): IntentField<number> {
  if (!raw || raw.value === null || !sourceAppearsInInput(raw.sourceText, userText)) {
    return { value: null, sourceText: "" };
  }
  const num = Number.parseInt(raw.value.trim(), 10);
  if (!Number.isInteger(num) || num < 1) {
    return { value: null, sourceText: "" };
  }
  const src = raw.sourceText.toLowerCase();
  const explicitMatch = new RegExp(`\\b${num}\\b`).test(src);
  const isFirstCue =
    num === 1 &&
    (/\b(?:most\s+important|top\s+priority|first|1st|paling\s+penting|utama|pertama)\b/i.test(
      src,
    ) ||
      /最重要|第一|首要|மிக முக்கியம்/.test(raw.sourceText));
  const isSecondCue =
    num === 2 && (/\b(?:second|2nd|kedua)\b/i.test(src) || /第二/.test(raw.sourceText));
  const isThirdCue =
    num === 3 && (/\b(?:third|3rd|ketiga)\b/i.test(src) || /第三/.test(raw.sourceText));

  if (explicitMatch || isFirstCue || isSecondCue || isThirdCue) {
    return { value: num, sourceText: raw.sourceText };
  }
  return { value: null, sourceText: "" };
}

/**
 * Parse speech/text wishlist items across any supported language with strict
 * `sourceText` verification. Never invents amounts, months, terms, or priorities.
 */
export async function parseWishlist(
  req: ParseWishlistRequest,
): Promise<ParseWishlistResult> {
  const userText = extractUserText(req.input);
  let provenance: CompletionProvenance | undefined;
  let parsedRaw: z.infer<typeof RawWishlistOutputSchema> | null = null;

  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const routed = await completeWithCascade(
        {
          role: "reader",
          system: `${WISHLIST_SYSTEM_PROMPT}\nPromptVersion:${WISHLIST_PROMPT_VERSION}`,
          messages: [{ role: "user", content: req.input }],
          jsonSchema: WISHLIST_JSON_SCHEMA,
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
      const checked = RawWishlistOutputSchema.safeParse(jsonVal);
      if (checked.success) {
        parsedRaw = checked.data;
        break;
      }
    } catch {
      // Retry once, then fall back cleanly
    }
  }

  const windowMonths = buildWindowMonths(req.setup.startMonth, 12);
  const rawItems = parsedRaw?.items ?? [];
  const verifiedItems: ParsedWishlistItem[] = [];

  for (const raw of rawItems) {
    const nameField: IntentField<string> =
      raw.name?.value &&
      raw.name.value.trim() &&
      sourceAppearsInInput(raw.name.sourceText, userText)
        ? { value: raw.name.value.trim(), sourceText: raw.name.sourceText }
        : { value: null, sourceText: "" };
    const amountSen = verifyMoneyField(raw.amount, userText);

    // Reject completely ungrounded / invented items
    if (nameField.value === null && amountSen.value === null) {
      continue;
    }

    const fixed = verifyMonthField(raw.fixedMonth, userText, windowMonths);
    let earliest = verifyMonthField(raw.earliestMonth, userText, windowMonths);
    let latest = verifyMonthField(raw.latestMonth, userText, windowMonths);
    if (fixed.value !== null) {
      if (earliest.value === null) earliest = fixed;
      if (latest.value === null) latest = fixed;
    }

    const allowedMethods = verifyAllowedMethodsField(
      raw.allowedMethods,
      userText,
    );
    const allowedTerms = verifyAllowedTermsField(raw.allowedTerms, userText);
    const interestSen = verifyMoneyField(raw.interest, userText);
    const required = verifyRequiredField(raw.required, userText);
    const priority = verifyPriorityField(raw.priority, userText);

    const idx = verifiedItems.length + 1;
    verifiedItems.push({
      id: `wish-${idx}`,
      name: nameField,
      amountSen,
      earliestMonth: earliest,
      latestMonth: latest,
      allowedMethods,
      allowedTerms,
      interestSen,
      required,
      priority,
    });
  }

  const truncatedCount = Math.max(
    0,
    verifiedItems.length - MAX_WISHLIST_PARSED_ITEMS,
  );
  const kept = verifiedItems.slice(0, MAX_WISHLIST_PARSED_ITEMS);

  const notUnderstood = [...(parsedRaw?.notUnderstood ?? [])].filter(
    (u) => u.trim().length > 0,
  );
  if (truncatedCount > 0) {
    notUnderstood.push(
      `Kept first ${MAX_WISHLIST_PARSED_ITEMS} items; ${truncatedCount} extra item(s) were not read.`,
    );
  }
  if (
    kept.length === 0 &&
    notUnderstood.length === 0 &&
    userText &&
    userText.trim().length > 0
  ) {
    notUnderstood.push(userText.trim());
  }

  return {
    items: kept,
    notUnderstood,
    truncatedCount,
    ...(provenance ? { provenance } : {}),
  };
}

/** Deterministic fallback summary sentence for wishlist optimiser output. */
export function buildWishlistTemplateNote(result: WishlistPlanResult): string {
  const placedCount = result.scheduled.length;
  const skippedCount = result.skipped.length;
  const limitNote = result.truncated
    ? " Best found within the search limit."
    : "";

  if (result.status === "infeasible") {
    const firstSkipped = result.skipped[0];
    if (firstSkipped) {
      return `No plan places all required items cleanly; ${firstSkipped.itemId} misses by ${formatSenToRM(firstSkipped.closestMissSen)} in ${firstSkipped.closestMissMonth}.${limitNote}`;
    }
    return `No plan places all required items within the safety rules.${limitNote}`;
  }

  if (placedCount === 0 && skippedCount === 0) {
    return "Add up to 5 items above to see what fits in your 12-month cash flow.";
  }

  if (skippedCount === 0) {
    return `All ${placedCount} item${placedCount === 1 ? "" : "s"} fit cleanly in your 12-month schedule.${limitNote}`;
  }

  const firstSkipped = result.skipped[0]!;
  return `${placedCount} item${placedCount === 1 ? "" : "s"} fit cleanly; ${skippedCount} skipped (closest: ${formatSenToRM(firstSkipped.closestMissSen)} short in ${firstSkipped.closestMissMonth}).${limitNote}`;
}

function clampTwoSentences(text: string): string {
  const clean = text.trim();
  if (!clean) return "";
  const sentences = clean.split(/(?<=[.!?])\s+(?=[A-Z\u00C0-\u024F0-9])/);
  return sentences.slice(0, 2).join(" ");
}

/**
 * Optional ILMU explanation (<= 2 sentences) grounded against `wishlistResult.schedule`.
 */
export async function draftWishlistNote(
  req: DraftWishlistNoteRequest,
): Promise<DraftWishlistNoteResult> {
  const template = buildWishlistTemplateNote(req.wishlistResult);
  if (
    req.wishlistResult.scheduled.length === 0 &&
    req.wishlistResult.skipped.length === 0
  ) {
    return { text: template, usedFallbackTemplate: true };
  }

  const extraSen: number[] = [];
  for (const s of req.wishlistResult.scheduled) {
    extraSen.push(s.partsSen.reduce((a, b) => a + b, 0));
    for (const part of s.partsSen) extraSen.push(part);
  }
  for (const sk of req.wishlistResult.skipped) {
    extraSen.push(sk.closestMissSen);
  }

  const payload = {
    status: req.wishlistResult.status,
    truncated: req.wishlistResult.truncated,
    scheduled: req.wishlistResult.scheduled.map((s) => ({
      itemId: s.itemId,
      method: s.method,
      startMonth: s.startMonth,
      termMonths: s.termMonths ?? 1,
      totalRM: formatSenToRM(s.partsSen.reduce((a, b) => a + b, 0)),
    })),
    skipped: req.wishlistResult.skipped.map((sk) => ({
      itemId: sk.itemId,
      reason: sk.reason,
      closestMissRM: formatSenToRM(sk.closestMissSen),
      closestMissMonth: sk.closestMissMonth,
    })),
  };

  let provenance: CompletionProvenance | undefined;
  try {
    const routed = await completeWithCascade(
      {
        role: "drafter",
        system:
          "You summarise a verified wishlist plan in at most 2 concise sentences. Only cite RM figures and YYYY-MM months present in the JSON payload.",
        messages: [
          {
            role: "user",
            content: `Write at most 2 concise sentences summarising:\n${JSON.stringify(payload)} ${buildOutputLanguageSuffix(req.outputLanguage ?? "en")}`,
          },
        ],
        temperature: 0,
      },
      req.routing,
      { allowFallback: true },
    );
    provenance = routed.provenance;
    const raw = routed.response.text?.trim() ?? "";
    if (raw) {
      const check = verifyExplanationGrounding(
        raw,
        req.wishlistResult.schedule,
        extraSen,
      );
      if (check.ok) {
        return {
          text: clampTwoSentences(raw),
          usedFallbackTemplate: false,
          provenance,
        };
      }
    }
  } catch {
    // Fall back deterministically
  }

  return {
    text: template,
    usedFallbackTemplate: true,
    ...(provenance ? { provenance } : {}),
  };
}
