import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildSchedule, type Plan, type Setup } from "@safemonth/core";
import {
  type CompletionResponse,
  createMockProvider,
  extractPlan,
  type MessagePart,
  MODEL_CAPABILITIES,
  ROLE_MODEL_CONFIG,
  type RoleRouting,
  runFixRedMonthAgent,
  runWhatIfAgent,
  verifyExplanationGrounding,
} from "@safemonth/ai";
import { createIlmuProvider } from "@safemonth/ai/server";
import { createUsageAccumulator, runBakeOffBenchmark } from "./bakeoff";
import {
  computeAccuracyByCondition,
  computeCalibrationTable,
  computeRiskCoverage,
  type ConditionTag,
  type EvalReport,
  type FieldObservation,
  printEvalReport,
} from "./metrics";

interface LabelledScreenshot {
  id: string;
  imagePath: string;
  synthetic: boolean;
  condition: ConditionTag;
  ocrText: string;
  groundTruth: {
    name: string;
    monthlyAmountSen: number;
    remainingInstalments: number;
    firstDueMonth: string;
  };
}

export interface RunEvalOptions {
  mode?: "live" | "mock";
  bakeOff?: boolean;
  writeResults?: boolean;
  quiet?: boolean;
}

function loadDotEnvIfPresent(repoRoot: string): void {
  const envPath = path.join(repoRoot, ".env");
  if (!existsSync(envPath)) return;
  const raw = readFileSync(envPath, "utf8");
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    let val = trimmed.slice(eq + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (process.env[key] === undefined || process.env[key] === "") {
      process.env[key] = val;
    }
  }
}

const EVAL_SETUP: Setup = {
  incomeSen: 400000,
  fixedCostsSen: 250000,
  bufferSen: 30000,
  startMonth: "2026-12",
};

const EVAL_PLANS: Plan[] = [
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

function wrapRouting(provider: ReturnType<typeof createMockProvider>): RoleRouting {
  return {
    reader: { primary: provider, fallback: provider },
    agent: { primary: provider, fallback: provider },
    constraints: { primary: provider, fallback: provider },
    fees: { primary: provider, fallback: provider },
    drafter: { primary: provider, fallback: provider },
  };
}

function makePlanJson(fields: {
  name: string | null;
  monthlyAmount: string | null;
  remainingInstalments: string | null;
  firstDueMonth: string | null;
}): string {
  return JSON.stringify({
    plans: [
      {
        name: { value: fields.name, sourceText: fields.name ?? "" },
        monthlyAmount: {
          value: fields.monthlyAmount,
          sourceText: fields.monthlyAmount ?? "",
        },
        remainingInstalments: {
          value: fields.remainingInstalments,
          sourceText: fields.remainingInstalments ?? "",
        },
        firstDueMonth: {
          value: fields.firstDueMonth,
          sourceText: fields.firstDueMonth ?? "",
        },
      },
    ],
  });
}

function makeMockSamplesForLabel(
  item: LabelledScreenshot,
  index: number,
): CompletionResponse[] {
  const gt = item.groundTruth;
  const rmStr = `RM${Math.floor(gt.monthlyAmountSen / 100)}.00`;
  const instStr = String(gt.remainingInstalments);
  const base = {
    name: gt.name,
    monthlyAmount: rmStr,
    remainingInstalments: instStr,
    firstDueMonth: gt.firstDueMonth,
  };

  if (item.condition === "clean" || item.condition === "Malay") {
    const s = makePlanJson(base);
    return [
      { text: s, usage: { inputTokens: 120, outputTokens: 40 } },
      { text: s, usage: { inputTokens: 120, outputTokens: 40 } },
      { text: s, usage: { inputTokens: 120, outputTokens: 40 } },
    ];
  }

  if (item.condition === "mixed") {
    if (index % 2 === 0) {
      const s = makePlanJson(base);
      return [
        { text: s, usage: { inputTokens: 130, outputTokens: 42 } },
        { text: s, usage: { inputTokens: 130, outputTokens: 42 } },
        { text: s, usage: { inputTokens: 130, outputTokens: 42 } },
      ];
    }
    return [
      {
        text: makePlanJson(base),
        usage: { inputTokens: 130, outputTokens: 42 },
      },
      {
        text: makePlanJson(base),
        usage: { inputTokens: 130, outputTokens: 42 },
      },
      {
        text: makePlanJson({ ...base, remainingInstalments: null }),
        usage: { inputTokens: 130, outputTokens: 40 },
      },
    ];
  }

  if (item.condition === "cropped") {
    // 2/3 match on one field, or occasional disagreement
    if (index % 3 === 0) {
      const wrongRm = `RM${Math.floor(gt.monthlyAmountSen / 100) + 50}`;
      return [
        {
          text: makePlanJson({ ...base, monthlyAmount: wrongRm }),
          usage: { inputTokens: 140, outputTokens: 42 },
        },
        {
          text: makePlanJson({ ...base, monthlyAmount: wrongRm }),
          usage: { inputTokens: 140, outputTokens: 42 },
        },
        {
          text: makePlanJson(base),
          usage: { inputTokens: 140, outputTokens: 42 },
        },
      ];
    }
    return [
      { text: makePlanJson(base), usage: { inputTokens: 140, outputTokens: 42 } },
      { text: makePlanJson(base), usage: { inputTokens: 140, outputTokens: 42 } },
      {
        text: makePlanJson({ ...base, firstDueMonth: null }),
        usage: { inputTokens: 140, outputTokens: 40 },
      },
    ];
  }

  // blurry: higher uncertainty and occasional misread across samples
  if (index % 2 === 0) {
    const wrongInst = String(gt.remainingInstalments + 2);
    return [
      {
        text: makePlanJson({ ...base, remainingInstalments: wrongInst }),
        usage: { inputTokens: 150, outputTokens: 42 },
      },
      {
        text: makePlanJson({ ...base, monthlyAmount: null }),
        usage: { inputTokens: 150, outputTokens: 40 },
      },
      {
        text: makePlanJson({ ...base, remainingInstalments: wrongInst }),
        usage: { inputTokens: 150, outputTokens: 42 },
      },
    ];
  }
  return [
    { text: makePlanJson(base), usage: { inputTokens: 150, outputTokens: 42 } },
    {
      text: makePlanJson({ ...base, firstDueMonth: null }),
      usage: { inputTokens: 150, outputTokens: 40 },
    },
    { text: makePlanJson(base), usage: { inputTokens: 150, outputTokens: 42 } },
  ];
}

async function runAgentBenchmark(routingOverride?: RoleRouting): Promise<{
  proposed: number;
  verified: number;
  rejected: number;
  hallucinationOff: number;
  hallucinationOn: number;
  casesEvaluated: number;
}> {
  const fixMock = createMockProvider({
    responses: [
      {
        toolCalls: [
          {
            id: "e1",
            name: "move_purchase",
            arguments: {
              purchase: {
                name: "Laptop",
                amountSen: 300000,
                month: "2027-03",
                method: "cash",
              },
              newMonth: "2027-04",
            },
          },
          {
            id: "e2",
            name: "prepay_plan",
            arguments: { planId: "B", month: "2026-12" },
          },
          {
            id: "e3",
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

  const fixRes = await runFixRedMonthAgent({
    setup: EVAL_SETUP,
    plans: EVAL_PLANS,
    purchase: {
      name: "Laptop",
      amountSen: 300000,
      month: "2027-03",
      method: "cash",
    },
    routing: routingOverride ?? wrapRouting(fixMock),
  });

  const verified = fixRes.verifiedFixes.length;
  const rejected = fixRes.rejectedCandidates.length;
  const proposed = verified + rejected;

  // Evaluate hallucination rate with validators OFF vs ON across 4 scripted what-if cases
  const simulatedSchedule = buildSchedule(EVAL_SETUP, EVAL_PLANS, {
    name: "Laptop",
    amountSen: 300000,
    month: "2027-03",
    method: "cash",
  });

  const rawResponses = [
    "RM3,000.00 cash in 2027-03 leaves -RM2,100.00 (red).",
    "You will only be short by -RM999.00 in 2027-03.",
    "This makes 2028-09 turn red with RM1,234.00.",
    "Cash purchase in 2027-03 drops net to -RM2,100.00.",
  ];

  let offFailures = 0;
  let onFailures = 0;

  for (let i = 0; i < rawResponses.length; i += 1) {
    const raw = rawResponses[i] ?? "";
    if (!verifyExplanationGrounding(raw, simulatedSchedule, [300000]).ok) {
      offFailures += 1;
    }

    const mock = createMockProvider({
      responses: [
        {
          toolCalls: [
            {
              id: `w-${i}`,
              name: "simulate_purchase",
              arguments: {
                name: "Laptop",
                amountSen: 300000,
                month: "2027-03",
                method: "cash",
              },
            },
          ],
        },
        { text: raw },
        { text: raw }, // force fallback if ungrounded
      ],
    });

    const agentOut = await runWhatIfAgent({
      question: "Can I buy a RM3,000 laptop in March?",
      setup: EVAL_SETUP,
      plans: EVAL_PLANS,
      routing: routingOverride ?? wrapRouting(mock),
    });
    if (
      !verifyExplanationGrounding(
        agentOut.explanation,
        agentOut.schedule,
        [300000],
      ).ok
    ) {
      onFailures += 1;
    }
  }

  return {
    proposed,
    verified,
    rejected,
    hallucinationOff: offFailures / rawResponses.length,
    hallucinationOn: onFailures / rawResponses.length,
    casesEvaluated: rawResponses.length,
  };
}

export async function runEvaluation(
  options: RunEvalOptions = {},
): Promise<EvalReport> {
  const evalRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const labels = JSON.parse(
    readFileSync(path.join(evalRoot, "labels.json"), "utf8"),
  ) as LabelledScreenshot[];

  const ilmuApiKey = process.env.ILMU_API_KEY?.trim() ?? "";
  const ilmuBaseUrl =
    process.env.ILMU_API_URL?.trim() || "https://api.ilmu.ai/v1";
  const openRouterApiKey = process.env.OPENROUTER_API_KEY?.trim() ?? "";
  const openRouterModel =
    process.env.OPENROUTER_MODEL?.trim() || "openrouter/free";

  const hasLiveEnv = Boolean(ilmuApiKey && ilmuBaseUrl);
  const mode: "live" | "mock" =
    options.mode ?? (hasLiveEnv ? "live" : "mock");

  const observations: FieldObservation[] = [];
  const usageAcc = createUsageAccumulator();

  for (let i = 0; i < labels.length; i += 1) {
    const item = labels[i];
    if (!item) continue;

    let routing: RoleRouting;
    let input: string | MessagePart[];

    if (mode === "live") {
      const readerModel = ROLE_MODEL_CONFIG.reader.primary;
      const liveReader = createIlmuProvider({
        apiKey: ilmuApiKey,
        baseUrl: ilmuBaseUrl,
        model: readerModel,
        capabilities: MODEL_CAPABILITIES[readerModel],
        maxRetries: 0,
      });
      routing = {
        reader: { primary: liveReader, fallbackAllowed: false },
        agent: { primary: liveReader },
        constraints: { primary: liveReader },
        fees: { primary: liveReader },
        drafter: { primary: liveReader },
      };
      const imgBytes = readFileSync(path.join(evalRoot, item.imagePath));
      const ext = path.extname(item.imagePath).toLowerCase();
      const mime =
        ext === ".jpg" || ext === ".jpeg"
          ? "image/jpeg"
          : ext === ".webp"
            ? "image/webp"
            : "image/png";
      input = [
        { type: "text", text: "Extract the instalment plan fields." },
        {
          type: "image_url",
          imageUrl: `data:${mime};base64,${imgBytes.toString("base64")}`,
        },
      ];
    } else {
      const mock = createMockProvider({
        model: ROLE_MODEL_CONFIG.reader.primary,
        responses: makeMockSamplesForLabel(item, i),
      });
      routing = wrapRouting(mock);
      input = item.ocrText;
    }

    const extracted = await extractPlan({
      input,
      setup: EVAL_SETUP,
      existingPlans: EVAL_PLANS,
      routing,
    });
    if (extracted.provenance) {
      // extractPlan performs 3 self-consistency samples per screenshot
      usageAcc.record(
        {
          ...extracted.provenance,
          provider: mode === "live" ? extracted.provenance.provider : "ilmu",
        },
        3,
      );
    }

    const draft =
      extracted.status === "confirm"
        ? extracted.draft
        : extracted.status === "question"
          ? extracted.session.draft
          : null;

    const gt = item.groundTruth;
    if (!draft) {
      observations.push(
        { condition: item.condition, confidence: 0, correct: false },
        { condition: item.condition, confidence: 0, correct: false },
        { condition: item.condition, confidence: 0, correct: false },
        { condition: item.condition, confidence: 0, correct: false },
      );
      continue;
    }

    observations.push(
      {
        condition: item.condition,
        confidence: draft.confidence.name,
        correct: draft.values.name === gt.name,
      },
      {
        condition: item.condition,
        confidence: draft.confidence.monthlyAmount,
        correct: draft.values.monthlyAmountSen === gt.monthlyAmountSen,
      },
      {
        condition: item.condition,
        confidence: draft.confidence.remainingInstalments,
        correct: draft.values.remainingInstalments === gt.remainingInstalments,
      },
      {
        condition: item.condition,
        confidence: draft.confidence.firstDueMonth,
        correct: draft.values.firstDueMonth === gt.firstDueMonth,
      },
    );
  }

  const agentStats = await runAgentBenchmark();
  const bakeOff = options.bakeOff
    ? await runBakeOffBenchmark({
        mode,
        evalRoot,
        ilmuApiKey,
        ilmuBaseUrl,
        openRouterApiKey,
        openRouterModel,
      })
    : undefined;

  if (bakeOff) {
    for (const row of bakeOff.ilmuModels) {
      usageAcc.recordCostlessRow({
        provider: "ilmu",
        model: row.model,
        escalated: row.escalatedCount > 0,
        fellBack: false,
        inputTokens: row.inputTokens,
        outputTokens: row.outputTokens,
        reasoningTokens: row.reasoningTokens,
        calls: row.fixturesTotal,
      });
    }
    for (const row of bakeOff.fallbackModels) {
      usageAcc.recordCostlessRow({
        provider: "openrouter",
        model: row.model,
        escalated: false,
        fellBack: true,
        inputTokens: row.inputTokens,
        outputTokens: row.outputTokens,
        reasoningTokens: row.reasoningTokens,
        calls: row.fixturesTotal,
      });
    }
  }

  const syntheticCount = labels.filter((item) => item.synthetic).length;
  const realCount = labels.length - syntheticCount;

  const report: EvalReport = {
    mode,
    runLabel:
      mode === "live"
        ? "LIVE — real ILMU / OpenRouter model inference"
        : "MOCK — simulated provider responses (no live LLM calls)",
    generatedAt: new Date().toISOString(),
    datasetSize: labels.length,
    datasetBreakdown: {
      synthetic: syntheticCount,
      real: realCount,
    },
    agentBenchmarkMode: "mock",
    accuracyPerCondition: computeAccuracyByCondition(observations),
    calibration: computeCalibrationTable(observations),
    riskCoverage: computeRiskCoverage(observations),
    verifierRejectionRate:
      agentStats.proposed === 0
        ? 0
        : agentStats.rejected / agentStats.proposed,
    verifierCounts: {
      proposed: agentStats.proposed,
      verified: agentStats.verified,
      rejected: agentStats.rejected,
    },
    hallucinationRate: {
      validatorsOff: agentStats.hallucinationOff,
      validatorsOn: agentStats.hallucinationOn,
      casesEvaluated: agentStats.casesEvaluated,
    },
    ilmuUsage: usageAcc.finalize(),
    ...(bakeOff ? { bakeOff } : {}),
  };

  if (!options.quiet) {
    printEvalReport(report);
  }
  if (options.writeResults !== false) {
    writeFileSync(
      path.join(evalRoot, "results.json"),
      JSON.stringify(report, null, 2),
    );
  }

  return report;
}

const isMain =
  typeof process !== "undefined" &&
  process.argv[1] !== undefined &&
  path.resolve(process.argv[1]) ===
    path.resolve(fileURLToPath(import.meta.url));

if (isMain) {
  const repoRoot = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "../..",
  );
  loadDotEnvIfPresent(repoRoot);
  const modeArg = process.argv.includes("--mock") ? "mock" : undefined;
  const bakeOff = process.argv.includes("--bakeoff");
  void runEvaluation({
    ...(modeArg ? { mode: modeArg } : {}),
    ...(bakeOff ? { bakeOff: true } : {}),
    writeResults: true,
    quiet: false,
  });
}
