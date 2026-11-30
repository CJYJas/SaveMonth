import { z } from "zod";
import { normaliseMoney } from "@safemonth/core";
import { FEES_JSON_SCHEMA, FEES_SYSTEM_PROMPT } from "./prompts/fees";
import {
  completeWithCascade,
  type CompletionProvenance,
  hasNextCascadeTier,
  mergeProvenance,
  type RoleRouting,
} from "./provider";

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
  provenance?: CompletionProvenance;
}

export interface AnalyzeFeesRequest {
  termsText: string;
  routing: RoleRouting;
  knowledgeBase?: readonly FeeKnowledgeEntry[];
  allowFallback?: boolean;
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

function tryParseRawFees(
  text: string | undefined,
): z.infer<typeof RawFeesOutputSchema> | null {
  if (!text) return null;
  try {
    const json: unknown = JSON.parse(stripJsonFences(text));
    const parsed = RawFeesOutputSchema.safeParse(json);
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/**
 * Run Role 4 Fee Analyst and verify every extracted clause against `termsText`.
 * Triggers cascade when Zod parse fails twice or extracted items fail quote/figure checks.
 */
export async function analyzeFees(
  req: AnalyzeFeesRequest,
): Promise<FeeAnalysisResult> {
  const trimmed = req.termsText.trim();
  if (!trimmed) {
    return { verifiedFees: [], rejectedFees: [] };
  }

  const allowFallback = req.allowFallback ?? false;
  let provenance: CompletionProvenance | undefined;

  const first = await completeWithCascade(
    {
      role: "fees",
      system: FEES_SYSTEM_PROMPT,
      messages: [{ role: "user", content: trimmed }],
      jsonSchema: FEES_JSON_SCHEMA,
      temperature: 0,
    },
    req.routing,
    { allowFallback },
  );
  provenance = mergeProvenance(provenance, first.provenance);

  const evaluateText = (text: string | undefined): FeeAnalysisResult | null => {
    const parsed = tryParseRawFees(text);
    if (!parsed) return null;
    return verifyFeeItems(trimmed, parsed.fees, req.knowledgeBase);
  };

  let evaluated = evaluateText(first.response.text);
  const currentTier: "primary" | "escalation" | "fallback" = first.provenance
    .fellBack
    ? "fallback"
    : first.provenance.escalated
      ? "escalation"
      : "primary";

  const needsRepairOrEscalate =
    !evaluated ||
    (evaluated.verifiedFees.length === 0 && evaluated.rejectedFees.length > 0);
  const nextTier = hasNextCascadeTier(
    "fees",
    req.routing,
    currentTier,
    allowFallback,
  );

  if (needsRepairOrEscalate && nextTier) {
    if (!evaluated) {
      // Double Zod failure check on current tier before moving to next tier.
      try {
        const second = await completeWithCascade(
          {
            role: "fees",
            system: FEES_SYSTEM_PROMPT,
            messages: [
              { role: "user", content: trimmed },
              { role: "assistant", content: first.response.text ?? "" },
              {
                role: "user",
                content:
                  "Return ONLY valid JSON matching { fees: [{ name, amountSen?, percent?, condition, quote }] }.",
              },
            ],
            jsonSchema: FEES_JSON_SCHEMA,
            temperature: 0,
          },
          req.routing,
          { allowFallback, startTier: currentTier },
        );
        provenance = mergeProvenance(provenance, second.provenance);
        evaluated = evaluateText(second.response.text);
      } catch {
        // Proceed to nextTier below.
      }
    }

    const stillFailed =
      !evaluated ||
      (evaluated.verifiedFees.length === 0 && evaluated.rejectedFees.length > 0);
    if (stillFailed) {
      try {
        const escalated = await completeWithCascade(
          {
            role: "fees",
            system: FEES_SYSTEM_PROMPT,
            messages: [{ role: "user", content: trimmed }],
            jsonSchema: FEES_JSON_SCHEMA,
            temperature: 0,
          },
          req.routing,
          { allowFallback, startTier: nextTier },
        );
        provenance = mergeProvenance(provenance, escalated.provenance);
        const escEvaluated = evaluateText(escalated.response.text);
        if (escEvaluated) {
          evaluated = escEvaluated;
        }
      } catch {
        // Return verified/rejected state safely.
      }
    }
  }

  return {
    verifiedFees: evaluated?.verifiedFees ?? [],
    rejectedFees: evaluated?.rejectedFees ?? [],
    ...(provenance ? { provenance } : {}),
  };
}
