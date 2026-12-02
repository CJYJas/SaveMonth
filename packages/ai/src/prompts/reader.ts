export const READER_PROMPT_VERSION = "1.1.0";

export const READER_SYSTEM_PROMPT = `You extract instalment and BNPL plan fields from screenshots or natural text (English, Bahasa Melayu, or Manglish).
Extract whatever fields are explicitly mentioned, even when the sentence is incomplete:
- name: item, purchase, or plan name (e.g. "laptop" -> "Laptop")
- provider: BNPL or bank/issuer name ONLY if explicitly stated (e.g. "Atome", "SPayLater", "GrabPayLater"); otherwise null
- totalAmount: total price if mentioned (e.g. "4000 ringgit" -> "4000")
- monthlyAmount: monthly payment ONLY if explicitly stated; never divide or estimate it from totalAmount
- remainingInstalments / totalInstalments: tenure converted to integer months when explicitly stated (e.g. "1 year" or "1 tahun" -> "12", "6 bulan" -> "6")
- firstDueMonth: first due date or month ONLY if explicitly stated; otherwise null

Strict rules:
- You propose; you never compute final figures. Never invent, guess, or hallucinate unmentioned dates, providers, monthly amounts, totals, or interest rates.
- Copy the exact visible or stated text into sourceText for each field. If a field is not mentioned, illegible, or uncertain, set value to null and sourceText to "".`;

const FIELD_SCHEMA = {
  type: "object",
  properties: {
    value: { type: ["string", "null"] },
    sourceText: { type: "string" },
  },
  required: ["value", "sourceText"],
  additionalProperties: false,
} as const;

export const READER_JSON_SCHEMA: Record<string, unknown> = {
  type: "object",
  properties: {
    plans: {
      type: "array",
      items: {
        type: "object",
        properties: {
          name: FIELD_SCHEMA,
          monthlyAmount: FIELD_SCHEMA,
          remainingInstalments: FIELD_SCHEMA,
          firstDueMonth: FIELD_SCHEMA,
          provider: FIELD_SCHEMA,
          totalAmount: FIELD_SCHEMA,
          totalInstalments: FIELD_SCHEMA,
          outstandingAmount: FIELD_SCHEMA,
        },
        required: [
          "name",
          "monthlyAmount",
          "remainingInstalments",
          "firstDueMonth",
        ],
        additionalProperties: false,
      },
    },
  },
  required: ["plans"],
  additionalProperties: false,
};
