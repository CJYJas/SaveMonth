import { useCallback, useRef, useState } from "react";
import {
  buildSchedule,
  fromMonthIndex,
  type Plan,
  PlanSchema,
  type Purchase,
  PurchaseSchema,
  type Schedule,
  type Setup,
  splitInstalments,
  toMonthIndex,
} from "@safemonth/core";
import type { VerifiedFix } from "@safemonth/ai";
import type { Translator } from "./i18n";

export type CommitPlansResult =
  | { ok: true }
  | { ok: false; reason: "sign_in_required" | "save_failed" };

export type VerifyFixResult =
  | {
      ok: true;
      plans: Plan[];
      schedule: Schedule;
    }
  | {
      ok: false;
      errorCode: string;
    };

export interface AppliedFixRecord {
  fixId: string;
  label: string;
  previousPlans: Plan[];
  previousSchedule: Schedule;
  appliedPlans: Plan[];
  appliedSchedule: Schedule;
  purchase?: Purchase;
  changedMonthsCount: number;
}

function deterministicFixPlanId(purchase: Purchase): string {
  const slug =
    purchase.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 24) || "purchase";
  const term = purchase.method === "instalment" ? purchase.n : 1;
  return `fix-${slug}-${purchase.month}-${purchase.method}-${term}-${purchase.amountSen}`;
}

function purchaseToPlans(purchase: Purchase): Plan[] {
  const baseId = deterministicFixPlanId(purchase);
  if (purchase.method === "cash") {
    return [
      {
        id: baseId,
        name: purchase.name,
        monthlyAmountSen: purchase.amountSen,
        remainingInstalments: 1,
        firstDueMonth: purchase.month,
      },
    ];
  }

  const term = purchase.n;
  const totalCostSen = purchase.amountSen + (purchase.totalInterestSen ?? 0);
  const parts = splitInstalments(totalCostSen, term);
  const basePart = parts[0] ?? 0;
  const lastPart = parts[parts.length - 1] ?? basePart;

  if (term <= 1 || basePart === lastPart) {
    return [
      {
        id: baseId,
        name: purchase.name,
        monthlyAmountSen: basePart,
        remainingInstalments: term,
        firstDueMonth: purchase.month,
      },
    ];
  }

  const finalMonth = fromMonthIndex(toMonthIndex(purchase.month) + term - 1);
  return [
    {
      id: `${baseId}-base`,
      name: purchase.name,
      monthlyAmountSen: basePart,
      remainingInstalments: term - 1,
      firstDueMonth: purchase.month,
    },
    {
      id: `${baseId}-final`,
      name: `${purchase.name} (final)`,
      monthlyAmountSen: lastPart,
      remainingInstalments: 1,
      firstDueMonth: finalMonth,
    },
  ];
}

function schedulesMatchExactly(a: Schedule, b: Schedule): boolean {
  if (
    a.totalCostSen !== b.totalCostSen ||
    a.windowOutflowSen !== b.windowOutflowSen ||
    a.months.length !== b.months.length
  ) {
    return false;
  }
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

/**
 * Independently convert a `VerifiedFix` (`move_purchase`, `instalment` split,
 * or `prepay_plan`) into `Plan[]` and re-verify it via `@safemonth/core`'s
 * `buildSchedule` before any state or persistence change happens.
 */
export function verifyAndBuildFixPlans(
  setup: Setup,
  fix: VerifiedFix,
): VerifyFixResult {
  try {
    const basePlans: Plan[] = [];
    for (const rawPlan of fix.plans) {
      const checked = PlanSchema.safeParse(rawPlan);
      if (!checked.success) {
        return { ok: false, errorCode: "invalid_plan_payload" };
      }
      basePlans.push(checked.data);
    }

    let candidatePlans = basePlans;
    if (fix.purchase !== undefined) {
      const checkedPurchase = PurchaseSchema.safeParse(fix.purchase);
      if (!checkedPurchase.success) {
        return { ok: false, errorCode: "invalid_purchase_payload" };
      }
      const addedPlans = purchaseToPlans(checkedPurchase.data);
      const addedIds = new Set(addedPlans.map((p) => p.id));
      // Idempotency: replace matching deterministic IDs rather than duplicating.
      candidatePlans = [
        ...basePlans.filter((p) => !addedIds.has(p.id)),
        ...addedPlans,
      ];
    }

    const verifiedSchedule = buildSchedule(setup, candidatePlans);
    if (verifiedSchedule.months.some((m) => m.status === "red")) {
      return { ok: false, errorCode: "verified_schedule_has_red_month" };
    }
    if (!schedulesMatchExactly(verifiedSchedule, fix.schedule)) {
      return { ok: false, errorCode: "verified_schedule_mismatch" };
    }

    return {
      ok: true,
      plans: candidatePlans,
      schedule: verifiedSchedule,
    };
  } catch {
    return { ok: false, errorCode: "verification_exception" };
  }
}

export function countChangedMonths(before: Schedule, after: Schedule): number {
  let count = 0;
  for (let i = 0; i < before.months.length; i += 1) {
    const bm = before.months[i];
    const am = after.months[i];
    if (!bm || !am) continue;
    if (bm.netSen !== am.netSen || bm.status !== am.status) {
      count += 1;
    }
  }
  return count;
}

/**
 * Shared state controller for applying and undoing a `VerifiedFix` with
 * deterministic core re-verification, double-click/idempotency guards,
 * calm localized error reporting, and dev-only metadata logging.
 */
export function useFixApplier(params: {
  setup: Setup | null;
  plans: readonly Plan[];
  baselineSchedule: Schedule | null;
  commitPlans: (
    nextPlans: Plan[],
    meta: { fix?: VerifiedFix; previousPlans: Plan[] },
  ) => Promise<CommitPlansResult> | CommitPlansResult;
  t: Translator;
  onAfterApply?: (fix: VerifiedFix, record: AppliedFixRecord) => void;
  onAfterUndo?: () => void;
}) {
  const {
    setup,
    plans,
    baselineSchedule,
    commitPlans,
    t,
    onAfterApply,
    onAfterUndo,
  } = params;

  const [appliedFix, setAppliedFix] = useState<AppliedFixRecord | null>(null);
  const [applyBusy, setApplyBusy] = useState(false);
  const [applyError, setApplyError] = useState<string | null>(null);
  const busyRef = useRef(false);

  const resetAppliedFix = useCallback(() => {
    setAppliedFix(null);
    setApplyError(null);
  }, []);

  const applyFix = useCallback(
    async (fix: VerifiedFix) => {
      if (busyRef.current) return;
      if (appliedFix?.fixId === fix.id) return;
      if (!setup) {
        if (import.meta.env.DEV) {
          console.error("[SafeMonth] Cannot apply fix without active setup");
        }
        setApplyError(t("verdict.applyVerifyFailed"));
        return;
      }

      const verified = verifyAndBuildFixPlans(setup, fix);
      if (!verified.ok) {
        if (import.meta.env.DEV) {
          console.error(
            "[SafeMonth] Fix verification failed:",
            verified.errorCode,
          );
        }
        setApplyError(t("verdict.applyVerifyFailed"));
        return;
      }

      const previousPlans = plans.map((p) => ({ ...p }));
      const previousSchedule =
        baselineSchedule ?? buildSchedule(setup, previousPlans);

      busyRef.current = true;
      setApplyBusy(true);
      setApplyError(null);
      try {
        const commitRes = await commitPlans(verified.plans, {
          fix,
          previousPlans,
        });
        if (!commitRes.ok) {
          if (import.meta.env.DEV) {
            console.error(
              "[SafeMonth] Fix commit blocked:",
              commitRes.reason,
            );
          }
          setApplyError(
            commitRes.reason === "sign_in_required"
              ? t("verdict.applySignInRequired")
              : t("verdict.applySaveFailed"),
          );
          return;
        }

        const record: AppliedFixRecord = {
          fixId: fix.id,
          label: fix.label,
          previousPlans,
          previousSchedule,
          appliedPlans: verified.plans,
          appliedSchedule: verified.schedule,
          ...(fix.purchase ? { purchase: fix.purchase } : {}),
          changedMonthsCount: countChangedMonths(
            previousSchedule,
            verified.schedule,
          ),
        };
        setAppliedFix(record);
        onAfterApply?.(fix, record);
      } catch (err) {
        if (import.meta.env.DEV) {
          console.error(
            "[SafeMonth] Unexpected apply fix error:",
            err instanceof Error ? err.name : "unknown_error",
          );
        }
        setApplyError(t("verdict.applySaveFailed"));
      } finally {
        busyRef.current = false;
        setApplyBusy(false);
      }
    },
    [
      setup,
      plans,
      baselineSchedule,
      appliedFix,
      commitPlans,
      t,
      onAfterApply,
    ],
  );

  const undoFix = useCallback(async () => {
    if (busyRef.current || !appliedFix) return;
    busyRef.current = true;
    setApplyBusy(true);
    setApplyError(null);
    try {
      const commitRes = await commitPlans(appliedFix.previousPlans, {
        previousPlans: appliedFix.appliedPlans,
      });
      if (!commitRes.ok) {
        if (import.meta.env.DEV) {
          console.error("[SafeMonth] Undo commit failed:", commitRes.reason);
        }
        setApplyError(t("verdict.applySaveFailed"));
        return;
      }
      setAppliedFix(null);
      onAfterUndo?.();
    } catch (err) {
      if (import.meta.env.DEV) {
        console.error(
          "[SafeMonth] Unexpected undo fix error:",
          err instanceof Error ? err.name : "unknown_error",
        );
      }
      setApplyError(t("verdict.applySaveFailed"));
    } finally {
      busyRef.current = false;
      setApplyBusy(false);
    }
  }, [appliedFix, commitPlans, t, onAfterUndo]);

  return {
    appliedFix,
    applyBusy,
    applyError,
    applyFix,
    undoFix,
    resetAppliedFix,
  };
}
