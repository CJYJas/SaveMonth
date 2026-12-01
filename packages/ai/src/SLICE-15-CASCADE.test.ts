import type { Plan, Setup } from "@safemonth/core";
import { describe, expect, it } from "vitest";
import samplePlans from "../../../data/sample-plans.json";
import { runFixRedMonthAgent, runWhatIfAgent } from "./agent";
import { parseConstraints } from "./constraints";
import { draftHardshipLetter } from "./drafter";
import { analyzeFees } from "./fees";
import {
  ESTIMATED_PRICE_TABLE_DATE,
  MODEL_CAPABILITIES,
  MODEL_PRICING,
  ROLE_MODEL_CONFIG,
  UNVERIFIED_MODEL_CAPABILITIES,
} from "./models.config";
import { completeWithCascade, type RoleRouting } from "./provider";
import { createMockProvider } from "./providers/mock";
import { extractPlan } from "./reader";

const FIXTURE_SETUP: Setup = samplePlans.setup;
const FIXTURE_PLANS: Plan[] = samplePlans.plans;

describe("SLICE-15 Step 1a: model registry, cascade policy, and provenance", () => {
  it("SLICE-15-1A-01: models.config defines all 6 roles, default-false capabilities, and dated estimated pricing", () => {
    expect(ROLE_MODEL_CONFIG.reader).toEqual({
      primary: "ilmu-vision-v1.3",
      fallbackAllowed: false,
    });
    expect(ROLE_MODEL_CONFIG.agent).toEqual({
      primary: "ilmu-glm-5.3-flash",
      escalation: "ilmu-glm-5.3",
      fallbackAllowed: true,
    });
    expect(ROLE_MODEL_CONFIG.constraints).toEqual({
      primary: "ilmu-mini-v3.3",
      escalation: "ilmu-glm-5.3-flash",
      fallbackAllowed: true,
    });
    expect(ROLE_MODEL_CONFIG.fees).toEqual({
      primary: "ilmu-glm-5.3",
      fallbackAllowed: true,
    });
    expect(ROLE_MODEL_CONFIG.drafter).toEqual({
      primary: "ilmu-glm-5.3-flash",
      escalation: "ilmu-glm-5.3",
      fallbackAllowed: true,
    });
    expect(ROLE_MODEL_CONFIG.transcribe).toEqual({
      primary: "ilmu-asr-v4.2",
      fallbackAllowed: false,
    });

    expect(UNVERIFIED_MODEL_CAPABILITIES).toEqual({
      image: false,
      jsonMode: false,
      toolCalling: false,
      temperature: false,
    });
    expect(MODEL_CAPABILITIES["ilmu-asr-v4.2"]).toEqual(
      UNVERIFIED_MODEL_CAPABILITIES,
    );
    expect(MODEL_CAPABILITIES["ilmu-vision-v1.3"]).toEqual({
      image: true,
      jsonMode: true,
      toolCalling: false,
      temperature: true,
    });

    expect(ESTIMATED_PRICE_TABLE_DATE).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(MODEL_PRICING["ilmu-glm-5.3-flash"]?.estimated).toBe(true);
    expect(MODEL_PRICING["ilmu-glm-5.3"]?.estimated).toBe(true);
    expect(MODEL_PRICING["ilmu-vision-v1.3"]?.estimated).toBe(true);
  });

  it("SLICE-15-1A-02: unverified capabilities fail explicitly with 'capability not verified' instead of silently skipping", async () => {
    const unverifiedPrimary = createMockProvider({
      name: "ilmu-vision-v1.3",
      capabilities: UNVERIFIED_MODEL_CAPABILITIES,
      responses: [{ text: "{}" }],
    });
    const fallback = createMockProvider({
      name: "openrouter-fallback",
      responses: [{ text: "{}" }],
    });

    await expect(
      completeWithCascade(
        {
          role: "reader",
          system: "sys",
          messages: [
            {
              role: "user",
              content: [
                { type: "image_url", imageUrl: "data:image/png;base64,AA" },
              ],
            },
          ],
        },
        {
          reader: { primary: unverifiedPrimary, fallback, fallbackAllowed: false },
          agent: { primary: fallback },
          constraints: { primary: fallback },
          fees: { primary: fallback },
          drafter: { primary: fallback },
        },
      ),
    ).rejects.toThrow(/capability not verified/i);
  });

  it("SLICE-15-1A-03: cascade order retries primary once, escalates, and uses fallback only when allowed and enabled", async () => {
    const callLog: string[] = [];

    const primary = createMockProvider({
      name: "ilmu-glm-5.3-flash",
      handler: async () => {
        callLog.push("primary");
        throw new Error("timeout");
      },
    });
    const escalation = createMockProvider({
      name: "ilmu-glm-5.3",
      handler: async () => {
        callLog.push("escalation");
        throw new Error("http_502");
      },
    });
    const fallback = createMockProvider({
      name: "openrouter:fallback-model",
      handler: async () => {
        callLog.push("fallback");
        return {
          text: "recovered-fallback",
          usage: { inputTokens: 120, outputTokens: 30, reasoningTokens: 15 },
        };
      },
    });

    const routing: RoleRouting = {
      reader: { primary, fallback, fallbackAllowed: false },
      agent: { primary, escalation, fallback, fallbackAllowed: true },
      constraints: { primary },
      fees: { primary },
      drafter: { primary },
    };

    // Default ALLOW_FALLBACK=false stops before fallback
    await expect(
      completeWithCascade(
        {
          role: "agent",
          system: "sys",
          messages: [{ role: "user", content: "hi" }],
        },
        routing,
      ),
    ).rejects.toThrow("http_502");
    expect(callLog).toEqual(["primary", "primary", "escalation"]);

    // With allowFallback=true on allowed role ("agent"), fallback executes and records provenance
    callLog.length = 0;
    const withFallback = await completeWithCascade(
      {
        role: "agent",
        system: "sys",
        messages: [{ role: "user", content: "hi" }],
      },
      routing,
      { allowFallback: true },
    );
    expect(callLog).toEqual(["primary", "primary", "escalation", "fallback"]);
    expect(withFallback.provenance).toEqual({
      role: "agent",
      provider: "mock",
      model: "openrouter:fallback-model",
      escalated: true,
      fellBack: true,
      inputTokens: 120,
      outputTokens: 30,
      reasoningTokens: 15,
    });
  });

  it("SLICE-15-1A-04: reader and transcribe NEVER fall back to OpenRouter even when allowFallback=true", async () => {
    let fallbackCalled = false;
    const primary = createMockProvider({
      name: "ilmu-vision-v1.3",
      handler: async () => {
        throw new Error("ilmu_down");
      },
    });
    const fallback = createMockProvider({
      name: "openrouter:vision",
      handler: async () => {
        fallbackCalled = true;
        return { text: '{"plans":[]}' };
      },
    });

    const routing: RoleRouting = {
      reader: { primary, fallback, fallbackAllowed: true },
      agent: { primary },
      constraints: { primary },
      fees: { primary },
      drafter: { primary },
      transcribe: { primary, fallback, fallbackAllowed: true },
    };

    await expect(
      completeWithCascade(
        {
          role: "reader",
          system: "sys",
          messages: [{ role: "user", content: "hi" }],
        },
        routing,
        { allowFallback: true },
      ),
    ).rejects.toThrow("ilmu_down");

    await expect(
      completeWithCascade(
        {
          role: "transcribe",
          system: "sys",
          messages: [{ role: "user", content: "audio" }],
        },
        routing,
        { allowFallback: true },
      ),
    ).rejects.toThrow("ilmu_down");

    expect(fallbackCalled).toBe(false);
  });

  it("SLICE-15-1A-05: MockProvider never reports provider as 'ilmu' in provenance; reader temperature=false yields uncalibrated", async () => {
    const sample = JSON.stringify({
      plans: [
        {
          name: { value: "Phone", sourceText: "Phone" },
          monthlyAmount: { value: "RM500", sourceText: "RM500" },
          remainingInstalments: { value: "6", sourceText: "6" },
          firstDueMonth: { value: "2026-12", sourceText: "2026-12" },
        },
      ],
    });
    const mockIlmuNamed = createMockProvider({
      name: "ilmu",
      capabilities: {
        image: true,
        jsonMode: true,
        toolCalling: true,
        temperature: false,
      },
      responses: [
        { text: sample, usage: { inputTokens: 100, outputTokens: 20 } },
        { text: sample, usage: { inputTokens: 100, outputTokens: 20 } },
        { text: sample, usage: { inputTokens: 100, outputTokens: 20 } },
      ],
    });

    const extracted = await extractPlan({
      input: "Phone RM500 x 6 due Dec 2026",
      setup: FIXTURE_SETUP,
      existingPlans: FIXTURE_PLANS,
      routing: {
        reader: { primary: mockIlmuNamed },
        agent: { primary: mockIlmuNamed },
        constraints: { primary: mockIlmuNamed },
        fees: { primary: mockIlmuNamed },
        drafter: { primary: mockIlmuNamed },
      },
    });

    expect(extracted.status).toBe("confirm");
    if (extracted.status !== "confirm") return;
    expect(extracted.draft.confidence.monthlyAmount).toBe("uncalibrated");
    expect(extracted.provenance).toMatchObject({
      role: "reader",
      provider: "mock",
      escalated: false,
      fellBack: false,
      inputTokens: 300,
      outputTokens: 60,
    });
    expect(extracted.provenance?.provider).not.toBe("ilmu");
  });

  it("SLICE-15-1A-06: double Zod parse failure and fee check failure escalate deterministically", async () => {
    const badConstraintsPrimary = createMockProvider({
      name: "ilmu-mini-v3.3",
      responses: [
        { text: "not-json-1", usage: { inputTokens: 10, outputTokens: 5 } },
        { text: "not-json-2", usage: { inputTokens: 10, outputTokens: 5 } },
      ],
    });
    const goodConstraintsEsc = createMockProvider({
      name: "ilmu-glm-5.3-flash",
      responses: [
        {
          text: JSON.stringify({
            constraints: [
              { type: "no_new_instalments", sourceText: "no new instalments" },
            ],
            unparsed: [],
          }),
          usage: { inputTokens: 25, outputTokens: 15 },
        },
      ],
    });

    const baseMock = createMockProvider();
    const constraintRes = await parseConstraints({
      text: "no new instalments",
      setup: FIXTURE_SETUP,
      routing: {
        reader: { primary: baseMock },
        agent: { primary: baseMock },
        constraints: {
          primary: badConstraintsPrimary,
          escalation: goodConstraintsEsc,
        },
        fees: { primary: baseMock },
        drafter: { primary: baseMock },
      },
    });
    expect(constraintRes.constraints).toEqual([{ type: "no_new_instalments" }]);
    expect(constraintRes.provenance).toMatchObject({
      role: "constraints",
      escalated: true,
      fellBack: false,
      inputTokens: 45,
      outputTokens: 25,
    });

    const badFeesPrimary = createMockProvider({
      name: "ilmu-glm-5.3",
      responses: [
        {
          text: JSON.stringify({
            fees: [
              {
                name: "Fake fee",
                amountSen: 9900,
                condition: "Always",
                quote: "Fabricated quote not in terms",
              },
            ],
          }),
          usage: { inputTokens: 20, outputTokens: 10 },
        },
      ],
    });
    const goodFeesFallback = createMockProvider({
      name: "openrouter:fallback",
      responses: [
        {
          text: JSON.stringify({
            fees: [
              {
                name: "Late fee",
                amountSen: 1000,
                condition: "after due date",
                quote: "Late fee of RM10 applies after due date.",
              },
            ],
          }),
          usage: { inputTokens: 30, outputTokens: 15 },
        },
      ],
    });

    const feeRes = await analyzeFees({
      termsText: "Late fee of RM10 applies after due date.",
      routing: {
        reader: { primary: baseMock },
        agent: { primary: baseMock },
        constraints: { primary: baseMock },
        fees: {
          primary: badFeesPrimary,
          fallback: goodFeesFallback,
          fallbackAllowed: true,
        },
        drafter: { primary: baseMock },
      },
      allowFallback: true,
    });
    expect(feeRes.verifiedFees).toHaveLength(1);
    expect(feeRes.provenance).toMatchObject({
      role: "fees",
      fellBack: true,
    });
  });

  it("SLICE-15-1A-07: fix agent runs solvePurchase before escalating on 0 verified fixes (does not escalate if infeasible)", async () => {
    const baseMock = createMockProvider();

    // Case A: genuinely infeasible purchase (RM50,000 laptop in March 2027) -> solver returns 0 options -> DO NOT escalate
    let escCalledInfeasible = false;
    const primaryNoFix = createMockProvider({
      name: "ilmu-glm-5.3-flash",
      responses: [{ text: "No verified fix removes the red month." }],
    });
    const escInfeasible = createMockProvider({
      name: "ilmu-glm-5.3",
      handler: async () => {
        escCalledInfeasible = true;
        return { text: "Should not be called" };
      },
    });

    const infeasibleOut = await runFixRedMonthAgent({
      setup: FIXTURE_SETUP,
      plans: FIXTURE_PLANS,
      purchase: {
        name: "Expensive workstation",
        amountSen: 5000000,
        month: "2027-03",
        method: "cash",
      },
      routing: {
        reader: { primary: baseMock },
        agent: { primary: primaryNoFix, escalation: escInfeasible },
        constraints: { primary: baseMock },
        fees: { primary: baseMock },
        drafter: { primary: baseMock },
      },
    });
    expect(infeasibleOut.verifiedFixes).toEqual([]);
    expect(escCalledInfeasible).toBe(false);
    expect(infeasibleOut.provenance?.escalated).toBe(false);

    // Case B: RM3,000 laptop in March IS feasible via solver -> primary missed it -> DOES escalate
    const primaryMissed = createMockProvider({
      name: "ilmu-glm-5.3-flash",
      responses: [
        {
          toolCalls: [
            {
              id: "c1",
              name: "move_purchase",
              arguments: { newMonth: "2027-04" },
            },
          ],
        },
        { text: "No verified fix found." },
      ],
    });
    const escFindsFix = createMockProvider({
      name: "ilmu-glm-5.3",
      responses: [
        {
          toolCalls: [
            {
              id: "c2",
              name: "simulate_purchase",
              arguments: {
                name: "Laptop",
                amountSen: 300000,
                month: "2027-03",
                method: "instalment",
                n: 6,
              },
            },
          ],
        },
        {
          text: "6-month instalment from 2027-03 keeps 2027-03 at RM400.00 (green).",
        },
      ],
    });

    const feasibleOut = await runFixRedMonthAgent({
      setup: FIXTURE_SETUP,
      plans: FIXTURE_PLANS,
      purchase: {
        name: "Laptop",
        amountSen: 300000,
        month: "2027-03",
        method: "cash",
      },
      routing: {
        reader: { primary: baseMock },
        agent: { primary: primaryMissed, escalation: escFindsFix },
        constraints: { primary: baseMock },
        fees: { primary: baseMock },
        drafter: { primary: baseMock },
      },
    });
    expect(feasibleOut.verifiedFixes).toHaveLength(1);
    expect(feasibleOut.provenance?.escalated).toBe(true);
  });

  it("SLICE-15-1A-08: agent enforces hard model-call cap and wall-clock limit; drafter escalates on double grounding failure", async () => {
    let calls = 0;
    const loopingPrimary = createMockProvider({
      name: "ilmu-glm-5.3-flash",
      handler: async () => {
        calls += 1;
        return {
          toolCalls: [{ id: `t${calls}`, name: "get_schedule", arguments: {} }],
        };
      },
    });
    const clockTimes = [0, 0, 30_000];
    let clockIdx = 0;
    const timedOut = await runWhatIfAgent({
      question: "Can I buy a RM3,000 laptop in March?",
      setup: FIXTURE_SETUP,
      plans: FIXTURE_PLANS,
      routing: {
        reader: { primary: loopingPrimary },
        agent: { primary: loopingPrimary },
        constraints: { primary: loopingPrimary },
        fees: { primary: loopingPrimary },
        drafter: { primary: loopingPrimary },
      },
      maxWallMs: 1000,
      now: () => clockTimes[Math.min(clockIdx++, clockTimes.length - 1)] ?? 30_000,
    });
    expect(timedOut.usedFallbackTemplate).toBe(true);
    expect(calls).toBe(1);

    // Hard model-call cap (~12 including retries/escalations)
    let cappedCalls = 0;
    const flakyAlways = createMockProvider({
      name: "ilmu-glm-5.3-flash",
      handler: async () => {
        cappedCalls += 1;
        return {
          toolCalls: [{ id: `t-${cappedCalls}`, name: "get_schedule", arguments: {} }],
        };
      },
    });
    const hardCapped = await runWhatIfAgent({
      question: "Can I buy a RM3,000 laptop in March?",
      setup: FIXTURE_SETUP,
      plans: FIXTURE_PLANS,
      routing: {
        reader: { primary: flakyAlways },
        agent: { primary: flakyAlways },
        constraints: { primary: flakyAlways },
        fees: { primary: flakyAlways },
        drafter: { primary: flakyAlways },
      },
      now: () => 0,
    });
    expect(hardCapped.usedFallbackTemplate).toBe(true);
    expect(cappedCalls).toBeLessThanOrEqual(12);

    const badDrafter = createMockProvider({
      name: "ilmu-glm-5.3-flash",
      responses: [
        { text: "Please cut my payment to RM999.00 in 2029-01." },
        { text: "Still asking for RM888.00 in 2029-02." },
      ],
    });
    const goodDrafterEsc = createMockProvider({
      name: "ilmu-glm-5.3",
      responses: [
        {
          text: "My total 12-month plan commitment is RM3,800.00.",
          usage: { inputTokens: 40, outputTokens: 20 },
        },
      ],
    });
    const draftOut = await draftHardshipLetter({
      setup: FIXTURE_SETUP,
      plans: FIXTURE_PLANS,
      routing: {
        reader: { primary: loopingPrimary },
        agent: { primary: loopingPrimary },
        constraints: { primary: loopingPrimary },
        fees: { primary: loopingPrimary },
        drafter: { primary: badDrafter, escalation: goodDrafterEsc },
      },
    });
    expect(draftOut.usedFallbackTemplate).toBe(false);
    expect(draftOut.provenance?.escalated).toBe(true);
  });
});
