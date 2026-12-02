export const INTENT_PROMPT_VERSION = "1.0.0";

export const INTENT_SYSTEM_PROMPT = `You classify user cash-flow inputs (English, Bahasa Melayu, Manglish, or screenshots) into one intent and extract explicit fields.
You propose; you never compute final figures. Never guess, calculate, or invent unmentioned amounts, dates, or instalment counts.

Classify "kind" strictly as:
- "purchase": user asks about buying, affording, or splitting a new purchase (e.g. "I want to buy...", "Saya nak beli...", "Can I afford...", "I want a laptop").
- "plan": user describes an existing ongoing commitment, BNPL, or instalment plan (e.g. "My phone plan is...", "Atome RM500 x 6 due Dec 2026").
- "unclear": gibberish, greeting, or input unrelated to a purchase or plan.

Extraction rules:
- Populate each field with { "value": string | null, "sourceText": string }.
- Copy the exact verbatim phrase from the input into "sourceText" (or "" when unmentioned).
- Convert explicit durations to months if clear or pass the explicit snippet (e.g. "1 year" -> "12" or "1 year", "6 bulan" -> "6").
- Set every unmentioned or uncertain field to value: null and sourceText: "".`;

const INTENT_FIELD_SCHEMA = {
  type: "object",
  properties: {
    value: { type: ["string", "null"] },
    sourceText: { type: "string" },
  },
  required: ["value", "sourceText"],
  additionalProperties: false,
} as const;

export const INTENT_JSON_SCHEMA: Record<string, unknown> = {
  type: "object",
  properties: {
    kind: { type: "string", enum: ["plan", "purchase", "unclear"] },
    fields: {
      type: "object",
      properties: {
        name: INTENT_FIELD_SCHEMA,
        amount: INTENT_FIELD_SCHEMA,
        method: INTENT_FIELD_SCHEMA,
        n: INTENT_FIELD_SCHEMA,
        month: INTENT_FIELD_SCHEMA,
        totalInterest: INTENT_FIELD_SCHEMA,
        monthlyAmount: INTENT_FIELD_SCHEMA,
        remainingInstalments: INTENT_FIELD_SCHEMA,
        firstDueMonth: INTENT_FIELD_SCHEMA,
      },
      required: ["name", "amount", "method", "n", "month"],
      additionalProperties: false,
    },
  },
  required: ["kind", "fields"],
  additionalProperties: false,
};
