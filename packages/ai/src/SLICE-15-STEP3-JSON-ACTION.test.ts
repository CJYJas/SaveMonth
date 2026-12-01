import type { Plan, Purchase, Setup } from "@safemonth/core";
import { describe, expect, it } from "vitest";
import samplePlans from "../../../data/sample-plans.json";
import { runFixRedMonthAgent, runWhatIfAgent } from "./agent";
import { createMockProvider } from "./providers/mock";

const FIXTURE_SETUP: Setup = samplePlans.setup;
const FIXTURE_PLANS: Plan[] = samplePlans.plans;
const ENGINE_04_PURCHASE: Purchase = {
  name: "Laptop",
  amountSen: 300000,
  month: "2027-03",
  method: "cash",
};

describe("SLICE-15 Step 3: Agent JSON-Action protocol and prompt caching prefix", () => {
  it("STEP3-01: What-If runs JSON-action call_tool and final cleanly without native toolCalling", async () => {
    const seenToolConfigs: Array<unknown> = [];
    const seenMessages: Array<string> = [];

    const jsonOnlyProvider = createMockProvider({
      name: "ilmu-glm-5.3-flash",
      capabilities: {
        image: false,
        jsonMode: true,
        toolCalling: false,
        temperature: true,
      },
      handler: async (req, idx) => {
        seenToolConfigs.push(req.tools);
        const last = req.messages[req.messages.length - 1];
        seenMessages.push(typeof last?.content === "string" ? last.content : "");

        if (idx === 0) {
          return {
            text: JSON.stringify({
              action: "call_tool",
              tool: "simulate_purchase",
              args: {
                name: "Laptop",
                amountSen: 300000,
                month: "2027-03",
                method: "cash",
              },
            }),
            usage: { inputTokens: 100, outputTokens: 25 },
          };
        }
        return {
          text: JSON.stringify({
            action: "final",
            explanation:
              "A RM3,000.00 cash purchase in 2027-03 leaves March at -RM2,100.00 (red).",
          }),
          usage: { inputTokens: 140, outputTokens: 30 },
        };
      },
    });

    const out = await runWhatIfAgent({
      question: "Can I buy a RM3,000 laptop in March?",
      setup: FIXTURE_SETUP,
      plans: FIXTURE_PLANS,
      routing: {
        reader: { primary: jsonOnlyProvider },
        agent: { primary: jsonOnlyProvider },
        constraints: { primary: jsonOnlyProvider },
        fees: { primary: jsonOnlyProvider },
        drafter: { primary: jsonOnlyProvider },
      },
    });

    // Native tools were NOT sent because toolCalling is false (JSON-action path)
    expect(seenToolConfigs.every((t) => t === undefined || (Array.isArray(t) && t.length === 0))).toBe(true);
    // Tool result was fed back as plain text in messages
    expect(seenMessages[1]).toContain("-210000");
    expect(out.toolCallCount).toBe(1);
    expect(out.usedFallbackTemplate).toBe(false);
    expect(out.schedule.months[3]).toMatchObject({
      month: "2027-03",
      netSen: -210000,
      status: "red",
    });
    expect(out.explanation).toContain("-RM2,100.00");
    expect(out.provenance?.inputTokens).toBe(240);
  });

  it("STEP3-02: Fix-My-Red-Month runs JSON-action call_tool loop and enforces core verifiers", async () => {
    const jsonOnlyProvider = createMockProvider({
      name: "ilmu-glm-5.3-flash",
      capabilities: {
        image: false,
        jsonMode: true,
        toolCalling: false,
        temperature: true,
      },
      responses: [
        {
          text: JSON.stringify({
            action: "call_tool",
            tool: "move_purchase",
            args: { purchase: ENGINE_04_PURCHASE, newMonth: "2027-04" },
          }),
        },
        {
          text: JSON.stringify({
            action: "call_tool",
            tool: "prepay_plan",
            args: { planId: "B", month: "2026-12" },
          }),
        },
        {
          text: JSON.stringify({
            action: "call_tool",
            tool: "simulate_purchase",
            args: {
              name: "Laptop",
              amountSen: 300000,
              month: "2027-03",
              method: "instalment",
              n: 6,
            },
          }),
        },
        {
          text: JSON.stringify({
            action: "final",
            explanation:
              "6-month instalment from 2027-03 keeps 2027-03 at RM400.00 (green).",
          }),
        },
      ],
    });

    const res = await runFixRedMonthAgent({
      setup: FIXTURE_SETUP,
      plans: FIXTURE_PLANS,
      purchase: ENGINE_04_PURCHASE,
      routing: {
        reader: { primary: jsonOnlyProvider },
        agent: { primary: jsonOnlyProvider },
        constraints: { primary: jsonOnlyProvider },
        fees: { primary: jsonOnlyProvider },
        drafter: { primary: jsonOnlyProvider },
      },
    });

    expect(res.toolCallCount).toBe(3);
    expect(res.verifiedFixes).toHaveLength(1);
    expect(res.verifiedFixes[0]?.purchase).toMatchObject({
      method: "instalment",
      n: 6,
      month: "2027-03",
    });
    expect(res.rejectedCandidates).toHaveLength(2);
    expect(res.usedFallbackTemplate).toBe(false);
  });

  it("STEP3-03: malformed JSON action re-asks once with Zod error and escalates on double parse failure", async () => {
    let sawParseFeedback = false;
    const baseMock = createMockProvider();

    const recoveringPrimary = createMockProvider({
      name: "ilmu-glm-5.3-flash",
      capabilities: {
        image: false,
        jsonMode: true,
        toolCalling: false,
        temperature: true,
      },
      handler: async (req, idx) => {
        if (idx === 0) {
          return { text: "Sure! Let me check {broken json" };
        }
        const last = req.messages[req.messages.length - 1];
        if (
          last &&
          typeof last.content === "string" &&
          /Invalid JSON action/i.test(last.content)
        ) {
          sawParseFeedback = true;
        }
        if (idx === 1) {
          return {
            text: JSON.stringify({
              action: "call_tool",
              tool: "get_schedule",
              args: {},
            }),
          };
        }
        return {
          text: JSON.stringify({
            action: "final",
            explanation: "Baseline total plan commitment is RM3,800.00.",
          }),
        };
      },
    });

    const recovered = await runWhatIfAgent({
      question: "What is my baseline?",
      setup: FIXTURE_SETUP,
      plans: FIXTURE_PLANS,
      routing: {
        reader: { primary: baseMock },
        agent: { primary: recoveringPrimary },
        constraints: { primary: baseMock },
        fees: { primary: baseMock },
        drafter: { primary: baseMock },
      },
    });
    expect(sawParseFeedback).toBe(true);
    expect(recovered.usedFallbackTemplate).toBe(false);
    expect(recovered.explanation).toContain("RM3,800.00");

    // Double parse failure -> escalates to stronger tier
    const doubleBadPrimary = createMockProvider({
      name: "ilmu-glm-5.3-flash",
      capabilities: {
        image: false,
        jsonMode: true,
        toolCalling: false,
        temperature: true,
      },
      responses: [
        { text: '{"action":"call_tool"}' }, // missing tool
        { text: "still not valid json" },
      ],
    });
    const goodEscalation = createMockProvider({
      name: "ilmu-glm-5.3",
      capabilities: {
        image: false,
        jsonMode: true,
        toolCalling: false,
        temperature: true,
      },
      responses: [
        {
          text: JSON.stringify({
            action: "final",
            explanation: "Baseline total commitment is RM3,800.00.",
          }),
          usage: { inputTokens: 40, outputTokens: 15 },
        },
      ],
    });

    const escalatedOut = await runWhatIfAgent({
      question: "What is my baseline?",
      setup: FIXTURE_SETUP,
      plans: FIXTURE_PLANS,
      routing: {
        reader: { primary: baseMock },
        agent: { primary: doubleBadPrimary, escalation: goodEscalation },
        constraints: { primary: baseMock },
        fees: { primary: baseMock },
        drafter: { primary: baseMock },
      },
    });
    expect(escalatedOut.usedFallbackTemplate).toBe(false);
    expect(escalatedOut.provenance?.escalated).toBe(true);
  });

  it("STEP3-04: JSON-action mode enforces max 8 tool calls and falls back to template", async () => {
    let idx = 0;
    const infiniteJsonTool = createMockProvider({
      name: "ilmu-glm-5.3-flash",
      capabilities: {
        image: false,
        jsonMode: true,
        toolCalling: false,
        temperature: true,
      },
      handler: async () => {
        idx += 1;
        return {
          text: JSON.stringify({
            action: "call_tool",
            tool: "get_schedule",
            args: {},
          }),
        };
      },
    });

    const res = await runWhatIfAgent({
      question: "Check schedule repeatedly",
      setup: FIXTURE_SETUP,
      plans: FIXTURE_PLANS,
      routing: {
        reader: { primary: infiniteJsonTool },
        agent: { primary: infiniteJsonTool },
        constraints: { primary: infiniteJsonTool },
        fees: { primary: infiniteJsonTool },
        drafter: { primary: infiniteJsonTool },
      },
    });
    expect(res.toolCallCount).toBeLessThanOrEqual(8);
    expect(res.usedFallbackTemplate).toBe(true);
  });

  it("STEP3-05: keeps static system+tools prefix identical across every turn and appends dynamic content last", async () => {
    const systemPrefixes: string[] = [];
    const messageLengths: number[] = [];

    const mock = createMockProvider({
      name: "ilmu-glm-5.3-flash",
      capabilities: {
        image: false,
        jsonMode: true,
        toolCalling: false,
        temperature: true,
      },
      handler: async (req, idx) => {
        systemPrefixes.push(req.system);
        messageLengths.push(req.messages.length);

        if (idx === 0) {
          return {
            text: JSON.stringify({
              action: "call_tool",
              tool: "simulate_purchase",
              args: {
                name: "Laptop",
                amountSen: 300000,
                month: "2027-03",
                method: "cash",
              },
            }),
          };
        }
        if (idx === 1) {
          // Wrong RM triggers grounding retry turn
          return {
            text: JSON.stringify({
              action: "final",
              explanation: "March leaves -RM999.00.",
            }),
          };
        }
        return {
          text: JSON.stringify({
            action: "final",
            explanation: "March leaves -RM2,100.00 (red).",
          }),
        };
      },
    });

    await runWhatIfAgent({
      question: "Can I buy a RM3,000 laptop in March?",
      setup: FIXTURE_SETUP,
      plans: FIXTURE_PLANS,
      toolProtocol: "json_action",
      routing: {
        reader: { primary: mock },
        agent: { primary: mock },
        constraints: { primary: mock },
        fees: { primary: mock },
        drafter: { primary: mock },
      },
    });

    expect(systemPrefixes.length).toBe(3);
    expect(new Set(systemPrefixes).size).toBe(1);
    expect(systemPrefixes[0]).toContain("simulate_purchase");
    expect(systemPrefixes[0]).toContain('"action"');
    // Each subsequent turn appends to messages rather than mutating earlier prefix
    expect(messageLengths[0]).toBe(1);
    expect(messageLengths[1]).toBeGreaterThan(messageLengths[0] ?? 0);
    expect(messageLengths[2]).toBeGreaterThan(messageLengths[1] ?? 0);
  });
});
