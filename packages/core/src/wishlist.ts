import { buildSchedule, splitInstalments } from "./engine";
import {
  buildWindowMonths,
  fromMonthIndex,
  type MonthStatus,
  resolveMonthSetup,
  type Schedule,
  type ScheduleMonth,
  toMonthIndex,
} from "./schedule";
import {
  type Constraint,
  type Plan,
  type Setup,
  type YearMonth,
  YearMonthSchema,
} from "./schemas";

export interface WishlistItem {
  id: string;
  name: string;
  amountSen: number;
  priority?: number;
  required?: boolean;
  fixedMonth?: YearMonth;
  earliestMonth?: YearMonth;
  latestMonth?: YearMonth;
  allowedMethods?: ReadonlyArray<"cash" | "instalment">;
  allowedTerms?: readonly number[];
  interestByTermSen?: Readonly<Record<number, number>>;
}

export interface WishlistOptions {
  safetyLevel?: "no_red" | "stay_green";
  constraints?: readonly Constraint[];
  nodeBudget?: number;
}

export interface WishlistScheduledItem {
  itemId: string;
  method: "cash" | "instalment";
  termMonths?: number;
  startMonth: YearMonth;
  partsSen: number[];
}

export interface WishlistSkippedItem {
  itemId: string;
  reason: "no_feasible_slot" | "excluded_by_constraints";
  closestMissSen: number;
  closestMissMonth: YearMonth;
}

export type WishlistErrorCode =
  | "too_many_items"
  | "invalid_priority"
  | "earliest_after_latest"
  | "unknown_month"
  | "amount_too_small_for_term"
  | "invalid_amount"
  | "invalid_term"
  | "invalid_interest"
  | "invalid_node_budget"
  | "verification_mismatch";

export interface WishlistPlanResult {
  status: "ok" | "infeasible";
  truncated: boolean;
  scheduled: WishlistScheduledItem[];
  skipped: WishlistSkippedItem[];
  schedule: Schedule;
  baselineSchedule: Schedule;
  tightMonths: YearMonth[];
  nodes: number;
}

export interface WishlistErrorResult {
  status: "error";
  code: WishlistErrorCode;
  message: string;
}

export type WishlistResult = WishlistPlanResult | WishlistErrorResult;

export interface OptimiseWishlistHooks {
  verifier?: (
    setup: Setup,
    plans: readonly Plan[],
    scheduled: readonly WishlistScheduledItem[],
    expectedSchedule: Schedule,
  ) => boolean;
}

const MAX_WISHLIST_ITEMS = 5;
const DEFAULT_NODE_BUDGET = 2_000_000;
const DEFAULT_TERMS: readonly number[] = [3, 6, 12];
const DEFAULT_METHODS: ReadonlyArray<"cash" | "instalment"> = [
  "cash",
  "instalment",
];

interface CandidateOption {
  method: "cash" | "instalment";
  termMonths?: number;
  termValue: number; // 1 for cash, N for instalment
  startIdx: number; // 0..11 within window
  startMonth: YearMonth;
  partsSen: number[];
  interestSen: number;
}

interface NormalisedItem {
  listIndex: number;
  id: string;
  name: string;
  amountSen: number;
  priority: number;
  weight: number;
  required: boolean;
  allOptions: CandidateOption[]; // allowedMethods/terms/window (before constraint filters)
  constraintOptions: CandidateOption[]; // after no_new_instalments & max_instalment_term
  feasibleOptions: CandidateOption[]; // single-item feasible against baseline & constraints
  minInterest: number;
  minStartIdx: number;
  minTermValue: number;
}

interface PlanState {
  reqCount: number;
  count: number;
  weightSum: number;
  interestSum: number;
  startIdxSum: number;
  termSum: number;
  choicesByListIdx: Array<CandidateOption | null>;
}

function classifyStatus(netSen: number, bufferSen: number): MonthStatus {
  if (netSen >= bufferSen) return "green";
  if (netSen >= 0) return "amber";
  return "red";
}

function makeError(code: WishlistErrorCode, message: string): WishlistErrorResult {
  return { status: "error", code, message };
}

function isPlanBetter(a: PlanState, b: PlanState): boolean {
  if (a.reqCount !== b.reqCount) return a.reqCount > b.reqCount;
  if (a.count !== b.count) return a.count > b.count;
  if (a.weightSum !== b.weightSum) return a.weightSum > b.weightSum;
  if (a.interestSum !== b.interestSum) return a.interestSum < b.interestSum;
  if (a.startIdxSum !== b.startIdxSum) return a.startIdxSum < b.startIdxSum;
  if (a.termSum !== b.termSum) return a.termSum < b.termSum;

  for (let i = 0; i < a.choicesByListIdx.length; i += 1) {
    const ca = a.choicesByListIdx[i] ?? null;
    const cb = b.choicesByListIdx[i] ?? null;
    if (ca === null && cb === null) continue;
    if (ca !== null && cb === null) return true;
    if (ca === null && cb !== null) return false;
    if (ca!.startIdx !== cb!.startIdx) return ca!.startIdx < cb!.startIdx;
    if (ca!.termValue !== cb!.termValue) return ca!.termValue < cb!.termValue;
  }
  return false;
}

function generateOptionsForItem(
  item: {
    amountSen: number;
    earliestIdx: number;
    latestIdx: number;
    methods: ReadonlyArray<"cash" | "instalment">;
    terms: readonly number[];
    interestByTermSen: Readonly<Record<number, number>>;
  },
  windowMonths: readonly YearMonth[],
  noInstalments: boolean,
  maxTermCap: number,
  applyTermConstraints: boolean,
): CandidateOption[] {
  const options: CandidateOption[] = [];
  for (let mIdx = item.earliestIdx; mIdx <= item.latestIdx; mIdx += 1) {
    const ym = windowMonths[mIdx]!;
    if (item.methods.includes("cash")) {
      options.push({
        method: "cash",
        termValue: 1,
        startIdx: mIdx,
        startMonth: ym,
        partsSen: [item.amountSen],
        interestSen: 0,
      });
    }
    if (item.methods.includes("instalment")) {
      if (applyTermConstraints && noInstalments) continue;
      for (const term of item.terms) {
        if (applyTermConstraints && term > maxTermCap) continue;
        const interest = item.interestByTermSen[term] ?? 0;
        const parts = splitInstalments(item.amountSen + interest, term);
        if (parts.some((p) => p < 1)) continue;
        options.push({
          method: "instalment",
          termMonths: term,
          termValue: term,
          startIdx: mIdx,
          startMonth: ym,
          partsSen: parts,
          interestSen: interest,
        });
      }
    }
  }
  options.sort((a, b) => {
    if (a.interestSen !== b.interestSen) return a.interestSen - b.interestSen;
    if (a.startIdx !== b.startIdx) return a.startIdx - b.startIdx;
    return a.termValue - b.termValue;
  });
  return options;
}

/**
 * Convert scheduled wishlist placements into 1-instalment pseudo-plans so
 * deterministic schedule/counterfactual functions (`buildSchedule`, `roomByMonth`)
 * evaluate the combined commitments without mutating active plans.
 */
export function wishlistScheduledToPlans(
  scheduled: readonly WishlistScheduledItem[],
): Plan[] {
  const pseudoPlans: Plan[] = [];
  for (const item of scheduled) {
    const startIdx = toMonthIndex(item.startMonth);
    for (let k = 0; k < item.partsSen.length; k += 1) {
      pseudoPlans.push({
        id: `__wish:${item.itemId}:${k}`,
        name: item.itemId,
        monthlyAmountSen: item.partsSen[k]!,
        remainingInstalments: 1,
        firstDueMonth: fromMonthIndex(startIdx + k),
      });
    }
  }
  return pseudoPlans;
}

/**
 * Independently verify a wishlist plan by converting every scheduled purchase into
 * 1-instalment pseudo-plans (`__wish:<itemId>:<k>`) and running `buildSchedule`.
 */
export function verifyWishlistSchedule(
  setup: Setup,
  plans: readonly Plan[],
  scheduled: readonly WishlistScheduledItem[],
  expectedSchedule: Schedule,
): boolean {
  const pseudoPlans = wishlistScheduledToPlans(scheduled);

  const verified = buildSchedule(setup, [...plans, ...pseudoPlans]);
  if (verified.months.length !== expectedSchedule.months.length) {
    return false;
  }
  for (let i = 0; i < verified.months.length; i += 1) {
    const v = verified.months[i]!;
    const e = expectedSchedule.months[i]!;
    if (
      v.month !== e.month ||
      v.netSen !== e.netSen ||
      v.status !== e.status
    ) {
      return false;
    }
  }
  return true;
}

function validateAndNormaliseInputs(
  setup: Setup,
  plans: readonly Plan[],
  items: readonly WishlistItem[],
  options: WishlistOptions,
) {
  if (items.length > MAX_WISHLIST_ITEMS) {
    return makeError(
      "too_many_items",
      `Wishlist supports at most ${MAX_WISHLIST_ITEMS} items.`,
    );
  }
  const nodeBudget = options.nodeBudget ?? DEFAULT_NODE_BUDGET;
  if (!Number.isInteger(nodeBudget) || nodeBudget < 1) {
    return makeError(
      "invalid_node_budget",
      "nodeBudget must be a positive integer.",
    );
  }
  if (!YearMonthSchema.safeParse(setup.startMonth).success) {
    return makeError(
      "unknown_month",
      `Invalid setup.startMonth "${setup.startMonth}".`,
    );
  }

  const windowMonths = buildWindowMonths(setup.startMonth, 12);
  const windowMap = new Map<YearMonth, number>(
    windowMonths.map((ym, idx) => [ym, idx]),
  );

  const constraints = options.constraints ?? [];
  for (const c of constraints) {
    if (
      c.type === "max_outflow_in_month" &&
      !YearMonthSchema.safeParse(c.month).success
    ) {
      return makeError(
        "unknown_month",
        `Invalid constraint month "${c.month}".`,
      );
    }
  }

  const baselineSchedule = buildSchedule(setup, plans);
  const baseNet = baselineSchedule.months.map((m) => m.netSen);
  const baseOutflow = baselineSchedule.months.map((m) => m.outflowSen);

  const safetyLevel = options.safetyLevel ?? "no_red";
  let protectSavingsSen = 0;
  let noInstalments = false;
  let maxTermCap = Number.POSITIVE_INFINITY;
  const maxOutflowCap = new Array<number>(12).fill(Number.POSITIVE_INFINITY);

  for (const c of constraints) {
    if (c.type === "protect_savings") {
      protectSavingsSen += c.amountSen;
    } else if (c.type === "no_new_instalments") {
      noInstalments = true;
    } else if (c.type === "max_instalment_term") {
      maxTermCap = Math.min(maxTermCap, c.n);
    } else if (c.type === "max_outflow_in_month") {
      const mIdx = windowMap.get(c.month);
      if (mIdx !== undefined) {
        maxOutflowCap[mIdx] = Math.min(maxOutflowCap[mIdx]!, c.amountSen);
      }
    }
  }

  const baseThresholds = windowMonths.map((ym) =>
    safetyLevel === "stay_green" ? resolveMonthSetup(setup, ym).bufferSen : 0,
  );
  const thresholds = baseThresholds.map((bt) => bt + protectSavingsSen);
  const baselineViolatesOutflowCap = maxOutflowCap.some(
    (cap, idx) => Number.isFinite(cap) && baseOutflow[idx]! > cap,
  );

  const K = items.length;
  const normalisedItems: NormalisedItem[] = [];

  for (let i = 0; i < K; i += 1) {
    const raw = items[i]!;
    if (!Number.isInteger(raw.amountSen) || raw.amountSen <= 0) {
      return makeError(
        "invalid_amount",
        `Item "${raw.id}" amountSen must be a positive integer.`,
      );
    }

    const priority = raw.priority ?? i + 1;
    if (!Number.isInteger(priority) || priority < 1) {
      return makeError(
        "invalid_priority",
        `Item "${raw.id}" priority must be an integer >= 1.`,
      );
    }

    const earliestYm = raw.fixedMonth ?? raw.earliestMonth ?? windowMonths[0]!;
    const latestYm = raw.fixedMonth ?? raw.latestMonth ?? windowMonths[11]!;
    const earliestIdx = windowMap.get(earliestYm);
    const latestIdx = windowMap.get(latestYm);
    if (earliestIdx === undefined || latestIdx === undefined) {
      return makeError(
        "unknown_month",
        `Item "${raw.id}" references a month outside the 12-month window.`,
      );
    }
    if (earliestIdx > latestIdx) {
      return makeError(
        "earliest_after_latest",
        `Item "${raw.id}" has earliestMonth ${earliestYm} after latestMonth ${latestYm}.`,
      );
    }

    const methods = raw.allowedMethods ?? DEFAULT_METHODS;
    if (methods.length === 0) {
      return makeError(
        "invalid_term",
        `Item "${raw.id}" allowedMethods cannot be empty.`,
      );
    }
    const terms = raw.allowedTerms ?? DEFAULT_TERMS;
    const interestByTermSen = raw.interestByTermSen ?? {};
    for (const [k, v] of Object.entries(interestByTermSen)) {
      const termNum = Number(k);
      if (!Number.isInteger(termNum) || !Number.isInteger(v) || v < 0) {
        return makeError(
          "invalid_interest",
          `Item "${raw.id}" has invalid interest entry for term ${k}.`,
        );
      }
    }

    if (methods.includes("instalment")) {
      if (terms.length === 0) {
        return makeError(
          "invalid_term",
          `Item "${raw.id}" allowedTerms cannot be empty when instalment is enabled.`,
        );
      }
      for (const term of terms) {
        if (!Number.isInteger(term) || term < 2 || term > 24) {
          return makeError(
            "invalid_term",
            `Item "${raw.id}" term ${term} must be an integer between 2 and 24.`,
          );
        }
      }
      const smallestTerm = Math.min(...terms);
      if (raw.amountSen < smallestTerm) {
        return makeError(
          "amount_too_small_for_term",
          `Item "${raw.id}" amount (${raw.amountSen}) is smaller than smallest allowed term (${smallestTerm}).`,
        );
      }
    }

    const spec = {
      amountSen: raw.amountSen,
      earliestIdx,
      latestIdx,
      methods,
      terms,
      interestByTermSen,
    };
    const allOptions = generateOptionsForItem(
      spec,
      windowMonths,
      noInstalments,
      maxTermCap,
      false,
    );
    const constraintOptions = generateOptionsForItem(
      spec,
      windowMonths,
      noInstalments,
      maxTermCap,
      true,
    );

    const feasibleOptions = baselineViolatesOutflowCap
      ? []
      : constraintOptions.filter((opt) => {
          const endIdx = Math.min(11, opt.startIdx + opt.partsSen.length - 1);
          for (let mIdx = opt.startIdx; mIdx <= endIdx; mIdx += 1) {
            const part = opt.partsSen[mIdx - opt.startIdx] ?? 0;
            if (part <= 0) continue;
            if (baseNet[mIdx]! - part < thresholds[mIdx]!) return false;
            if (baseOutflow[mIdx]! + part > maxOutflowCap[mIdx]!) return false;
          }
          return true;
        });

    const minInterest =
      feasibleOptions.length > 0
        ? Math.min(...feasibleOptions.map((o) => o.interestSen))
        : 0;
    const minStartIdx =
      feasibleOptions.length > 0
        ? Math.min(...feasibleOptions.map((o) => o.startIdx))
        : 0;
    const minTermValue =
      feasibleOptions.length > 0
        ? Math.min(...feasibleOptions.map((o) => o.termValue))
        : 1;

    normalisedItems.push({
      listIndex: i,
      id: raw.id,
      name: raw.name,
      amountSen: raw.amountSen,
      priority,
      weight: K + 1 - priority,
      required: Boolean(raw.required),
      allOptions,
      constraintOptions,
      feasibleOptions,
      minInterest,
      minStartIdx,
      minTermValue,
    });
  }

  return {
    ok: true as const,
    nodeBudget,
    windowMonths,
    baselineSchedule,
    baseNet,
    baseOutflow,
    baseThresholds,
    thresholds,
    maxOutflowCap,
    baselineViolatesOutflowCap,
    normalisedItems,
  };
}

function buildFinalSchedule(
  setup: Setup,
  baselineSchedule: Schedule,
  finalParts: readonly number[],
  scheduled: readonly WishlistScheduledItem[],
): Schedule {
  const months: ScheduleMonth[] = baselineSchedule.months.map((m, idx) => {
    const added = finalParts[idx] ?? 0;
    const purchaseOutflowSen = m.purchaseOutflowSen + added;
    const outflowSen = m.outflowSen + added;
    const netSen = m.netSen - added;
    return {
      ...m,
      purchaseOutflowSen,
      outflowSen,
      netSen,
      status: classifyStatus(netSen, resolveMonthSetup(setup, m.month).bufferSen),
    };
  });

  const extraCostSen = scheduled.reduce(
    (sum, item) => sum + item.partsSen.reduce((a, b) => a + b, 0),
    0,
  );
  const windowOutflowSen = months.reduce((sum, m) => sum + m.outflowSen, 0);

  return {
    months,
    totalCostSen: baselineSchedule.totalCostSen + extraCostSen,
    windowOutflowSen,
  };
}

function computeSkippedDetails(
  item: NormalisedItem,
  finalParts: readonly number[],
  baseNet: readonly number[],
  baseOutflow: readonly number[],
  baseThresholds: readonly number[],
  thresholds: readonly number[],
  maxOutflowCap: readonly number[],
  baselineViolatesOutflowCap: boolean,
  windowMonths: readonly YearMonth[],
): WishlistSkippedItem {
  const finalNet = baseNet.map((n, idx) => n - (finalParts[idx] ?? 0));
  const finalOutflow = baseOutflow.map((o, idx) => o + (finalParts[idx] ?? 0));

  let reason: WishlistSkippedItem["reason"] = "no_feasible_slot";
  if (item.constraintOptions.length === 0) {
    reason = "excluded_by_constraints";
  } else {
    const fitsSafetyOnly = item.constraintOptions.some((opt) => {
      const endIdx = Math.min(11, opt.startIdx + opt.partsSen.length - 1);
      for (let mIdx = opt.startIdx; mIdx <= endIdx; mIdx += 1) {
        const part = opt.partsSen[mIdx - opt.startIdx] ?? 0;
        if (part <= 0) continue;
        if (finalNet[mIdx]! - part < baseThresholds[mIdx]!) return false;
      }
      return true;
    });
    const fitsFullWithCap =
      !baselineViolatesOutflowCap &&
      item.constraintOptions.some((opt) => {
        const endIdx = Math.min(11, opt.startIdx + opt.partsSen.length - 1);
        for (let mIdx = opt.startIdx; mIdx <= endIdx; mIdx += 1) {
          const part = opt.partsSen[mIdx - opt.startIdx] ?? 0;
          if (part <= 0) continue;
          if (finalNet[mIdx]! - part < thresholds[mIdx]!) return false;
          if (finalOutflow[mIdx]! + part > maxOutflowCap[mIdx]!) return false;
        }
        return true;
      });
    if (fitsSafetyOnly && !fitsFullWithCap) {
      reason = "excluded_by_constraints";
    }
  }

  const optionsToMeasure =
    item.constraintOptions.length > 0 ? item.constraintOptions : item.allOptions;
  let bestWorstSlack = Number.NEGATIVE_INFINITY;
  let bestWorstMonthIdx = item.allOptions[0]?.startIdx ?? 0;

  for (const opt of optionsToMeasure) {
    const endIdx = Math.min(11, opt.startIdx + opt.partsSen.length - 1);
    let optWorstSlack = Number.POSITIVE_INFINITY;
    let optWorstIdx = opt.startIdx;
    for (let mIdx = opt.startIdx; mIdx <= endIdx; mIdx += 1) {
      const part = opt.partsSen[mIdx - opt.startIdx] ?? 0;
      if (part <= 0) continue;
      const slack = finalNet[mIdx]! - part - thresholds[mIdx]!;
      if (slack < optWorstSlack) {
        optWorstSlack = slack;
        optWorstIdx = mIdx;
      }
    }
    if (
      optWorstSlack > bestWorstSlack ||
      (optWorstSlack === bestWorstSlack && optWorstIdx < bestWorstMonthIdx)
    ) {
      bestWorstSlack = optWorstSlack;
      bestWorstMonthIdx = optWorstIdx;
    }
  }

  const miss = Number.isFinite(bestWorstSlack)
    ? Math.max(0, -bestWorstSlack)
    : 0;
  return {
    itemId: item.id,
    reason,
    closestMissSen: miss,
    closestMissMonth: windowMonths[bestWorstMonthIdx]!,
  };
}

/**
 * Stage C Wishlist Optimiser: places up to 5 wishlist items into feasible cash or
 * instalment slots over the 12-month window using priority-ordered branch-and-bound DFS
 * and independent `buildSchedule` verification.
 */
export function optimiseWishlist(
  setup: Setup,
  plans: readonly Plan[],
  items: readonly WishlistItem[],
  options: WishlistOptions = {},
  hooks?: OptimiseWishlistHooks,
): WishlistResult {
  const prep = validateAndNormaliseInputs(setup, plans, items, options);
  if ("status" in prep) return prep;

  const {
    nodeBudget,
    windowMonths,
    baselineSchedule,
    baseNet,
    baseOutflow,
    baseThresholds,
    thresholds,
    maxOutflowCap,
    baselineViolatesOutflowCap,
    normalisedItems,
  } = prep;
  const K = normalisedItems.length;

  // Search items in priority order (required items first, then higher weight, then list order)
  const searchOrder = [...normalisedItems].sort((a, b) => {
    if (a.required !== b.required) return a.required ? -1 : 1;
    if (a.weight !== b.weight) return b.weight - a.weight;
    return a.listIndex - b.listIndex;
  });

  // Precompute suffix optimistic bounds along `searchOrder`
  const remReqWithOpts = new Array<number>(K + 1).fill(0);
  const remWithOpts = new Array<number>(K + 1).fill(0);
  const remWeightsDesc: number[][] = Array.from({ length: K + 1 }, () => []);
  const remMinInterest = new Array<number>(K + 1).fill(0);
  const remMinStartIdx = new Array<number>(K + 1).fill(0);
  const remMinTerm = new Array<number>(K + 1).fill(0);

  for (let d = K - 1; d >= 0; d -= 1) {
    const it = searchOrder[d]!;
    const hasOpts = it.feasibleOptions.length > 0 ? 1 : 0;
    remReqWithOpts[d] = remReqWithOpts[d + 1]! + (it.required ? hasOpts : 0);
    remWithOpts[d] = remWithOpts[d + 1]! + hasOpts;
    remWeightsDesc[d] = (
      hasOpts ? [...remWeightsDesc[d + 1]!, it.weight] : [...remWeightsDesc[d + 1]!]
    ).sort((a, b) => b - a);
    remMinInterest[d] = remMinInterest[d + 1]! + (hasOpts ? it.minInterest : 0);
    remMinStartIdx[d] = remMinStartIdx[d + 1]! + (hasOpts ? it.minStartIdx : 0);
    remMinTerm[d] = remMinTerm[d + 1]! + (hasOpts ? it.minTermValue : 0);
  }

  let best: PlanState = {
    reqCount: -1,
    count: -1,
    weightSum: Number.NEGATIVE_INFINITY,
    interestSum: Number.POSITIVE_INFINITY,
    startIdxSum: Number.POSITIVE_INFINITY,
    termSum: Number.POSITIVE_INFINITY,
    choicesByListIdx: new Array<CandidateOption | null>(K).fill(null),
  };

  const addedParts = new Array<number>(12).fill(0);
  const currentChoices = new Array<CandidateOption | null>(K).fill(null);
  let curReqCount = 0;
  let curCount = 0;
  let curWeightSum = 0;
  let curInterestSum = 0;
  let curStartIdxSum = 0;
  let curTermSum = 0;
  let nodes = 0;
  let truncated = false;

  function canPrune(depth: number): boolean {
    if (best.reqCount < 0) return false;
    const maxReq = curReqCount + remReqWithOpts[depth]!;
    if (maxReq < best.reqCount) return true;
    if (maxReq > best.reqCount) return false;

    const maxCount = curCount + remWithOpts[depth]!;
    if (maxCount < best.count) return true;
    if (maxCount > best.count) return false;

    const needed = best.count - curCount;
    const weights = remWeightsDesc[depth]!;
    let optWeight = curWeightSum;
    for (let j = 0; j < needed && j < weights.length; j += 1) {
      optWeight += weights[j]!;
    }
    if (optWeight < best.weightSum) return true;
    if (optWeight > best.weightSum) return false;

    if (needed === remWithOpts[depth]!) {
      const optInterest = curInterestSum + remMinInterest[depth]!;
      if (optInterest > best.interestSum) return true;
      if (optInterest < best.interestSum) return false;

      const optStart = curStartIdxSum + remMinStartIdx[depth]!;
      if (optStart > best.startIdxSum) return true;
      if (optStart < best.startIdxSum) return false;

      const optTerm = curTermSum + remMinTerm[depth]!;
      if (optTerm > best.termSum) return true;
    }
    return false;
  }

  function dfs(depth: number) {
    nodes += 1;
    if (nodes > nodeBudget) {
      truncated = true;
      return;
    }
    if (canPrune(depth)) {
      return;
    }
    if (depth === K) {
      const snapshot: PlanState = {
        reqCount: curReqCount,
        count: curCount,
        weightSum: curWeightSum,
        interestSum: curInterestSum,
        startIdxSum: curStartIdxSum,
        termSum: curTermSum,
        choicesByListIdx: [...currentChoices],
      };
      if (best.reqCount < 0 || isPlanBetter(snapshot, best)) {
        best = snapshot;
      }
      return;
    }

    const item = searchOrder[depth]!;
    for (const opt of item.feasibleOptions) {
      const endIdx = Math.min(11, opt.startIdx + opt.partsSen.length - 1);
      let ok = true;
      for (let mIdx = opt.startIdx; mIdx <= endIdx; mIdx += 1) {
        const nextAdded =
          addedParts[mIdx]! + (opt.partsSen[mIdx - opt.startIdx] ?? 0);
        if (baseNet[mIdx]! - nextAdded < thresholds[mIdx]!) {
          ok = false;
          break;
        }
        if (baseOutflow[mIdx]! + nextAdded > maxOutflowCap[mIdx]!) {
          ok = false;
          break;
        }
      }
      if (!ok) continue;

      for (let mIdx = opt.startIdx; mIdx <= endIdx; mIdx += 1) {
        addedParts[mIdx]! += opt.partsSen[mIdx - opt.startIdx] ?? 0;
      }
      currentChoices[item.listIndex] = opt;
      if (item.required) curReqCount += 1;
      curCount += 1;
      curWeightSum += item.weight;
      curInterestSum += opt.interestSen;
      curStartIdxSum += opt.startIdx;
      curTermSum += opt.termValue;

      dfs(depth + 1);

      curTermSum -= opt.termValue;
      curStartIdxSum -= opt.startIdx;
      curInterestSum -= opt.interestSen;
      curWeightSum -= item.weight;
      curCount -= 1;
      if (item.required) curReqCount -= 1;
      currentChoices[item.listIndex] = null;
      for (let mIdx = opt.startIdx; mIdx <= endIdx; mIdx += 1) {
        addedParts[mIdx]! -= opt.partsSen[mIdx - opt.startIdx] ?? 0;
      }

      if (truncated) return;
    }

    // Try skipping this item (skipping a required item is pruned immediately once any full plan exists)
    if (!item.required || curReqCount + remReqWithOpts[depth + 1]! >= best.reqCount) {
      dfs(depth + 1);
    }
  }

  dfs(0);

  const totalRequired = normalisedItems.filter((it) => it.required).length;
  const finalStatus: "ok" | "infeasible" =
    best.reqCount === totalRequired ? "ok" : "infeasible";

  const finalParts = new Array<number>(12).fill(0);
  const scheduled: WishlistScheduledItem[] = [];
  for (let i = 0; i < K; i += 1) {
    const opt = best.choicesByListIdx[i] ?? null;
    if (!opt) continue;
    const endIdx = Math.min(11, opt.startIdx + opt.partsSen.length - 1);
    for (let mIdx = opt.startIdx; mIdx <= endIdx; mIdx += 1) {
      finalParts[mIdx]! += opt.partsSen[mIdx - opt.startIdx] ?? 0;
    }
    scheduled.push({
      itemId: normalisedItems[i]!.id,
      method: opt.method,
      ...(opt.termMonths !== undefined ? { termMonths: opt.termMonths } : {}),
      startMonth: opt.startMonth,
      partsSen: [...opt.partsSen],
    });
  }

  const schedule = buildFinalSchedule(
    setup,
    baselineSchedule,
    finalParts,
    scheduled,
  );

  const verifier = hooks?.verifier ?? verifyWishlistSchedule;
  if (!verifier(setup, plans, scheduled, schedule)) {
    return makeError(
      "verification_mismatch",
      "Optimiser output failed independent buildSchedule verification.",
    );
  }

  const tightMonths: YearMonth[] = [];
  for (let idx = 0; idx < 12; idx += 1) {
    if (finalParts[idx]! > 0 && schedule.months[idx]!.status === "amber") {
      tightMonths.push(schedule.months[idx]!.month);
    }
  }

  const skipped: WishlistSkippedItem[] = [];
  for (let i = 0; i < K; i += 1) {
    if (best.choicesByListIdx[i] !== null) continue;
    skipped.push(
      computeSkippedDetails(
        normalisedItems[i]!,
        finalParts,
        baseNet,
        baseOutflow,
        baseThresholds,
        thresholds,
        maxOutflowCap,
        baselineViolatesOutflowCap,
        windowMonths,
      ),
    );
  }

  return {
    status: finalStatus,
    truncated,
    scheduled,
    skipped,
    schedule,
    baselineSchedule,
    tightMonths,
    nodes,
  };
}
