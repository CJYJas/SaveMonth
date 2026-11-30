export const CONSTRAINTS_PROMPT_VERSION = "1.0.0";

export const CONSTRAINTS_SYSTEM_PROMPT = `You parse natural-language budget constraints (English, Bahasa Malaysia, or mixed) into structured JSON.
You propose; you never compute final figures. Copy the exact money/month text from the user's message into amountText and monthText.
Any phrase you cannot map with certainty must be placed in unparsed rather than guessed.`;

export const CONSTRAINTS_JSON_SCHEMA: Record<string, unknown> = {
  type: "object",
  properties: {
    constraints: {
      type: "array",
      items: {
        type: "object",
        properties: {
          type: {
            type: "string",
            enum: [
              "no_new_instalments",
              "protect_savings",
              "max_outflow_in_month",
              "max_instalment_term",
            ],
          },
          sourceText: { type: "string" },
          amountText: { type: "string" },
          monthText: { type: "string" },
          n: { type: "integer" },
        },
        required: ["type", "sourceText"],
        additionalProperties: false,
      },
    },
    unparsed: {
      type: "array",
      items: { type: "string" },
    },
  },
  required: ["constraints", "unparsed"],
  additionalProperties: false,
};
