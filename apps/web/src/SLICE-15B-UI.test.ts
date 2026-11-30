import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { buildSchedule } from "@safemonth/core";
import { createProxyProvider, type CompletionProvenance } from "@safemonth/ai";
import samplePlans from "../../../data/sample-plans.json";
import { ConstraintSolverPanel } from "./components/ConstraintSolverPanel";
import { FeesAndDrafterPanel } from "./components/FeesAndDrafterPanel";
import { FixTraceView } from "./components/FixTraceView";
import { PlanImportPanel } from "./components/PlanImportPanel";
import { ProvenanceBadge } from "./components/ProvenanceBadge";
import { WhatIfPanel } from "./components/WhatIfPanel";

describe("SLICE-15 Step 1b: ProxyProvider provenance and UI badges", () => {
  it("SLICE-15-1B-05: ProxyProvider forwards cascadeTier and parses server provenance without inventing ILMU", async () => {
    let seenBody: Record<string, unknown> = {};
    const proxy = createProxyProvider({
      getToken: async () => "jwt",
      fetchImpl: async (_url, init) => {
        seenBody = JSON.parse(String(init?.body)) as Record<string, unknown>;
        return new Response(
          JSON.stringify({
            text: "ok",
            provenance: {
              role: "agent",
              provider: "ilmu",
              model: "ilmu-glm-5.3",
              escalated: true,
              fellBack: false,
              inputTokens: 100,
              outputTokens: 40,
              reasoningTokens: 12,
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      },
    });

    const out = await proxy.complete({
      role: "agent",
      system: "sys",
      messages: [{ role: "user", content: "hi" }],
      cascadeTier: "escalation",
    });

    expect(seenBody.cascadeTier).toBe("escalation");
    expect(out.provenance).toEqual({
      role: "agent",
      provider: "ilmu",
      model: "ilmu-glm-5.3",
      escalated: true,
      fellBack: false,
      inputTokens: 100,
      outputTokens: 40,
      reasoningTokens: 12,
    });
  });

  it("SLICE-15-1B-06: ProvenanceBadge renders ILMU/fallback only from server provenance; MockProvider never shows ILMU", () => {
    const ilmuProv: CompletionProvenance = {
      role: "agent",
      provider: "ilmu",
      model: "ilmu-glm-5.3-flash",
      escalated: false,
      fellBack: false,
      inputTokens: 50,
      outputTokens: 20,
    };
    const fallbackProv: CompletionProvenance = {
      role: "agent",
      provider: "openrouter",
      model: "fallback-model",
      escalated: true,
      fellBack: true,
      inputTokens: 50,
      outputTokens: 20,
    };
    const mockProv: CompletionProvenance = {
      role: "agent",
      provider: "mock",
      model: "mock",
      escalated: false,
      fellBack: false,
      inputTokens: 0,
      outputTokens: 0,
    };

    expect(
      renderToStaticMarkup(createElement(ProvenanceBadge, { provenance: ilmuProv })),
    ).toContain("Served by ILMU");

    const fbHtml = renderToStaticMarkup(
      createElement(ProvenanceBadge, { provenance: fallbackProv }),
    );
    expect(fbHtml).toContain("Served by fallback");
    expect(fbHtml).not.toContain("Served by ILMU");

    const mockHtml = renderToStaticMarkup(
      createElement(ProvenanceBadge, { provenance: mockProv }),
    );
    expect(mockHtml).not.toContain("ILMU");

    const schedule = buildSchedule(samplePlans.setup, samplePlans.plans);
    const whatIfHtml = renderToStaticMarkup(
      createElement(WhatIfPanel, {
        setup: samplePlans.setup,
        plans: samplePlans.plans,
        routing: null,
        mode: "live",
        activeResult: {
          explanation: "Verified result.",
          schedule,
          toolCallCount: 1,
          usedFallbackTemplate: false,
          rejectedAttempts: 0,
          groundingMismatches: [],
          provenance: ilmuProv,
        },
        onResult: () => {},
        onClearResult: () => {},
      }),
    );
    expect(whatIfHtml).toContain("Served by ILMU");

    const traceHtml = renderToStaticMarkup(
      createElement(FixTraceView, {
        result: {
          explanation: "Fix trace.",
          verifiedFixes: [],
          rejectedCandidates: [],
          toolCallCount: 1,
          usedFallbackTemplate: false,
          rejectedAttempts: 0,
          groundingMismatches: [],
          provenance: fallbackProv,
        },
        onPreviewFix: () => {},
      }),
    );
    expect(traceHtml).toContain("Served by fallback");

    const constraintHtml = renderToStaticMarkup(
      createElement(ConstraintSolverPanel, {
        setup: samplePlans.setup,
        plans: samplePlans.plans,
        routing: null,
        mode: "live",
        initialProvenance: ilmuProv,
        onPreviewOption: () => {},
      }),
    );
    expect(constraintHtml).toContain("Served by ILMU");

    const feesHtml = renderToStaticMarkup(
      createElement(FeesAndDrafterPanel, {
        setup: samplePlans.setup,
        plans: samplePlans.plans,
        routing: null,
        mode: "live",
        initialFeeResult: { verifiedFees: [], rejectedFees: [], provenance: ilmuProv },
        initialDraftProvenance: fallbackProv,
      }),
    );
    expect(feesHtml).toContain("Served by ILMU");
    expect(feesHtml).toContain("Served by fallback");
  });

  it("SLICE-15-1B-07: privacy line keeps exact D13 wording when fallback off, and names ILMU + OpenRouter when fallback enabled", () => {
    const defaultHtml = renderToStaticMarkup(
      createElement(PlanImportPanel, {
        setup: null,
        existingPlans: [],
        routing: null,
        mode: "live",
        nextPlanId: "plan-1",
        onPlanConfirmed: () => {},
        onOpenManualForm: () => {},
      }),
    );
    expect(defaultHtml).toContain(
      "We store your sign-in details. Plans and screenshots stay on your device; screenshots are sent to our AI provider to be read and are not saved by us.",
    );

    const fallbackHtml = renderToStaticMarkup(
      createElement(PlanImportPanel, {
        setup: null,
        existingPlans: [],
        routing: null,
        mode: "live",
        fallbackEnabled: true,
        nextPlanId: "plan-1",
        onPlanConfirmed: () => {},
        onOpenManualForm: () => {},
      }),
    );
    expect(fallbackHtml).toContain("ILMU");
    expect(fallbackHtml).toContain("OpenRouter");
  });
});
