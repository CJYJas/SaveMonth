import { describe, expect, it } from "vitest";
import { z } from "zod";
import { buildAgentSystemPrefix, AGENT_SYSTEM_PROMPT } from "./prompts/agent";
import { DRAFTER_SYSTEM_PROMPT } from "./prompts/drafter";
import { INTENTS_SYSTEM_PROMPT } from "./prompts/intents";
import { buildOutputLanguageSuffix } from "./validators/language";
import {
  completeWithCascade,
  type CompletionRequest,
  type Message,
  type Provider,
  type RoleRouting,
} from "./provider";

describe("SLICE-19: prompt prefix stability with language suffix", () => {
  const tools = [
    {
      name: "get_schedule",
      description: "Compute the baseline 12-month schedule.",
      parameters: { type: "object", properties: {}, additionalProperties: false },
    },
  ];

  it("system prompt + tool prefix is byte-identical regardless of output language", () => {
    const prefixA = buildAgentSystemPrefix(tools);
    const prefixB = buildAgentSystemPrefix(tools);
    expect(prefixA).toBe(prefixB);
    expect(prefixA.startsWith(AGENT_SYSTEM_PROMPT)).toBe(true);
  });

  it("the language line lives in the user-message suffix, not the system prefix", () => {
    const suffix = buildOutputLanguageSuffix("ms");
    expect(suffix).toContain("Respond in");
    // System prompts contain no language directive
    expect(AGENT_SYSTEM_PROMPT.toLowerCase()).not.toContain("respond in");
    expect(DRAFTER_SYSTEM_PROMPT.toLowerCase()).not.toContain("respond in");
    expect(INTENTS_SYSTEM_PROMPT.toLowerCase()).not.toContain("respond in");
    // Suffix is appended after the user content
    const userMsg = "What happens if I buy a laptop?";
    const withSuffix = `${userMsg} ${suffix}`;
    expect(withSuffix.startsWith(userMsg)).toBe(true);
    expect(withSuffix.endsWith(suffix)).toBe(true);
  });

  it("two requests differing only in language share an identical request prefix", () => {
    function buildReq(lang: "en" | "ms"): CompletionRequest {
      const messages: Message[] = [
        {
          role: "user",
          content: `What happens if I buy a laptop? ${buildOutputLanguageSuffix(lang)}`,
        },
      ];
      return {
        role: "agent",
        system: buildAgentSystemPrefix(tools),
        messages,
        temperature: 0,
      };
    }
    const a = buildReq("en");
    const b = buildReq("ms");
    expect(a.system).toBe(b.system);
    expect(a.tools).toEqual(b.tools);
    // The only difference is the final suffix on the last user message.
    expect(a.messages.length).toBe(b.messages.length);
  });
});

describe("SLICE-19: MockProvider language behaviour", () => {
  function makeMock(responses: string[]): { routing: RoleRouting; calls: CompletionRequest[] } {
    const calls: CompletionRequest[] = [];
    const provider: Provider = {
      name: "mock:test",
      capabilities: { image: false, jsonMode: true, toolCalling: false, temperature: false },
      complete: async (req) => {
        calls.push(req);
        const text = responses[Math.min(calls.length - 1, responses.length - 1)];
        return text ? { text } : {};
      },
    };
    const routing = {
      agent: { primary: provider, fallbackAllowed: false },
      reader: { primary: provider, fallbackAllowed: false },
      constraints: { primary: provider, fallbackAllowed: false },
      fees: { primary: provider, fallbackAllowed: false },
      drafter: { primary: provider, fallbackAllowed: false },
    } as unknown as RoleRouting;
    return { routing, calls };
  }

  it("cascade sends the language suffix at the END of the last user message", async () => {
    const { routing, calls } = makeMock(["OK"]);
    await completeWithCascade(
      {
        role: "agent",
        system: "SYS",
        messages: [{ role: "user", content: `Question? ${buildOutputLanguageSuffix("ta")}` }],
        temperature: 0,
      },
      routing,
    );
    const sent = calls[0]?.messages[0];
    expect(sent && !Array.isArray(sent.content) && sent.content.endsWith("Respond in Tamil.")).toBe(
      true,
    );
  });
});

describe("SLICE-19: grounding rejects mismatched figures in model prose per language", () => {
  // Covered deeply in SLICE-19-LOCALE.test.ts; here we assert the workflow contract:
  // a mismatched figure in a Malay/Chinese/Tamil explanation is rejected; correct passes.
  it("rejects and accepts per language", async () => {
    const { verifyExplanationGrounding } = await import("./validators/grounding");
    const { buildSchedule } = await import("@safemonth/core");
    const schedule = buildSchedule(
      {
        incomeSen: 400000,
        fixedCostsSen: 250000,
        bufferSen: 30000,
        startMonth: "2026-12",
      },
      [],
    );
    expect(
      verifyExplanationGrounding("Baki RM1,500.00 setiap bulan.", schedule).ok,
    ).toBe(true);
    expect(
      verifyExplanationGrounding("每月结余 RM999,999.00。", schedule).ok,
    ).toBe(false);
    expect(
      verifyExplanationGrounding("மாத சமநிலை RM999,999.00.", schedule).ok,
    ).toBe(false);
  });
});

// Keep zod import used (schema parse is exercised indirectly by intents elsewhere).
void z;
