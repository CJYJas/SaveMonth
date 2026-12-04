import { z } from "zod";
import {
  buildSchedule,
  ConstraintSchema,
  type Plan,
  prepayPlan,
  type Purchase,
  PurchaseSchema,
  runMonteCarlo,
  type Schedule,
  ScheduleInputSchema,
  type Setup,
  solvePurchase,
  YearMonthSchema,
} from "@safemonth/core";
import { buildAgentSystemPrefix } from "./prompts/agent";
import {
  type CascadeTier,
  completeWithCascade,
  type CompletionProvenance,
  hasNextCascadeTier,
  mergeProvenance,
  type Message,
  type RoleRouting,
  type ToolDef,
} from "./provider";
import {
  buildFixTemplateExplanation,
  buildWhatIfTemplateExplanation,
  formatSenToRM,
  verifyExplanationGrounding,
} from "./validators/grounding";
import {
  buildOutputLanguageSuffix,
  type OutputLanguage,
} from "./validators/language";

const MAX_TOOL_CALLS = 8;
const MAX_MODEL_CALLS = 12;
const MAX_WALL_MS = 25_000;
const MAX_FIXES_SHOWN = 3;

export type AgentToolProtocol = "auto" | "json_action" | "native";

export const AgentActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("call_tool"),
    tool: z.string().min(1),
    args: z.record(z.string(), z.unknown()).default({}),
  }),
  z.object({
    action: z.literal("final"),
    explanation: z.string().min(1),
  }),
]);

export type AgentAction = z.infer<typeof AgentActionSchema>;

function stripJsonFences(text: string): string {
  const trimmed = text.trim();
  const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed);
  return fenced?.[1]?.trim() ?? trimmed;
}

function looksLikeJsonObject(text: string): boolean {
  const stripped = stripJsonFences(text);
  return stripped.startsWith("{");
}

function parseAgentJsonAction(
  rawText: string,
): { ok: true; action: AgentAction } | { ok: false; error: string } {
  const cleaned = stripJsonFences(rawText);
  if (!cleaned) {
    return { ok: false, error: "Empty response; expected JSON action object" };
  }
  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(cleaned);
  } catch (err) {
    return {
      ok: false,
      error: `Invalid JSON syntax (${err instanceof Error ? err.message : "parse error"})`,
    };
  }
  const checked = AgentActionSchema.safeParse(parsedJson);
  if (!checked.success) {
    return {
      ok: false,
      error: checked.error.issues
        .map((i) => `${i.path.join(".") || "root"}: ${i.message}`)
        .join("; "),
    };
  }
  return { ok: true, action: checked.data };
}

function unwrapExplanationText(
  rawText: string,
  requireJsonAction: boolean,
): string {
  const trimmed = rawText.trim();
  if (!trimmed) return "";
  if (requireJsonAction || looksLikeJsonObject(trimmed)) {
    const parsed = parseAgentJsonAction(trimmed);
    if (parsed.ok && parsed.action.action === "final") {
      return parsed.action.explanation.trim();
    }
    if (requireJsonAction) return "";
  }
  return trimmed;
}

interface ParsedToolCallItem {
  id: string;
  name: string;
  arguments: Record<string, unknown>;
  mode: "native" | "json_action";
  rawText: string;
}

type AgentTurnOutcome =
  | { kind: "tool_calls"; tier: CascadeTier; calls: ParsedToolCallItem[] }
  | { kind: "final"; tier: CascadeTier; text: string }
  | { kind: "budget_hit"; tier: CascadeTier };

async function runAgentTurn(params: {
  step: number;
  systemPrefix: string;
  messages: Message[];
  tools: ToolDef[];
  allowNativeTools: boolean;
  requireJsonAction: boolean;
  routing: RoleRouting;
  allowFallback: boolean;
  currentTier: CascadeTier;
  budget: AgentBudgetTracker;
  toolCallCount: number;
}): Promise<AgentTurnOutcome> {
  const {
    step,
    systemPrefix,
    messages,
    tools,
    allowNativeTools,
    requireJsonAction,
    routing,
    allowFallback,
    budget,
    toolCallCount,
  } = params;
  let tier = params.currentTier;

  const invokeModel = async (
    invokeTier: CascadeTier,
    includeTools: boolean,
  ) => {
    const routed = await completeWithCascade(
      {
        role: "agent",
        system: systemPrefix,
        messages,
        ...(includeTools && allowNativeTools && toolCallCount < MAX_TOOL_CALLS
          ? { tools }
          : {}),
        temperature: 0,
      },
      routing,
      {
        allowFallback,
        startTier: invokeTier,
        onBeforeCall: budget.checkCanCall,
      },
    );
    budget.recordProvenance(routed.provenance);
    tier = routed.provenance.fellBack
      ? "fallback"
      : routed.provenance.escalated
        ? "escalation"
        : "primary";
    return routed;
  };

  let firstRouted;
  try {
    firstRouted = await invokeModel(tier, true);
  } catch (err) {
    if (err instanceof AgentBudgetError) {
      return { kind: "budget_hit", tier };
    }
    throw err;
  }

  const nativeCalls = firstRouted.response.toolCalls ?? [];
  if (allowNativeTools && nativeCalls.length > 0) {
    return {
      kind: "tool_calls",
      tier,
      calls: nativeCalls.map((c) => ({
        id: c.id,
        name: c.name,
        arguments: c.arguments,
        mode: "native" as const,
        rawText: firstRouted.response.text ?? "",
      })),
    };
  }

  const rawText = firstRouted.response.text?.trim() ?? "";
  const shouldParseJson = requireJsonAction || looksLikeJsonObject(rawText);
  if (!shouldParseJson) {
    return { kind: "final", tier, text: rawText };
  }

  const firstParse = parseAgentJsonAction(rawText);
  if (firstParse.ok) {
    if (firstParse.action.action === "call_tool") {
      return {
        kind: "tool_calls",
        tier,
        calls: [
          {
            id: `json-${step}`,
            name: firstParse.action.tool,
            arguments: firstParse.action.args,
            mode: "json_action",
            rawText,
          },
        ],
      };
    }
    return { kind: "final", tier, text: firstParse.action.explanation.trim() };
  }

  // Re-ask once with the Zod/JSON parse error on the current tier.
  messages.push({ role: "assistant", content: rawText });
  messages.push({
    role: "user",
    content: `Invalid JSON action (${firstParse.error}). Return ONLY one valid JSON object: {"action":"call_tool","tool":"...","args":{...}} or {"action":"final","explanation":"..."}.`,
  });

  let secondError = firstParse.error;
  try {
    const retryRouted = await invokeModel(tier, false);
    const retryText = retryRouted.response.text?.trim() ?? "";
    const retryParse = parseAgentJsonAction(retryText);
    if (retryParse.ok) {
      if (retryParse.action.action === "call_tool") {
        return {
          kind: "tool_calls",
          tier,
          calls: [
            {
              id: `json-${step}-r`,
              name: retryParse.action.tool,
              arguments: retryParse.action.args,
              mode: "json_action",
              rawText: retryText,
            },
          ],
        };
      }
      return {
        kind: "final",
        tier,
        text: retryParse.action.explanation.trim(),
      };
    }
    secondError = retryParse.error;
  } catch (err) {
    if (err instanceof AgentBudgetError) {
      return { kind: "budget_hit", tier };
    }
  }

  // Double parse failure -> escalate / fallback if configured.
  let nextTier = hasNextCascadeTier("agent", routing, tier, allowFallback);
  while (nextTier) {
    messages.push({
      role: "user",
      content: `Previous tier failed JSON action validation (${secondError}). Respond with ONLY one valid JSON action object.`,
    });
    try {
      const escRouted = await invokeModel(nextTier, false);
      const escText = escRouted.response.text?.trim() ?? "";
      const escParse = parseAgentJsonAction(escText);
      if (escParse.ok) {
        if (escParse.action.action === "call_tool") {
          return {
            kind: "tool_calls",
            tier,
            calls: [
              {
                id: `json-${step}-esc`,
                name: escParse.action.tool,
                arguments: escParse.action.args,
                mode: "json_action",
                rawText: escText,
              },
            ],
          };
        }
        return {
          kind: "final",
          tier,
          text: escParse.action.explanation.trim(),
        };
      }
      if (!requireJsonAction && escText && !looksLikeJsonObject(escText)) {
        return { kind: "final", tier, text: escText };
      }
      secondError = escParse.error;
    } catch (err) {
      if (err instanceof AgentBudgetError) {
        return { kind: "budget_hit", tier };
      }
    }
    tier = nextTier;
    nextTier = hasNextCascadeTier("agent", routing, tier, allowFallback);
  }

  return { kind: "final", tier, text: "" };
}

class AgentBudgetError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AgentBudgetError";
  }
}

interface AgentBudgetTracker {
  checkCanCall: () => void;
  isExceeded: () => boolean;
  recordProvenance: (p: CompletionProvenance) => void;
  getProvenance: () => CompletionProvenance | undefined;
  getModelCalls: () => number;
}

function createAgentBudget(
  maxModelCalls = MAX_MODEL_CALLS,
  maxWallMs = MAX_WALL_MS,
  now: () => number = () => Date.now(),
): AgentBudgetTracker {
  const startedAt = now();
  let modelCalls = 0;
  let provenance: CompletionProvenance | undefined;

  const isExceeded = () =>
    modelCalls >= maxModelCalls || now() - startedAt >= maxWallMs;

  return {
    isExceeded,
    checkCanCall: () => {
      if (modelCalls >= maxModelCalls) {
        throw new AgentBudgetError("model_call_cap_reached");
      }
      if (now() - startedAt >= maxWallMs) {
        throw new AgentBudgetError("wall_clock_limit_reached");
      }
      modelCalls += 1;
    },
    recordProvenance: (p) => {
      provenance = mergeProvenance(provenance, p);
    },
    getProvenance: () => provenance,
    getModelCalls: () => modelCalls,
  };
}

export const WHAT_IF_TOOLS: ToolDef[] = [
  {
    name: "get_schedule",
    description: "Compute the baseline 12-month cash-flow schedule.",
    parameters: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
  },
  {
    name: "simulate_purchase",
    description:
      "Simulate adding a cash or instalment purchase to the 12-month schedule.",
    parameters: {
      type: "object",
      properties: {
        name: { type: "string" },
        amountSen: { type: "integer" },
        month: { type: "string", description: "YYYY-MM" },
        method: { type: "string", enum: ["cash", "instalment"] },
        n: { type: "integer" },
        totalInterestSen: { type: "integer" },
      },
      required: ["amountSen", "month", "method"],
      additionalProperties: false,
    },
  },
  {
    name: "get_probability",
    description:
      "Compute Monte Carlo P(green) for a target month (with optional purchase).",
    parameters: {
      type: "object",
      properties: {
        purchase: { type: "object" },
        month: { type: "string", description: "YYYY-MM" },
      },
      required: ["month"],
      additionalProperties: false,
    },
  },
];

export const FIX_RED_MONTH_TOOLS: ToolDef[] = [
  ...WHAT_IF_TOOLS,
  {
    name: "move_purchase",
    description: "Move a purchase to a different YYYY-MM month.",
    parameters: {
      type: "object",
      properties: {
        purchase: { type: "object" },
        newMonth: { type: "string", description: "YYYY-MM" },
      },
      required: ["newMonth"],
      additionalProperties: false,
    },
  },
  {
    name: "prepay_plan",
    description: "Prepay remaining instalments of an existing plan in a month.",
    parameters: {
      type: "object",
      properties: {
        planId: { type: "string" },
        month: { type: "string", description: "YYYY-MM" },
      },
      required: ["planId", "month"],
      additionalProperties: false,
    },
  },
  {
    name: "solve_with_constraints",
    description:
      "Search cash and instalment options (n=3,6,12) across the 12-month window under user constraints.",
    parameters: {
      type: "object",
      properties: {
        purchase: {
          type: "object",
          properties: {
            name: { type: "string" },
            amountSen: { type: "integer" },
          },
          required: ["name", "amountSen"],
        },
        constraints: { type: "array", items: { type: "object" } },
      },
      required: ["purchase", "constraints"],
      additionalProperties: false,
    },
  },
];

const SimulateArgsSchema = z.object({
  name: z.string().min(1).default("Purchase"),
  amountSen: z.number().int().positive(),
  month: z.string(),
  method: z.enum(["cash", "instalment"]),
  n: z.number().int().min(2).optional(),
  totalInterestSen: z.number().int().min(0).optional(),
});

const MovePurchaseArgsSchema = z.object({
  purchase: PurchaseSchema.optional(),
  newMonth: YearMonthSchema,
});

const PrepayArgsSchema = z.object({
  planId: z.string().min(1),
  month: YearMonthSchema,
});

const SolveArgsSchema = z.object({
  purchase: z.object({
    name: z.string().min(1),
    amountSen: z.number().int().positive(),
  }),
  constraints: z.array(ConstraintSchema),
});

const ProbabilityArgsSchema = z.object({
  purchase: PurchaseSchema.optional(),
  month: YearMonthSchema,
});

export interface WhatIfRequest {
  question: string;
  setup: Setup;
  plans: readonly Plan[];
  routing: RoleRouting;
  /** Language for the final explanation prose (default English). */
  outputLanguage?: OutputLanguage;
  toolProtocol?: AgentToolProtocol;
  allowFallback?: boolean;
  maxModelCalls?: number;
  maxWallMs?: number;
  now?: () => number;
}

export interface WhatIfResult {
  explanation: string;
  schedule: Schedule;
  simulatedPurchase?: Purchase;
  toolCallCount: number;
  usedFallbackTemplate: boolean;
  rejectedAttempts: number;
  groundingMismatches: string[];
  provenance?: CompletionProvenance;
}

export interface FixRedMonthRequest {
  setup: Setup;
  plans: readonly Plan[];
  purchase?: Purchase;
  routing: RoleRouting;
  /** Language for the final explanation prose (default English). */
  outputLanguage?: OutputLanguage;
  question?: string;
  toolProtocol?: AgentToolProtocol;
  allowFallback?: boolean;
  maxModelCalls?: number;
  maxWallMs?: number;
  now?: () => number;
}

export interface VerifiedFix {
  id: string;
  label: string;
  purchase?: Purchase;
  plans: readonly Plan[];
  schedule: Schedule;
}

export interface RejectedCandidate {
  label: string;
  reason: string;
  schedule?: Schedule;
}

export interface FixRedMonthResult {
  explanation: string;
  verifiedFixes: VerifiedFix[];
  rejectedCandidates: RejectedCandidate[];
  toolCallCount: number;
  usedFallbackTemplate: boolean;
  rejectedAttempts: number;
  groundingMismatches: string[];
  provenance?: CompletionProvenance;
}

interface CandidateOutcome {
  label: string;
  plans: readonly Plan[];
  purchase?: Purchase;
  schedule: Schedule;
}

function buildValidPurchaseSchedule(
  setup: Setup,
  plans: readonly Plan[],
  candidatePurchase: unknown,
): { ok: true; purchase: Purchase; schedule: Schedule } | { ok: false; error: string } {
  const validatedPurchase = PurchaseSchema.safeParse(candidatePurchase);
  if (!validatedPurchase.success) {
    return {
      ok: false,
      error: validatedPurchase.error.issues[0]?.message ?? "Invalid purchase",
    };
  }
  const validInput = ScheduleInputSchema.safeParse({
    setup,
    plans: [...plans],
    purchase: validatedPurchase.data,
  });
  if (!validInput.success) {
    return {
      ok: false,
      error:
        validInput.error.issues[0]?.message ??
        "Purchase month must be >= setup.startMonth",
    };
  }
  return {
    ok: true,
    purchase: validatedPurchase.data,
    schedule: buildSchedule(setup, plans, validatedPurchase.data),
  };
}

function executeAgentTool(
  name: string,
  rawArgs: Record<string, unknown>,
  setup: Setup,
  plans: readonly Plan[],
  currentPurchase?: Purchase,
): {
  output: unknown;
  schedule?: Schedule;
  purchase?: Purchase;
  candidate?: CandidateOutcome;
  extraCandidates?: CandidateOutcome[];
  rejectedReason?: { label: string; reason: string };
  extraSen: number[];
} {
  if (name === "get_schedule") {
    const schedule = buildSchedule(setup, plans, currentPurchase);
    return {
      output: { schedule },
      schedule,
      extraSen: [setup.bufferSen],
    };
  }

  if (name === "simulate_purchase") {
    const parsedArgs = SimulateArgsSchema.safeParse(rawArgs);
    if (!parsedArgs.success) {
      return {
        output: {
          error:
            parsedArgs.error.issues[0]?.message ?? "Invalid purchase arguments",
        },
        extraSen: [],
      };
    }

    const candidateRaw =
      parsedArgs.data.method === "cash"
        ? {
            name: parsedArgs.data.name,
            amountSen: parsedArgs.data.amountSen,
            month: parsedArgs.data.month,
            method: "cash" as const,
          }
        : {
            name: parsedArgs.data.name,
            amountSen: parsedArgs.data.amountSen,
            month: parsedArgs.data.month,
            method: "instalment" as const,
            n: parsedArgs.data.n ?? 6,
            totalInterestSen: parsedArgs.data.totalInterestSen ?? 0,
          };

    const built = buildValidPurchaseSchedule(setup, plans, candidateRaw);
    if (!built.ok) {
      return { output: { error: built.error }, extraSen: [] };
    }

    const { purchase, schedule } = built;
    const label =
      purchase.method === "cash"
        ? `${purchase.name} (cash in ${purchase.month})`
        : `${purchase.name} (instalment n=${purchase.n} from ${purchase.month})`;

    return {
      output: { purchase, schedule },
      schedule,
      purchase,
      candidate: { label, plans, purchase, schedule },
      extraSen: [
        setup.bufferSen,
        purchase.amountSen,
        purchase.method === "instalment" ? purchase.totalInterestSen : 0,
      ],
    };
  }

  if (name === "move_purchase") {
    const parsed = MovePurchaseArgsSchema.safeParse(rawArgs);
    if (!parsed.success) {
      return {
        output: {
          error: parsed.error.issues[0]?.message ?? "Invalid move arguments",
        },
        extraSen: [],
      };
    }

    const basePurchase = parsed.data.purchase ?? currentPurchase;
    if (!basePurchase) {
      return {
        output: { error: "No purchase specified to move" },
        extraSen: [],
      };
    }

    const movedRaw = { ...basePurchase, month: parsed.data.newMonth };
    const built = buildValidPurchaseSchedule(setup, plans, movedRaw);
    const label = `Move ${basePurchase.name} to ${parsed.data.newMonth} (${basePurchase.method})`;
    if (!built.ok) {
      return {
        output: { error: built.error },
        rejectedReason: { label, reason: built.error },
        extraSen: [],
      };
    }

    return {
      output: { purchase: built.purchase, schedule: built.schedule },
      schedule: built.schedule,
      purchase: built.purchase,
      candidate: {
        label,
        plans,
        purchase: built.purchase,
        schedule: built.schedule,
      },
      extraSen: [setup.bufferSen, built.purchase.amountSen],
    };
  }

  if (name === "prepay_plan") {
    const parsed = PrepayArgsSchema.safeParse(rawArgs);
    if (!parsed.success) {
      return {
        output: {
          error: parsed.error.issues[0]?.message ?? "Invalid prepay arguments",
        },
        extraSen: [],
      };
    }

    const targetPlan = plans.find((p) => p.id === parsed.data.planId);
    const label = `Prepay ${targetPlan?.name ?? parsed.data.planId} in ${parsed.data.month}`;
    const prepayRes = prepayPlan(
      plans,
      parsed.data.planId,
      parsed.data.month,
      setup.startMonth,
    );
    if (!prepayRes.ok) {
      return {
        output: { error: prepayRes.reason },
        rejectedReason: { label, reason: prepayRes.reason },
        extraSen: [],
      };
    }

    const schedule = buildSchedule(setup, prepayRes.plans, currentPurchase);
    return {
      output: { plans: prepayRes.plans, schedule },
      schedule,
      candidate: {
        label,
        plans: prepayRes.plans,
        ...(currentPurchase ? { purchase: currentPurchase } : {}),
        schedule,
      },
      extraSen: [setup.bufferSen],
    };
  }

  if (name === "solve_with_constraints") {
    const parsed = SolveArgsSchema.safeParse(rawArgs);
    if (!parsed.success) {
      return {
        output: {
          error:
            parsed.error.issues[0]?.message ?? "Invalid solve arguments",
        },
        extraSen: [],
      };
    }

    const solveRes = solvePurchase(
      setup,
      plans,
      parsed.data.purchase,
      parsed.data.constraints,
    );
    const verifiedCandidates: CandidateOutcome[] = solveRes.options.map(
      (opt) => {
        const reVerifiedSchedule = buildSchedule(setup, plans, opt.purchase);
        const label =
          opt.purchase.method === "cash"
            ? `${opt.purchase.name} (cash in ${opt.purchase.month})`
            : `${opt.purchase.name} (instalment n=${opt.purchase.n} from ${opt.purchase.month})`;
        return {
          label,
          plans,
          purchase: opt.purchase,
          schedule: reVerifiedSchedule,
        };
      },
    );

    const extraSen = [
      setup.bufferSen,
      parsed.data.purchase.amountSen,
      ...parsed.data.constraints.flatMap((c) =>
        "amountSen" in c ? [c.amountSen] : [],
      ),
    ];

    return {
      output: {
        baselineRedMonths: solveRes.baselineRedMonths,
        options: verifiedCandidates.map((c) => ({
          purchase: c.purchase,
          schedule: c.schedule,
        })),
      },
      ...(verifiedCandidates[0]
        ? { schedule: verifiedCandidates[0].schedule }
        : {}),
      extraCandidates: verifiedCandidates,
      extraSen,
    };
  }

  if (name === "get_probability") {
    const parsed = ProbabilityArgsSchema.safeParse(rawArgs);
    if (!parsed.success) {
      return {
        output: {
          error:
            parsed.error.issues[0]?.message ?? "Invalid probability arguments",
        },
        extraSen: [],
      };
    }

    const activePurchase = parsed.data.purchase ?? currentPurchase;
    const mc = runMonteCarlo(setup, plans, activePurchase);
    const monthEntry = mc.months.find((m) => m.month === parsed.data.month);
    if (!monthEntry) {
      return {
        output: { error: `Month ${parsed.data.month} is outside the window` },
        extraSen: [],
      };
    }
    return {
      output: { month: monthEntry.month, pGreen: monthEntry.pGreen },
      extraSen: [],
    };
  }

  return { output: { error: `Unknown tool "${name}"` }, extraSen: [] };
}

function describeRejectionReason(
  baselineSchedule: Schedule,
  candidateSchedule: Schedule,
): string {
  const baselineReds = new Set(
    baselineSchedule.months
      .filter((m) => m.status === "red")
      .map((m) => m.month),
  );
  const candidateReds = candidateSchedule.months.filter(
    (m) => m.status === "red",
  );
  const newlyRed = candidateReds.filter((m) => !baselineReds.has(m.month));

  if (newlyRed.length > 0) {
    const details = newlyRed
      .map((m) => `${m.month} (net ${formatSenToRM(m.netSen)})`)
      .join(", ");
    const verb =
      candidateReds.length === newlyRed.length && baselineReds.size > 0
        ? "Moves red month to"
        : "Creates red month in";
    return `${verb} ${details}`;
  }

  const remaining = candidateReds
    .map((m) => `${m.month} (net ${formatSenToRM(m.netSen)})`)
    .join(", ");
  return `Leaves red month in ${remaining}`;
}

/**
 * Browser-orchestrated ReAct agent for natural-language what-if queries.
 * Executes engine tools locally, enforces max 8 tool calls, ~12 model calls,
 * wall-clock limit, and grounds every RM figure & month against core outputs.
 */
function collectSetupBufferSen(setup: Setup): number[] {
  const buffers = [setup.bufferSen];
  if (setup.monthlyOverrides) {
    for (const ov of Object.values(setup.monthlyOverrides)) {
      if (ov?.safetyBufferSen !== undefined) {
        buffers.push(ov.safetyBufferSen);
      }
    }
  }
  return buffers;
}

export async function runWhatIfAgent(
  req: WhatIfRequest,
): Promise<WhatIfResult> {
  const baselineSchedule = buildSchedule(req.setup, req.plans);
  let activeSchedule = baselineSchedule;
  let simulatedPurchase: Purchase | undefined;
  const seenSchedules: Schedule[] = [baselineSchedule];
  const extraAllowedSen: number[] = collectSetupBufferSen(req.setup);

  const allowFallback = req.allowFallback ?? false;
  const protocol = req.toolProtocol ?? "auto";
  const allowNativeTools =
    protocol !== "json_action" &&
    Boolean(req.routing.agent.primary.capabilities.toolCalling);
  const requireJsonAction =
    protocol === "json_action" ||
    !req.routing.agent.primary.capabilities.toolCalling;
  const systemPrefix = buildAgentSystemPrefix(WHAT_IF_TOOLS);

  const budget = createAgentBudget(
    req.maxModelCalls ?? MAX_MODEL_CALLS,
    req.maxWallMs ?? MAX_WALL_MS,
    req.now,
  );

  const messages: Message[] = [
    { role: "user", content: `${req.question} ${buildOutputLanguageSuffix(req.outputLanguage ?? "en")}` },
  ];
  let toolCallCount = 0;
  let candidateText = "";
  let currentTier: CascadeTier = "primary";

  const withProv = <T extends Record<string, unknown>>(res: T) => {
    const prov = budget.getProvenance();
    return prov ? { ...res, provenance: prov } : res;
  };

  for (let step = 0; step <= MAX_TOOL_CALLS; step += 1) {
    const turn = await runAgentTurn({
      step,
      systemPrefix,
      messages,
      tools: WHAT_IF_TOOLS,
      allowNativeTools,
      requireJsonAction,
      routing: req.routing,
      allowFallback,
      currentTier,
      budget,
      toolCallCount,
    });
    currentTier = turn.tier;

    if (turn.kind === "budget_hit") {
      return withProv({
        explanation: buildWhatIfTemplateExplanation(
          activeSchedule,
          simulatedPurchase,
        ),
        schedule: activeSchedule,
        ...(simulatedPurchase ? { simulatedPurchase } : {}),
        toolCallCount,
        usedFallbackTemplate: true,
        rejectedAttempts: 0,
        groundingMismatches: [],
      });
    }

    if (turn.kind === "tool_calls") {
      const calls = turn.calls;
      if (toolCallCount >= MAX_TOOL_CALLS) {
        return withProv({
          explanation: buildWhatIfTemplateExplanation(
            activeSchedule,
            simulatedPurchase,
          ),
          schedule: activeSchedule,
          ...(simulatedPurchase ? { simulatedPurchase } : {}),
          toolCallCount,
          usedFallbackTemplate: true,
          rejectedAttempts: 0,
          groundingMismatches: [],
        });
      }

      const allowedCalls = calls.slice(0, MAX_TOOL_CALLS - toolCallCount);
      const isNative = allowedCalls[0]?.mode === "native";
      if (isNative) {
        messages.push({
          role: "assistant",
          content: allowedCalls[0]?.rawText ?? "",
          toolCalls: allowedCalls.map((c) => ({
            id: c.id,
            name: c.name,
            arguments: c.arguments,
          })),
        });
      } else {
        messages.push({
          role: "assistant",
          content: allowedCalls[0]?.rawText ?? "",
        });
      }

      for (const call of allowedCalls) {
        toolCallCount += 1;
        const exec = executeAgentTool(
          call.name,
          call.arguments,
          req.setup,
          req.plans,
        );
        if (exec.schedule) {
          activeSchedule = exec.schedule;
          seenSchedules.push(exec.schedule);
        }
        if (exec.purchase) {
          simulatedPurchase = exec.purchase;
        }
        extraAllowedSen.push(...exec.extraSen);

        if (call.mode === "native") {
          messages.push({
            role: "tool",
            toolCallId: call.id,
            name: call.name,
            content: JSON.stringify(exec.output),
          });
        } else {
          messages.push({
            role: "user",
            content: `Tool result (${call.name}): ${JSON.stringify(exec.output)}`,
          });
        }
      }
      continue;
    }

    candidateText = turn.text;
    break;
  }

  if (!candidateText) {
    return withProv({
      explanation: buildWhatIfTemplateExplanation(
        activeSchedule,
        simulatedPurchase,
      ),
      schedule: activeSchedule,
      ...(simulatedPurchase ? { simulatedPurchase } : {}),
      toolCallCount,
      usedFallbackTemplate: true,
      rejectedAttempts: 1,
      groundingMismatches: ["Empty model explanation"],
    });
  }

  const firstCheck = verifyExplanationGrounding(
    candidateText,
    activeSchedule,
    extraAllowedSen,
    seenSchedules,
  );
  if (firstCheck.ok) {
    return withProv({
      explanation: candidateText,
      schedule: activeSchedule,
      ...(simulatedPurchase ? { simulatedPurchase } : {}),
      toolCallCount,
      usedFallbackTemplate: false,
      rejectedAttempts: 0,
      groundingMismatches: [],
    });
  }

  messages.push({ role: "assistant", content: candidateText });
  messages.push({
    role: "user",
    content: `Your explanation failed number grounding: ${firstCheck.mismatches.join("; ")}. Regenerate using ONLY figures and months present in the tool results.`,
  });

  let lastMismatches = firstCheck.mismatches;
  try {
    const retryRouted = await completeWithCascade(
      {
        role: "agent",
        system: systemPrefix,
        messages,
        ...(allowNativeTools ? { tools: [] } : {}),
        temperature: 0,
      },
      req.routing,
      {
        allowFallback,
        startTier: currentTier,
        onBeforeCall: budget.checkCanCall,
      },
    );
    budget.recordProvenance(retryRouted.provenance);
    const retryText = unwrapExplanationText(
      retryRouted.response.text ?? "",
      requireJsonAction,
    );
    if (retryText) {
      const secondCheck = verifyExplanationGrounding(
        retryText,
        activeSchedule,
        extraAllowedSen,
        seenSchedules,
      );
      if (secondCheck.ok) {
        return withProv({
          explanation: retryText,
          schedule: activeSchedule,
          ...(simulatedPurchase ? { simulatedPurchase } : {}),
          toolCallCount,
          usedFallbackTemplate: false,
          rejectedAttempts: 1,
          groundingMismatches: firstCheck.mismatches,
        });
      }
      lastMismatches = secondCheck.mismatches;
    }
  } catch {
    // Fall through to escalation / template fallback.
  }

  // Objective signal: number-grounding failed twice -> escalate/fallback if configured & within budget.
  let nextTier = hasNextCascadeTier(
    "agent",
    req.routing,
    currentTier,
    allowFallback,
  );
  while (nextTier) {
    try {
      const escRouted = await completeWithCascade(
        {
          role: "agent",
          system: systemPrefix,
          messages,
          ...(allowNativeTools ? { tools: [] } : {}),
          temperature: 0,
        },
        req.routing,
        {
          allowFallback,
          startTier: nextTier,
          onBeforeCall: budget.checkCanCall,
        },
      );
      budget.recordProvenance(escRouted.provenance);
      const escText = unwrapExplanationText(
        escRouted.response.text ?? "",
        requireJsonAction,
      );
      if (escText) {
        const escCheck = verifyExplanationGrounding(
          escText,
          activeSchedule,
          extraAllowedSen,
          seenSchedules,
        );
        if (escCheck.ok) {
          return withProv({
            explanation: escText,
            schedule: activeSchedule,
            ...(simulatedPurchase ? { simulatedPurchase } : {}),
            toolCallCount,
            usedFallbackTemplate: false,
            rejectedAttempts: 2,
            groundingMismatches: lastMismatches,
          });
        }
        lastMismatches = escCheck.mismatches;
      }
    } catch (err) {
      if (err instanceof AgentBudgetError) break;
      // Advance to fallback or deterministic template.
    }
    currentTier = nextTier;
    nextTier = hasNextCascadeTier(
      "agent",
      req.routing,
      currentTier,
      allowFallback,
    );
  }

  return withProv({
    explanation: buildWhatIfTemplateExplanation(
      activeSchedule,
      simulatedPurchase,
    ),
    schedule: activeSchedule,
    ...(simulatedPurchase ? { simulatedPurchase } : {}),
    toolCallCount,
    usedFallbackTemplate: true,
    rejectedAttempts: 2,
    groundingMismatches: lastMismatches,
  });
}

/**
 * Fix-my-red-month orchestrator.
 * Re-runs every candidate through the deterministic engine, admits at most 3
 * verified fixes with zero red months, records rejected candidates with reasons,
 * enforces model-call/wall-clock limits, checks solvePurchase before escalating
 * on 0 verified fixes, and checks explanation grounding.
 */
export async function runFixRedMonthAgent(
  req: FixRedMonthRequest,
): Promise<FixRedMonthResult> {
  const baselineSchedule = buildSchedule(req.setup, req.plans, req.purchase);
  const seenSchedules: Schedule[] = [baselineSchedule];
  const extraAllowedSen: number[] = collectSetupBufferSen(req.setup);

  const verifiedFixes: VerifiedFix[] = [];
  const rejectedCandidates: RejectedCandidate[] = [];
  const seenLabels = new Set<string>();

  const allowFallback = req.allowFallback ?? false;
  const protocol = req.toolProtocol ?? "auto";
  const allowNativeTools =
    protocol !== "json_action" &&
    Boolean(req.routing.agent.primary.capabilities.toolCalling);
  const requireJsonAction =
    protocol === "json_action" ||
    !req.routing.agent.primary.capabilities.toolCalling;
  const systemPrefix = buildAgentSystemPrefix(FIX_RED_MONTH_TOOLS);

  const budget = createAgentBudget(
    req.maxModelCalls ?? MAX_MODEL_CALLS,
    req.maxWallMs ?? MAX_WALL_MS,
    req.now,
  );

  const prompt =
    req.question?.trim() ||
    (req.purchase
      ? `My schedule has a red month with ${req.purchase.name} (${formatSenToRM(req.purchase.amountSen)} ${req.purchase.method} in ${req.purchase.month}). Try options using tools to remove every red month without creating a new one.`
      : "My 12-month schedule has a red month. Try options using tools to remove every red month without creating a new one.");

  const messages: Message[] = [
    { role: "user", content: `${prompt} ${buildOutputLanguageSuffix(req.outputLanguage ?? "en")}` },
  ];
  let toolCallCount = 0;
  let candidateText = "";
  let currentTier: CascadeTier = "primary";

  const withProv = <T extends Record<string, unknown>>(res: T) => {
    const prov = budget.getProvenance();
    return prov ? { ...res, provenance: prov } : res;
  };

  async function runFixToolLoop(startTier: CascadeTier): Promise<"done" | "budget_hit"> {
    currentTier = startTier;
    for (let step = 0; step <= MAX_TOOL_CALLS; step += 1) {
      const turn = await runAgentTurn({
        step,
        systemPrefix,
        messages,
        tools: FIX_RED_MONTH_TOOLS,
        allowNativeTools,
        requireJsonAction,
        routing: req.routing,
        allowFallback,
        currentTier,
        budget,
        toolCallCount,
      });
      currentTier = turn.tier;

      if (turn.kind === "budget_hit") {
        return "budget_hit";
      }

      if (turn.kind === "tool_calls") {
        const calls = turn.calls;
        if (toolCallCount >= MAX_TOOL_CALLS) {
          return "budget_hit";
        }
        const allowedCalls = calls.slice(0, MAX_TOOL_CALLS - toolCallCount);
        const isNative = allowedCalls[0]?.mode === "native";
        if (isNative) {
          messages.push({
            role: "assistant",
            content: allowedCalls[0]?.rawText ?? "",
            toolCalls: allowedCalls.map((c) => ({
              id: c.id,
              name: c.name,
              arguments: c.arguments,
            })),
          });
        } else {
          messages.push({
            role: "assistant",
            content: allowedCalls[0]?.rawText ?? "",
          });
        }

        for (const call of allowedCalls) {
          toolCallCount += 1;
          const exec = executeAgentTool(
            call.name,
            call.arguments,
            req.setup,
            req.plans,
            req.purchase,
          );
          extraAllowedSen.push(...exec.extraSen);

          if (exec.rejectedReason && !seenLabels.has(exec.rejectedReason.label)) {
            seenLabels.add(exec.rejectedReason.label);
            rejectedCandidates.push(exec.rejectedReason);
          }

          const candidatesToVerify = [
            ...(exec.candidate ? [exec.candidate] : []),
            ...(exec.extraCandidates ?? []),
          ];

          for (const cand of candidatesToVerify) {
            if (seenLabels.has(cand.label)) continue;
            seenLabels.add(cand.label);
            // Re-run through the deterministic engine independently; ignore model claims.
            const verifiedSchedule = buildSchedule(
              req.setup,
              cand.plans,
              cand.purchase,
            );
            seenSchedules.push(verifiedSchedule);

            const stillHasRed = verifiedSchedule.months.some(
              (m) => m.status === "red",
            );
            if (!stillHasRed) {
              if (verifiedFixes.length < MAX_FIXES_SHOWN) {
                verifiedFixes.push({
                  id: `fix-${verifiedFixes.length + 1}`,
                  label: cand.label,
                  ...(cand.purchase ? { purchase: cand.purchase } : {}),
                  plans: cand.plans,
                  schedule: verifiedSchedule,
                });
              }
            } else {
              rejectedCandidates.push({
                label: cand.label,
                reason: describeRejectionReason(baselineSchedule, verifiedSchedule),
                schedule: verifiedSchedule,
              });
            }
          }
          if (candidatesToVerify.length === 0 && exec.schedule) {
            seenSchedules.push(exec.schedule);
          }

          if (call.mode === "native") {
            messages.push({
              role: "tool",
              toolCallId: call.id,
              name: call.name,
              content: JSON.stringify(exec.output),
            });
          } else {
            messages.push({
              role: "user",
              content: `Tool result (${call.name}): ${JSON.stringify(exec.output)}`,
            });
          }
        }
        continue;
      }

      candidateText = turn.text;
      return "done";
    }
    return "done";
  }

  const loopStatus = await runFixToolLoop("primary");

  // Objective signal: if 0 verified fixes and a purchase exists, check solvePurchase FIRST.
  // Do NOT escalate if the solver itself finds no feasible option.
  if (verifiedFixes.length === 0 && req.purchase && !budget.isExceeded()) {
    const solved = solvePurchase(
      req.setup,
      req.plans,
      { name: req.purchase.name, amountSen: req.purchase.amountSen },
      [],
    );
    const escTier = hasNextCascadeTier(
      "agent",
      req.routing,
      currentTier,
      allowFallback,
    );
    if (solved.options.length > 0 && escTier) {
      messages.push({
        role: "user",
        content:
          "Primary attempt found 0 verified fixes, but a feasible option exists. Try simulate_purchase with instalment (n=3,6,12) or different months.",
      });
      await runFixToolLoop(escTier);
    }
  }

  if (loopStatus === "budget_hit" && verifiedFixes.length === 0 && !candidateText) {
    return withProv({
      explanation: buildFixTemplateExplanation(
        verifiedFixes,
        rejectedCandidates,
      ),
      verifiedFixes,
      rejectedCandidates,
      toolCallCount,
      usedFallbackTemplate: true,
      rejectedAttempts: 0,
      groundingMismatches: [],
    });
  }

  const primarySchedule = verifiedFixes[0]?.schedule ?? baselineSchedule;

  const isPlainNoFix = (text: string) =>
    verifiedFixes.length > 0 || /no\s+(verified\s+)?fix/i.test(text);

  if (!candidateText || !isPlainNoFix(candidateText)) {
    return withProv({
      explanation: buildFixTemplateExplanation(
        verifiedFixes,
        rejectedCandidates,
      ),
      verifiedFixes,
      rejectedCandidates,
      toolCallCount,
      usedFallbackTemplate: true,
      rejectedAttempts: candidateText ? 1 : 0,
      groundingMismatches: [],
    });
  }

  const firstCheck = verifyExplanationGrounding(
    candidateText,
    primarySchedule,
    extraAllowedSen,
    seenSchedules,
  );
  if (firstCheck.ok) {
    return withProv({
      explanation: candidateText,
      verifiedFixes,
      rejectedCandidates,
      toolCallCount,
      usedFallbackTemplate: false,
      rejectedAttempts: 0,
      groundingMismatches: [],
    });
  }

  messages.push({ role: "assistant", content: candidateText });
  messages.push({
    role: "user",
    content: `Your explanation failed number grounding: ${firstCheck.mismatches.join("; ")}. Regenerate using ONLY figures and months present in the tool results.`,
  });

  let lastMismatches = firstCheck.mismatches;
  try {
    const retryRouted = await completeWithCascade(
      {
        role: "agent",
        system: systemPrefix,
        messages,
        ...(allowNativeTools ? { tools: [] } : {}),
        temperature: 0,
      },
      req.routing,
      {
        allowFallback,
        startTier: currentTier,
        onBeforeCall: budget.checkCanCall,
      },
    );
    budget.recordProvenance(retryRouted.provenance);
    const retryText = unwrapExplanationText(
      retryRouted.response.text ?? "",
      requireJsonAction,
    );
    if (retryText && isPlainNoFix(retryText)) {
      const secondCheck = verifyExplanationGrounding(
        retryText,
        primarySchedule,
        extraAllowedSen,
        seenSchedules,
      );
      if (secondCheck.ok) {
        return withProv({
          explanation: retryText,
          verifiedFixes,
          rejectedCandidates,
          toolCallCount,
          usedFallbackTemplate: false,
          rejectedAttempts: 1,
          groundingMismatches: firstCheck.mismatches,
        });
      }
      lastMismatches = secondCheck.mismatches;
    }
  } catch {
    // Try next tier below if available.
  }

  let nextTier = hasNextCascadeTier(
    "agent",
    req.routing,
    currentTier,
    allowFallback,
  );
  while (nextTier) {
    try {
      const escRouted = await completeWithCascade(
        {
          role: "agent",
          system: systemPrefix,
          messages,
          ...(allowNativeTools ? { tools: [] } : {}),
          temperature: 0,
        },
        req.routing,
        {
          allowFallback,
          startTier: nextTier,
          onBeforeCall: budget.checkCanCall,
        },
      );
      budget.recordProvenance(escRouted.provenance);
      const escText = unwrapExplanationText(
        escRouted.response.text ?? "",
        requireJsonAction,
      );
      if (escText && isPlainNoFix(escText)) {
        const escCheck = verifyExplanationGrounding(
          escText,
          primarySchedule,
          extraAllowedSen,
          seenSchedules,
        );
        if (escCheck.ok) {
          return withProv({
            explanation: escText,
            verifiedFixes,
            rejectedCandidates,
            toolCallCount,
            usedFallbackTemplate: false,
            rejectedAttempts: 2,
            groundingMismatches: lastMismatches,
          });
        }
        lastMismatches = escCheck.mismatches;
      }
    } catch (err) {
      if (err instanceof AgentBudgetError) break;
      // Advance to fallback / deterministic template.
    }
    currentTier = nextTier;
    nextTier = hasNextCascadeTier(
      "agent",
      req.routing,
      currentTier,
      allowFallback,
    );
  }

  return withProv({
    explanation: buildFixTemplateExplanation(
      verifiedFixes,
      rejectedCandidates,
    ),
    verifiedFixes,
    rejectedCandidates,
    toolCallCount,
    usedFallbackTemplate: true,
    rejectedAttempts: 2,
    groundingMismatches: lastMismatches,
  });
}
