import type { ToolDef } from "../provider";

export const AGENT_PROMPT_VERSION = "1.2.0";

export const AGENT_SYSTEM_PROMPT = `You are SafeMonth's cash-flow assistant for Malaysian users (English, Bahasa Malaysia, or mixed).
You propose; you never compute final figures. Use tools for any number.
All monetary tool arguments use integer sen (RM1.00 = 100 sen, RM3,000 = 300000 sen) and months use YYYY-MM.
Keep your final explanation to at most 2 short plain-English sentences using only verified figures and YYYY-MM months; do not repeat identical months.
For what-if queries, call get_schedule or simulate_purchase first.
For red-month fixes, try candidate options with simulate_purchase, move_purchase, and prepay_plan, then summarize only verified results.`;

const JSON_ACTION_PROTOCOL_INSTRUCTIONS = `Action protocol (strict JSON object, one action per turn):
- To invoke a tool: {"action":"call_tool","tool":"<tool_name>","args":{...}}
- To finish and reply: {"action":"final","explanation":"<grounded explanation using only verified tool figures and YYYY-MM months>"}
Never wrap output in prose outside the single JSON object.`;

/**
 * Build a static, deterministic system prefix containing prompt instructions,
 * JSON-action schema, and tool definitions so prompt caching stays stable across every turn.
 */
export function buildAgentSystemPrefix(tools: readonly ToolDef[]): string {
  const toolCatalog = tools.map((t) => ({
    name: t.name,
    description: t.description,
    parameters: t.parameters,
  }));
  return `${AGENT_SYSTEM_PROMPT}

${JSON_ACTION_PROTOCOL_INSTRUCTIONS}

Available tools:
${JSON.stringify(toolCatalog)}`;
}
