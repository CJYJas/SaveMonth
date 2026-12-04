import {
  buildSchedule,
  fromMonthIndex,
  type Plan,
  PlanSchema,
  type Schedule,
  type Setup,
  toMonthIndex,
  type WishlistPlanResult,
  type WishlistScheduledItem,
} from "@safemonth/core";
import { nextPlanId } from "./components/PlanForm";

export type RealizeWishlistResult =
  | {
      ok: true;
      addedPlans: Plan[];
      nextPlans: Plan[];
      realizedItemIds: string[];
      realizedCount: number;
    }
  | {
      ok: false;
      errorCode: string;
    };

function schedulesMatchMonths(a: Schedule, b: Schedule): boolean {
  if (a.months.length !== b.months.length) return false;
  for (let i = 0; i < a.months.length; i += 1) {
    const am = a.months[i]!;
    const bm = b.months[i]!;
    if (
      am.month !== bm.month ||
      am.outflowSen !== bm.outflowSen ||
      am.netSen !== bm.netSen ||
      am.status !== bm.status
    ) {
      return false;
    }
  }
  return true;
}

function scheduledItemToPlans(
  item: WishlistScheduledItem,
  title: string,
  accumulatedPlans: readonly Plan[],
): Plan[] | null {
  const parts = item.partsSen;
  if (parts.length === 0) return null;
  for (const part of parts) {
    if (!Number.isInteger(part) || part <= 0) return null;
  }

  const firstPart = parts[0]!;
  const lastPart = parts[parts.length - 1] ?? firstPart;
  const uniformParts = parts.every((p) => p === firstPart);

  const candidates: Plan[] = [];
  let running = [...accumulatedPlans];

  if (item.method === "cash" || parts.length === 1 || uniformParts) {
    candidates.push({
      id: nextPlanId(running),
      name: title,
      monthlyAmountSen: firstPart,
      remainingInstalments: parts.length,
      firstDueMonth: item.startMonth,
    });
  } else if (parts.slice(0, -1).every((p) => p === firstPart)) {
    const basePlan: Plan = {
      id: nextPlanId(running),
      name: title,
      monthlyAmountSen: firstPart,
      remainingInstalments: parts.length - 1,
      firstDueMonth: item.startMonth,
    };
    running = [...running, basePlan];
    const finalMonth = fromMonthIndex(
      toMonthIndex(item.startMonth) + parts.length - 1,
    );
    const finalPlan: Plan = {
      id: nextPlanId(running),
      name: `${title} (final)`,
      monthlyAmountSen: lastPart,
      remainingInstalments: 1,
      firstDueMonth: finalMonth,
    };
    candidates.push(basePlan, finalPlan);
  } else {
    const startIdx = toMonthIndex(item.startMonth);
    for (let k = 0; k < parts.length; k += 1) {
      const slicePlan: Plan = {
        id: nextPlanId(running),
        name: parts.length === 1 ? title : `${title} (${k + 1}/${parts.length})`,
        monthlyAmountSen: parts[k]!,
        remainingInstalments: 1,
        firstDueMonth: fromMonthIndex(startIdx + k),
      };
      running = [...running, slicePlan];
      candidates.push(slicePlan);
    }
  }

  for (const plan of candidates) {
    if (!PlanSchema.safeParse(plan).success) {
      return null;
    }
  }
  return candidates;
}

/**
 * Convert solver-placed wishlist items into schema-valid `Plan` records using
 * sequential `plan-N` IDs (the same convention as ConfirmPlanCard) and verify
 * against `buildSchedule` when setup and baseline still match.
 */
export function buildPlansFromScheduledWishlist(
  setup: Setup | null,
  existingPlans: readonly Plan[],
  result: WishlistPlanResult,
  nameById: ReadonlyMap<string, string>,
): RealizeWishlistResult {
  if (result.scheduled.length === 0) {
    return { ok: false, errorCode: "nothing_scheduled" };
  }

  const addedPlans: Plan[] = [];
  const realizedItemIds: string[] = [];
  let running = [...existingPlans];

  for (const item of result.scheduled) {
    const rawName = (nameById.get(item.itemId) || item.itemId).trim();
    const title = rawName || item.itemId;
    const itemPlans = scheduledItemToPlans(item, title, running);
    if (!itemPlans || itemPlans.length === 0) {
      return { ok: false, errorCode: "invalid_scheduled_plan" };
    }
    addedPlans.push(...itemPlans);
    running = [...running, ...itemPlans];
    realizedItemIds.push(item.itemId);
  }

  if (setup) {
    try {
      const currentBaseline = buildSchedule(setup, existingPlans);
      const nextSchedule = buildSchedule(setup, running);
      if (
        schedulesMatchMonths(currentBaseline, result.baselineSchedule) &&
        !schedulesMatchMonths(nextSchedule, result.schedule)
      ) {
        return { ok: false, errorCode: "wishlist_realize_schedule_mismatch" };
      }
    } catch {
      return { ok: false, errorCode: "wishlist_realize_engine_error" };
    }
  }

  return {
    ok: true,
    addedPlans,
    nextPlans: running,
    realizedItemIds,
    realizedCount: realizedItemIds.length,
  };
}
