export const WISHLIST_PROMPT_VERSION = "1.0.0";

const WISHLIST_FIELD_SCHEMA: Record<string, unknown> = {
  type: "object",
  properties: {
    value: { type: ["string", "null"] },
    sourceText: { type: "string" },
  },
  required: ["value", "sourceText"],
  additionalProperties: false,
};

export const WISHLIST_SYSTEM_PROMPT = `You split a user's natural speech or text (English, Bahasa Melayu, Mandarin, Tamil, or mixed) into up to 5 wishlist items they are considering buying, plus any unparseable fragments.
You propose; you never compute final figures, affordability verdicts, or invent missing fields.

Extraction rules:
- Return { "items": [...], "notUnderstood": [...] } preserving mention order. Extract all distinct items mentioned (even if more than 5; caller caps at 5).
- For each field use { "value": string | null, "sourceText": string } with the exact verbatim substring from input in "sourceText" (or "" when unmentioned).
- Fields per item:
  - "name": short item name
  - "amount": purchase price (e.g. "RM3,000", "dua ribu ringgit")
  - "earliestMonth": earliest allowed month if phrased like "not before March" / "from March" / "starting Mac" / "tidak sebelum Mac"
  - "latestMonth": latest allowed month if phrased like "by June" / "before July" / "sebelum Julai"
  - "fixedMonth": exact target month if phrased like "in June" / "pada Jun" / "六月" / "ஜூன்"
  - "allowedMethods": "cash" when "cash only" / "no instalment" / "tunai sahaja" / "只用现金", "instalment" when instalment-only is stated, else null
  - "allowedTerms": comma-separated instalment months if stated (e.g. "6", "3, 6")
  - "interest": stated total interest amount for an instalment term if mentioned (e.g. "RM120")
  - "required": "true" when explicitly required ("is a must", "must buy", "wajib", "必须买", "கட்டாயம்"), else null
  - "priority": integer string ("1", "2", ...) when explicit importance/order is stated ("most important is X" -> "1", "second" -> "2", "paling penting" -> "1"), else null
- List any unclear, contradictory, or unrecognized phrases verbatim in "notUnderstood".
- If the whole input is gibberish or unrelated to purchases, return { "items": [], "notUnderstood": ["<original text>"] }. Never invent items or numbers.`;

export const WISHLIST_JSON_SCHEMA: Record<string, unknown> = {
  type: "object",
  properties: {
    items: {
      type: "array",
      items: {
        type: "object",
        properties: {
          name: WISHLIST_FIELD_SCHEMA,
          amount: WISHLIST_FIELD_SCHEMA,
          earliestMonth: WISHLIST_FIELD_SCHEMA,
          latestMonth: WISHLIST_FIELD_SCHEMA,
          fixedMonth: WISHLIST_FIELD_SCHEMA,
          allowedMethods: WISHLIST_FIELD_SCHEMA,
          allowedTerms: WISHLIST_FIELD_SCHEMA,
          interest: WISHLIST_FIELD_SCHEMA,
          required: WISHLIST_FIELD_SCHEMA,
          priority: WISHLIST_FIELD_SCHEMA,
        },
        additionalProperties: false,
      },
    },
    notUnderstood: {
      type: "array",
      items: { type: "string" },
    },
  },
  required: ["items", "notUnderstood"],
  additionalProperties: false,
};
