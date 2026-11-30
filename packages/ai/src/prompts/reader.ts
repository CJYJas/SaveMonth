export const READER_PROMPT_VERSION = "1.0.0";

export const READER_SYSTEM_PROMPT = `You extract instalment and BNPL plan fields from screenshots or text (English, Bahasa Malaysia, or mixed).
You propose; you never compute final figures. Do not invent or calculate missing totals.
Copy the exact visible text into sourceText for each field, and set value to null if a field is not visible or illegible.`;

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
