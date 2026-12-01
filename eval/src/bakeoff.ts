import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import type { Plan, Purchase, Setup } from "@safemonth/core";
import {
  analyzeFees,
  type CompletionProvenance,
  type CompletionRole,
  createMockProvider,
  draftHardshipLetter,
  ESTIMATED_PRICE_TABLE_DATE,
  extractPlan,
  type IlmuModelId,
  MODEL_CAPABILITIES,
  parseConstraints,
  type Provider,
  ROLE_MODEL_CONFIG,
  type RoleRouting,
  runFixRedMonthAgent,
  runWhatIfAgent,
} from "@safemonth/ai";
import { createIlmuProvider, createOpenRouterProvider } from "@safemonth/ai/server";
import {
  type BakeOffModelRow,
  type BakeOffReport,
  estimateTokenCostUsd,
  type IlmuUsageSummary,
} from "./metrics";

const BAKEOFF_SETUP: Setup = {
  incomeSen: 400000,
  fixedCostsSen: 250000,
  bufferSen: 30000,
  startMonth: "2026-12",
};

const BAKEOFF_PLANS: Plan[] = [
  {
    id: "A",
    name: "Sample phone plan",
    monthlyAmountSen: 60000,
    remainingInstalments: 4,
    firstDueMonth: "2026-12",
  },
  {
    id: "B",
    name: "Sample appliance plan",
    monthlyAmountSen: 70000,
    remainingInstalments: 2,
    firstDueMonth: "2027-01",
  },
];

const BAKEOFF_PURCHASE: Purchase = {
  name: "Laptop",
  amountSen: 300000,
  month: "2027-03",
  method: "cash",
};

export interface UsageAccumulator {
  record: (prov: CompletionProvenance | undefined, callsCount?: number) => void;
  recordCostlessRow: (opts: {
    provider: "ilmu" | "openrouter" | "mock";
    model: string;
    escalated: boolean;
    fellBack: boolean;
    inputTokens: number;
    outputTokens: number;
    reasoningTokens: number;
    calls: number;
  }) => void;
  finalize: () => IlmuUsageSummary;
}

export function createUsageAccumulator(): UsageAccumulator {
  let totalCalls = 0;
  let ilmuCalls = 0;
  let fallbackCalls = 0;
  let escalatedCalls = 0;
  let totalInputTokens = 0;
  let totalOutputTokens = 0;
  let totalReasoningTokens = 0;
  let estimatedCostUsd = 0;

  const add = (opts: {
    provider: string;
    model: string;
    escalated: boolean;
    fellBack: boolean;
    inputTokens: number;
    outputTokens: number;
    reasoningTokens: number;
    calls: number;
  }) => {
    totalCalls += opts.calls;
    if (opts.fellBack || opts.provider === "openrouter") {
      fallbackCalls += opts.calls;
    } else if (opts.provider === "ilmu") {
      ilmuCalls += opts.calls;
    }
    if (opts.escalated) {
      escalatedCalls += opts.calls;
    }
    totalInputTokens += opts.inputTokens;
    totalOutputTokens += opts.outputTokens;
    totalReasoningTokens += opts.reasoningTokens;
    const est = estimateTokenCostUsd(
      opts.model,
      opts.inputTokens,
      opts.outputTokens,
    );
    estimatedCostUsd = Number((estimatedCostUsd + est.costUsd).toFixed(6));
  };

  return {
    record(prov, callsCount = 1) {
      if (!prov) return;
      add({
        provider: prov.provider,
        model: prov.model,
        escalated: prov.escalated,
        fellBack: prov.fellBack,
        inputTokens: prov.inputTokens,
        outputTokens: prov.outputTokens,
        reasoningTokens: prov.reasoningTokens ?? 0,
        calls: callsCount,
      });
    },
    recordCostlessRow: add,
    finalize(): IlmuUsageSummary {
      return {
        totalCalls,
        ilmuCalls,
        fallbackCalls,
        escalatedCalls,
        totalInputTokens,
        totalOutputTokens,
        totalReasoningTokens,
        estimatedCostUsd,
        pricingAsOfDate: ESTIMATED_PRICE_TABLE_DATE,
        pricingEstimated: true,
        fallbackRate: totalCalls === 0 ? 0 : fallbackCalls / totalCalls,
        escalationRate: totalCalls === 0 ? 0 : escalatedCalls / totalCalls,
      };
    },
  };
}

function makeSingleProviderRouting(provider: Provider): RoleRouting {
  return {
    reader: { primary: provider, fallbackAllowed: false },
    agent: { primary: provider, fallbackAllowed: false },
    constraints: { primary: provider, fallbackAllowed: false },
    fees: { primary: provider, fallbackAllowed: false },
    drafter: { primary: provider, fallbackAllowed: false },
  };
}

function makeMockProviderForRole(
  role: CompletionRole,
  model: string,
  reasoning = 0,
): Provider {
  if (role === "reader") {
    const sample = JSON.stringify({
      plans: [
        {
          name: { value: "Sample Plan", sourceText: "Sample Plan" },
          monthlyAmount: { value: "RM200.00", sourceText: "RM200.00" },
          remainingInstalments: { value: "6", sourceText: "6" },
          firstDueMonth: { value: "2027-01", sourceText: "2027-01" },
        },
      ],
    });
    return createMockProvider({
      name: model,
      model,
      responses: [
        { text: sample, usage: { inputTokens: 160, outputTokens: 45 } },
        { text: sample, usage: { inputTokens: 160, outputTokens: 45 } },
        { text: sample, usage: { inputTokens: 160, outputTokens: 45 } },
      ],
    });
  }

  if (role === "agent") {
    return createMockProvider({
      name: model,
      model,
      responses: [
        {
          toolCalls: [
            {
              id: "b-w1",
              name: "simulate_purchase",
              arguments: BAKEOFF_PURCHASE,
            },
          ],
          usage: {
            inputTokens: 140,
            outputTokens: 35,
            ...(reasoning > 0 ? { reasoningTokens: reasoning } : {}),
          },
        },
        {
          text: "No: RM3,000.00 cash in 2027-03 drops net to -RM2,100.00 (red).",
          usage: {
            inputTokens: 180,
            outputTokens: 28,
            ...(reasoning > 0 ? { reasoningTokens: reasoning } : {}),
          },
        },
        {
          toolCalls: [
            {
              id: "b-f1",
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
          usage: {
            inputTokens: 150,
            outputTokens: 40,
            ...(reasoning > 0 ? { reasoningTokens: reasoning } : {}),
          },
        },
        {
          text: "6-month instalment from 2027-03 keeps 2027-03 at RM400.00 (green).",
          usage: {
            inputTokens: 190,
            outputTokens: 30,
            ...(reasoning > 0 ? { reasoningTokens: reasoning } : {}),
          },
        },
      ],
    });
  }

  if (role === "constraints") {
    return createMockProvider({
      name: model,
      model,
      responses: [
        {
          text: JSON.stringify({
            constraints: [
              { type: "no_new_instalments", sourceText: "no new instalments" },
              {
                type: "protect_savings",
                sourceText: "keep RM200 spare",
                amountText: "RM200",
              },
              {
                type: "max_outflow_in_month",
                sourceText: "keep March under RM3,400",
                monthText: "March",
                amountText: "RM3,400",
              },
            ],
            unparsed: ["make it feel cozy"],
          }),
          usage: { inputTokens: 110, outputTokens: 55 },
        },
      ],
    });
  }

  if (role === "fees") {
    return createMockProvider({
      name: model,
      model,
      responses: [
        {
          text: JSON.stringify({
            fees: [
              {
                name: "late_payment",
                amountSen: 1000,
                condition: "payment received after due date",
                quote:
                  "A late payment fee of RM10 applies if payment is received after the due date.",
              },
              {
                name: "fabricated",
                amountSen: 9900,
                condition: "always",
                quote: "Invented fee not in terms.",
              },
            ],
          }),
          usage: {
            inputTokens: 130,
            outputTokens: 60,
            ...(reasoning > 0 ? { reasoningTokens: reasoning } : {}),
          },
        },
      ],
    });
  }

  return createMockProvider({
    name: model,
    model,
    responses: [
      {
        text: "Dear Issuer, in 2027-01 my net drops to RM200.00 with total commitments of RM3,800.00. I request a restructuring plan.",
        usage: {
          inputTokens: 150,
          outputTokens: 40,
          ...(reasoning > 0 ? { reasoningTokens: reasoning } : {}),
        },
      },
    ],
  });
}

async function evaluateRoleCandidate(params: {
  role: CompletionRole;
  providerLabel: "ilmu" | "openrouter";
  model: string;
  tier: "primary" | "escalation" | "fallback";
  mode: "live" | "mock";
  evalRoot: string;
  ilmuApiKey: string;
  ilmuBaseUrl: string;
  openRouterApiKey: string;
}): Promise<BakeOffModelRow> {
  const {
    role,
    providerLabel,
    model,
    tier,
    mode,
    evalRoot,
    ilmuApiKey,
    ilmuBaseUrl,
    openRouterApiKey,
  } = params;

  const isReasoningModel = model === "ilmu-glm-5.3";
  const provider: Provider =
    mode === "mock"
      ? makeMockProviderForRole(role, model, isReasoningModel ? 18 : 0)
      : providerLabel === "ilmu"
        ? createIlmuProvider({
            apiKey: ilmuApiKey,
            baseUrl: ilmuBaseUrl,
            model,
            capabilities: MODEL_CAPABILITIES[model as IlmuModelId] ?? {
              image: false,
              jsonMode: true,
              toolCalling: true,
              temperature: true,
            },
            maxRetries: 0,
          })
        : createOpenRouterProvider({
            apiKey: openRouterApiKey,
            model,
          });

  const routing = makeSingleProviderRouting(provider);
  const startMs = Date.now();
  let fixturesTotal = 1;
  let passedCount = 0;
  let escalatedCount = 0;
  let inputTokens = 0;
  let outputTokens = 0;
  let reasoningTokens = 0;

  const absorbProv = (prov: CompletionProvenance | undefined) => {
    if (!prov) return;
    inputTokens += prov.inputTokens;
    outputTokens += prov.outputTokens;
    reasoningTokens += prov.reasoningTokens ?? 0;
    if (prov.escalated) escalatedCount += 1;
  };

  try {
    if (role === "reader") {
      fixturesTotal = 1;
      const samplePngPath = path.join(evalRoot, "screenshots", "eval-01.png");
      const input =
        mode === "live" && existsSync(samplePngPath)
          ? [
              { type: "text" as const, text: "Extract the instalment plan fields." },
              {
                type: "image_url" as const,
                imageUrl: `data:image/png;base64,${readFileSync(samplePngPath).toString("base64")}`,
              },
            ]
          : "Sample Plan | RM200.00 x 6 months | due 2027-01-15";

      const res = await extractPlan({
        input,
        setup: BAKEOFF_SETUP,
        existingPlans: BAKEOFF_PLANS,
        routing,
      });
      absorbProv(res.provenance);
      if (
        res.status !== "manual_form" &&
        (res.status === "confirm"
          ? res.draft.values.monthlyAmountSen !== null
          : res.session.draft.values.monthlyAmountSen !== null)
      ) {
        passedCount = 1;
      }
    } else if (role === "agent") {
      fixturesTotal = 2;
      const whatIf = await runWhatIfAgent({
        question: "Can I buy a RM3,000 laptop in March?",
        setup: BAKEOFF_SETUP,
        plans: BAKEOFF_PLANS,
        routing,
      });
      absorbProv(whatIf.provenance);
      if (
        !whatIf.usedFallbackTemplate &&
        whatIf.schedule.months[3]?.netSen === -210000
      ) {
        passedCount += 1;
      }

      const fix = await runFixRedMonthAgent({
        setup: BAKEOFF_SETUP,
        plans: BAKEOFF_PLANS,
        purchase: BAKEOFF_PURCHASE,
        routing,
      });
      absorbProv(fix.provenance);
      if (!fix.usedFallbackTemplate && fix.verifiedFixes.length > 0) {
        passedCount += 1;
      }
    } else if (role === "constraints") {
      fixturesTotal = 1;
      const parsed = await parseConstraints({
        text: "no new instalments, keep RM200 spare, keep March under RM3,400, make it feel cozy",
        setup: BAKEOFF_SETUP,
        routing,
      });
      absorbProv(parsed.provenance);
      if (
        parsed.constraints.length === 3 &&
        parsed.notUnderstood.some((u) => /cozy/i.test(u))
      ) {
        passedCount = 1;
      }
    } else if (role === "fees") {
      fixturesTotal = 1;
      const fees = await analyzeFees({
        termsText:
          "A late payment fee of RM10 applies if payment is received after the due date.",
        routing,
      });
      absorbProv(fees.provenance);
      if (fees.verifiedFees.length === 1) {
        passedCount = 1;
      }
    } else if (role === "drafter") {
      fixturesTotal = 1;
      const drafted = await draftHardshipLetter({
        setup: BAKEOFF_SETUP,
        plans: BAKEOFF_PLANS,
        routing,
      });
      absorbProv(drafted.provenance);
      if (!drafted.usedFallbackTemplate) {
        passedCount = 1;
      }
    }
  } catch {
    // Failure leaves passedCount unincremented; reports honestly.
  }

  const elapsedMs = Date.now() - startMs;
  const est = estimateTokenCostUsd(model, inputTokens, outputTokens);

  return {
    role,
    provider: providerLabel,
    model,
    tier,
    fixturesTotal,
    passedCount,
    successRate: fixturesTotal === 0 ? 0 : passedCount / fixturesTotal,
    avgLatencyMs: fixturesTotal === 0 ? 0 : elapsedMs / fixturesTotal,
    inputTokens,
    outputTokens,
    reasoningTokens,
    estimatedCostUsd: est.costUsd,
    pricingAsOfDate: est.asOfDate,
    pricingEstimated: true,
    escalatedCount,
    escalationRate: fixturesTotal === 0 ? 0 : escalatedCount / fixturesTotal,
  };
}

export async function runBakeOffBenchmark(params: {
  mode: "live" | "mock";
  evalRoot: string;
  ilmuApiKey: string;
  ilmuBaseUrl: string;
  openRouterApiKey: string;
  openRouterModel: string;
}): Promise<BakeOffReport> {
  const ilmuModels: BakeOffModelRow[] = [];
  const fallbackModels: BakeOffModelRow[] = [];

  const completionRoles: CompletionRole[] = [
    "reader",
    "agent",
    "constraints",
    "fees",
    "drafter",
  ];

  for (const role of completionRoles) {
    const spec = ROLE_MODEL_CONFIG[role];
    ilmuModels.push(
      await evaluateRoleCandidate({
        role,
        providerLabel: "ilmu",
        model: spec.primary,
        tier: "primary",
        ...params,
      }),
    );

    if (spec.escalation) {
      ilmuModels.push(
        await evaluateRoleCandidate({
          role,
          providerLabel: "ilmu",
          model: spec.escalation,
          tier: "escalation",
          ...params,
        }),
      );
    }

    // OpenRouter fallback benchmarked SEPARATELY only for roles where fallbackAllowed=true (never reader/transcribe).
    if (
      spec.fallbackAllowed &&
      (params.mode === "mock" ||
        (params.openRouterApiKey.length > 0 && params.openRouterModel.length > 0))
    ) {
      fallbackModels.push(
        await evaluateRoleCandidate({
          role,
          providerLabel: "openrouter",
          model: params.openRouterModel || "openrouter/free",
          tier: "fallback",
          ...params,
        }),
      );
    }
  }

  return {
    mode: params.mode,
    generatedAt: new Date().toISOString(),
    ilmuModels,
    fallbackModels,
  };
}
