import { z } from "zod";
import { normaliseMoney } from "@safemonth/core";
import { FEES_JSON_SCHEMA, FEES_SYSTEM_PROMPT } from "./prompts/fees";
import { completeWithRouting, type RoleRouting } from "./provider";

export interface FeeKnowledgeEntry {
  issuer: string;
  source: string;
  clause: string;
  fee: string;
  amountSen?: number;
  condition: string;
}

const RawFeeItemSchema = z.object({
  name: z.string().min(1),
  amountSen: z.number().int().nonnegative().optional(),
  percent: z.number().nonnegative().optional(),
  condition: z.string(),
  quote: z.string(),
});

const RawFeesOutputSchema = z.object({
  fees: z.array(RawFeeItemSchema),
});

export type RawFeeItem = z.infer<typeof RawFeeItemSchema>;

export interface VerifiedFee {
  name: string;
  amountSen?: number;
  percent?: number;
  condition: string;
  quote: string;
  matchedKbEntry?: FeeKnowledgeEntry;
}

export interface RejectedFee {
  name: string;
  quote: string;
  reason: string;
}

export interface FeeAnalysisResult {
  verifiedFees: VerifiedFee[];
  rejectedFees: RejectedFee[];
}

export interface AnalyzeFeesRequest {
  termsText: string;
  routing: RoleRouting;
  knowledgeBase?: readonly FeeKnowledgeEntry[];
}

function normaliseWhitespace(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

function stripJsonFences(text: string): string {
  const trimmed = text.trim();
  const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed);
  return fenced?.[1]?.trim() ?? trimmed;
}

function quoteContainsSen(quote: string, targetSen: number): boolean {
  const rmRegex = /(?:RM|MYR)\s*\d[\d.,]*/gi;
  for (const match of quote.matchAll(rmRegex)) {
    const cleaned = match[0].replace(/[.,]+$/, "");
    const parsed = normaliseMoney(cleaned);
    if (parsed.ok && parsed.value === targetSen) {
      return true;
    }
  }
  return false;
}

function quoteContainsPercent(quote: string, targetPercent: number): boolean {
  const pctRegex = /(\d+(?:\.\d+)?)\s*%/g;
  for (const match of quote.matchAll(pctRegex)) {
    const val = Number(match[1]);
    if (Number.isFinite(val) && Math.abs(val - targetPercent) < 1e-6) {
      return true;
    }
  }
  return false;
}

/**
 * Deterministically verify model-extracted fees against the source text:
 * (a) quote is a substring of source after whitespace normalisation;
 * (b) figure (RM sen or %) appears inside quote;
 * (c) condition is present or explicitly "none stated".
 */
export function verifyFeeItems(
  termsText: string,
  items: readonly RawFeeItem[],
  knowledgeBase: readonly FeeKnowledgeEntry[] = [],
): FeeAnalysisResult {
  const normSource = normaliseWhitespace(termsText);
  const verifiedFees: VerifiedFee[] = [];
  const rejectedFees: RejectedFee[] = [];

  for (const item of items) {
    const normQuote = normaliseWhitespace(item.quote);
    if (!normQuote || !normSource.includes(normQuote)) {
      rejectedFees.push({
        name: item.name,
        quote: item.quote,
        reason: "Quote not found in source text",
      });
      continue;
    }

    const trimmedCondition = item.condition.trim();
    if (!trimmedCondition) {
      rejectedFees.push({
        name: item.name,
        quote: item.quote,
        reason: "Condition missing",
      });
      continue;
    }

    const hasAmount = item.amountSen !== undefined;
    const hasPercent = item.percent !== undefined;
    if (!hasAmount && !hasPercent) {
      rejectedFees.push({
        name: item.name,
        quote: item.quote,
        reason: "Fee figure (amountSen or percent) missing",
      });
      continue;
    }

    if (
      item.amountSen !== undefined &&
      !quoteContainsSen(item.quote, item.amountSen)
    ) {
      rejectedFees.push({
        name: item.name,
        quote: item.quote,
        reason: "Quoted RM figure does not match amountSen",
      });
      continue;
    }

    if (
      item.percent !== undefined &&
      !quoteContainsPercent(item.quote, item.percent)
    ) {
      rejectedFees.push({
        name: item.name,
        quote: item.quote,
        reason: "Quoted percentage does not match percent",
      });
      continue;
    }

    const matchedKbEntry = knowledgeBase.find(
      (kb) =>
        kb.fee === item.name ||
        normaliseWhitespace(kb.clause) === normQuote,
    );

    verifiedFees.push({
      name: item.name,
      ...(item.amountSen !== undefined ? { amountSen: item.amountSen } : {}),
      ...(item.percent !== undefined ? { percent: item.percent } : {}),
      condition: trimmedCondition,
      quote: item.quote.trim(),
      ...(matchedKbEntry ? { matchedKbEntry } : {}),
    });
  }

  return { verifiedFees, rejectedFees };
}

/**
 * Run Role 4 Fee Analyst and verify every extracted clause against `termsText`.
 */
export async function analyzeFees(
  req: AnalyzeFeesRequest,
): Promise<FeeAnalysisResult> {
  const trimmed = req.termsText.trim();
  if (!trimmed) {
    return { verifiedFees: [], rejectedFees: [] };
  }

  const routed = await completeWithRouting(
    {
      role: "fees",
      system: FEES_SYSTEM_PROMPT,
      messages: [{ role: "user", content: trimmed }],
      jsonSchema: FEES_JSON_SCHEMA,
      temperature: 0,
    },
    req.routing,
  );

  if (!routed.response.text) {
    return { verifiedFees: [], rejectedFees: [] };
  }

  try {
    const json: unknown = JSON.parse(stripJsonFences(routed.response.text));
    const parsed = RawFeesOutputSchema.safeParse(json);
    if (!parsed.success) {
      return { verifiedFees: [], rejectedFees: [] };
    }
    return verifyFeeItems(trimmed, parsed.data.fees, req.knowledgeBase);
  } catch {
    return { verifiedFees: [], rejectedFees: [] };
  }
}
