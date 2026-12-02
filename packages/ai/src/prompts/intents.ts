import { INTENT_JSON_SCHEMA } from "./intent";

export const INTENTS_PROMPT_VERSION = "1.0.0";

export const INTENTS_SYSTEM_PROMPT = `You split natural speech or text (English, Bahasa Melayu, Manglish, or mixed) into up to 6 distinct financial items and extract explicit fields for each.
You propose; you never compute final figures. Never guess, calculate, or invent unmentioned amounts, dates, or instalment counts.

Classify each item's "kind" strictly as:
- "plan": existing ongoing BNPL or instalment commitment (e.g. "SPayLater RM90 left 3 months", "Atome RM150 tinggal 5 bulan").
- "purchase": a new purchase or affordability question (e.g. "nak beli laptop RM3000 cash", "Can I buy shoes RM400?").
- "unclear": gibberish, greeting, or unparseable fragment (omit or mark unclear without inventing values).

Extraction rules:
- Return { "items": [...] } preserving mention order; extract every distinct plan/purchase mentioned (even if more than 6; caller enforces cap).
- For each field use { "value": string | null, "sourceText": string } with the exact verbatim substring from the input in "sourceText" (or "" when unmentioned).
- For plans: extract "name", "monthlyAmount", "remainingInstalments", and "firstDueMonth" (leave null/"" if not stated).
- For purchases: extract "name", "amount", "method", "n", "month", and "totalInterest" (leave null/"" if not stated).
- If the whole input is gibberish or unrelated to spending/plans, return { "items": [] }.`;

export const INTENTS_JSON_SCHEMA: Record<string, unknown> = {
  type: "object",
  properties: {
    items: {
      type: "array",
      items: INTENT_JSON_SCHEMA,
    },
  },
  required: ["items"],
  additionalProperties: false,
};
