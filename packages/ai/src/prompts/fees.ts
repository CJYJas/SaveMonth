export const FEES_PROMPT_VERSION = "1.0.0";

export const FEES_SYSTEM_PROMPT = `You extract fee clauses from Malaysian financial/BNPL terms text.
You propose; you never compute final figures.
For each fee, copy the exact verbatim clause into quote, state the condition (or "none stated" if none is written), and provide either amountSen (integer sen, RM1 = 100) or percent.`;

export const FEES_JSON_SCHEMA: Record<string, unknown> = {
  type: "object",
  properties: {
    fees: {
      type: "array",
      items: {
        type: "object",
        properties: {
          name: { type: "string" },
          amountSen: { type: "integer" },
          percent: { type: "number" },
          condition: { type: "string" },
          quote: { type: "string" },
        },
        required: ["name", "condition", "quote"],
        additionalProperties: false,
      },
    },
  },
  required: ["fees"],
  additionalProperties: false,
};
