import type { Plan, Setup } from "@safemonth/core";
import type { CompletionProvenance, MessagePart, RoleRouting } from "./provider";
import {
  answerReaderQuestion,
  computeVoiImpact,
  extractPlan,
  hasExtractedCoreValues,
  type ExtractPlanResult,
  type PlanDraft,
  type ReaderQuestion,
  type ReaderSession,
} from "./reader";

export const MAX_MULTI_SCREENSHOTS = 4;
export const MAX_SCREENSHOT_CONCURRENCY = 2;
export const VISION_CALLS_PER_IMAGE = 3;

export interface ScreenshotInputItem {
  id: string;
  label: string;
  imageUrl: string;
  text?: string;
}

export type ScreenshotStatus =
  | "reading"
  | "done"
  | "needs_question"
  | "not_a_plan"
  | "failed";

export interface BatchDuplicateMatch {
  kind: "batch" | "existing";
  matchedId: string;
  matchedLabel: string;
}

export interface BatchScreenshotItem {
  id: string;
  label: string;
  imageUrl: string;
  status: ScreenshotStatus;
  draft?: PlanDraft;
  question?: ReaderQuestion;
  session?: ReaderSession;
  errorReason?: string;
  errorCode?: string;
  duplicateOf?: BatchDuplicateMatch;
  provenance?: CompletionProvenance;
}

export interface BatchQuestionTarget {
  itemId: string;
  label: string;
  imageUrl: string;
  question: ReaderQuestion;
  voiImpactSen: number;
}

export interface ExtractPlanBatchRequest {
  images: readonly ScreenshotInputItem[];
  setup: Setup;
  existingPlans: readonly Plan[];
  routing: RoleRouting;
  temperature?: number;
  onItemUpdate?: (
    item: BatchScreenshotItem,
    allItems: readonly BatchScreenshotItem[],
  ) => void;
}

export interface ExtractPlanBatchResult {
  items: BatchScreenshotItem[];
  truncatedCount: number;
  estimatedMaxCalls: number;
}

export function estimateBatchVisionCalls(imageCount: number): number {
  const clamped = Math.max(0, Math.min(imageCount, MAX_MULTI_SCREENSHOTS));
  return clamped * VISION_CALLS_PER_IMAGE;
}

function isQuota429Error(code?: string): boolean {
  return Boolean(code && /quota_exceeded|429|rate.?limit/i.test(code));
}

function classifyFailureResult(
  res: Extract<ExtractPlanResult, { status: "manual_form" }>,
): Pick<BatchScreenshotItem, "status" | "errorReason" | "errorCode" | "draft"> {
  if (res.reason === "provider_failed") {
    if (isQuota429Error(res.errorCode)) {
      return {
        status: "failed",
        errorCode: "quota_exceeded",
        errorReason:
          "Daily AI limit reached (429) — enter manually or retry later.",
      };
    }
    if (res.errorCode === "not_authenticated") {
      return {
        status: "failed",
        errorCode: "not_authenticated",
        errorReason: "Sign in to read live screenshots, or use Sample mode.",
      };
    }
    return {
      status: "failed",
      errorCode: res.errorCode ?? "provider_failed",
      errorReason:
        "Could not read this screenshot right now. Other images are unaffected.",
    };
  }

  const hasCore = Boolean(
    res.partialDraft && hasExtractedCoreValues(res.partialDraft.values),
  );
  if (
    res.reason === "parse_failed" ||
    (res.reason === "too_many_missing_fields" && !hasCore)
  ) {
    return {
      status: "not_a_plan",
      errorReason: "not a plan — no instalment plan details were found in this image.",
    };
  }

  return {
    status: "failed",
    errorCode: res.reason,
    errorReason:
      "Could not verify all plan fields safely — remove or enter manually.",
    ...(res.partialDraft ? { draft: res.partialDraft } : {}),
  };
}

function normaliseNameForCompare(name?: string | null): string {
  return (name ?? "").trim().toLowerCase().replace(/\s+/g, " ");
}

function draftsLookDuplicate(
  a: {
    name?: string | null;
    provider?: string | null;
    monthlyAmountSen: number | null;
    remainingInstalments: number | null;
    firstDueMonth: string | null;
  },
  b: {
    name?: string | null;
    provider?: string | null;
    monthlyAmountSen: number | null;
    remainingInstalments: number | null;
    firstDueMonth: string | null;
  },
): boolean {
  if (
    a.monthlyAmountSen === null ||
    b.monthlyAmountSen === null ||
    a.remainingInstalments === null ||
    b.remainingInstalments === null ||
    !a.firstDueMonth ||
    !b.firstDueMonth
  ) {
    return false;
  }
  if (
    a.monthlyAmountSen !== b.monthlyAmountSen ||
    a.remainingInstalments !== b.remainingInstalments ||
    a.firstDueMonth !== b.firstDueMonth
  ) {
    return false;
  }

  const nameA = normaliseNameForCompare(a.name ?? a.provider);
  const nameB = normaliseNameForCompare(b.name ?? b.provider);
  if (!nameA || !nameB) return true;
  return nameA === nameB || nameA.includes(nameB) || nameB.includes(nameA);
}

/**
 * Re-evaluate possible duplicate matches against saved plans and earlier batch items.
 */
export function flagBatchDuplicates(
  items: readonly BatchScreenshotItem[],
  existingPlans: readonly Plan[],
): BatchScreenshotItem[] {
  const seenBatchDrafts: Array<{
    id: string;
    label: string;
    values: NonNullable<BatchScreenshotItem["draft"]>["values"];
  }> = [];

  return items.map((item) => {
    const draftValues =
      item.draft?.values ?? item.session?.draft.values ?? undefined;
    if (
      !draftValues ||
      (item.status !== "done" && item.status !== "needs_question")
    ) {
      const { duplicateOf: _removed, ...rest } = item;
      return rest;
    }

    const existingMatch = existingPlans.find((plan) =>
      draftsLookDuplicate(draftValues, plan),
    );
    if (existingMatch) {
      return {
        ...item,
        duplicateOf: {
          kind: "existing",
          matchedId: existingMatch.id,
          matchedLabel: existingMatch.name,
        },
      };
    }

    const batchMatch = seenBatchDrafts.find((prev) =>
      draftsLookDuplicate(draftValues, prev.values),
    );
    seenBatchDrafts.push({
      id: item.id,
      label: item.label,
      values: draftValues,
    });

    if (batchMatch) {
      return {
        ...item,
        duplicateOf: {
          kind: "batch",
          matchedId: batchMatch.id,
          matchedLabel: batchMatch.label,
        },
      };
    }

    const { duplicateOf: _removed, ...rest } = item;
    return rest;
  });
}

function itemResultToState(
  base: BatchScreenshotItem,
  result: ExtractPlanResult,
): BatchScreenshotItem {
  if (result.status === "confirm") {
    return {
      id: base.id,
      label: base.label,
      imageUrl: base.imageUrl,
      status: "done",
      draft: result.draft,
      ...(result.provenance ? { provenance: result.provenance } : {}),
    };
  }
  if (result.status === "question") {
    return {
      id: base.id,
      label: base.label,
      imageUrl: base.imageUrl,
      status: "needs_question",
      question: result.question,
      session: result.session,
      draft: result.session.draft,
      ...(result.provenance ? { provenance: result.provenance } : {}),
    };
  }
  const failed = classifyFailureResult(result);
  return {
    id: base.id,
    label: base.label,
    imageUrl: base.imageUrl,
    status: failed.status,
    ...(failed.errorReason ? { errorReason: failed.errorReason } : {}),
    ...(failed.errorCode ? { errorCode: failed.errorCode } : {}),
    ...(failed.draft ? { draft: failed.draft } : {}),
    ...(result.provenance ? { provenance: result.provenance } : {}),
  };
}

/**
 * Extract up to 4 screenshots concurrently (max 2 at a time), isolating failures
 * and flagging possible duplicates across the batch and existing saved plans.
 */
export async function extractPlanBatch(
  req: ExtractPlanBatchRequest,
): Promise<ExtractPlanBatchResult> {
  const truncatedCount = Math.max(0, req.images.length - MAX_MULTI_SCREENSHOTS);
  const kept = req.images.slice(0, MAX_MULTI_SCREENSHOTS);

  let items: BatchScreenshotItem[] = kept.map((img) => ({
    id: img.id,
    label: img.label,
    imageUrl: img.imageUrl,
    status: "reading",
  }));

  let cursor = 0;
  async function worker() {
    while (cursor < kept.length) {
      const idx = cursor;
      cursor += 1;
      const inputItem = kept[idx];
      if (!inputItem) break;

      const parts: MessagePart[] = [];
      if (inputItem.text?.trim()) {
        parts.push({ type: "text", text: inputItem.text.trim() });
      }
      parts.push({ type: "image_url", imageUrl: inputItem.imageUrl });

      let res: ExtractPlanResult;
      try {
        res = await extractPlan({
          input: parts,
          setup: req.setup,
          existingPlans: req.existingPlans,
          routing: req.routing,
          ...(req.temperature !== undefined
            ? { temperature: req.temperature }
            : {}),
        });
      } catch (err) {
        res = {
          status: "manual_form",
          reason: "provider_failed",
          errorCode: err instanceof Error ? err.message : "provider_failed",
        };
      }

      const rawUpdated = itemResultToState(items[idx]!, res);
      items = items.map((cur, i) => (i === idx ? rawUpdated : cur));
      items = flagBatchDuplicates(items, req.existingPlans);
      req.onItemUpdate?.(items[idx]!, items);
    }
  }

  const workerCount = Math.min(MAX_SCREENSHOT_CONCURRENCY, kept.length);
  await Promise.all(Array.from({ length: workerCount }, () => worker()));

  return {
    items,
    truncatedCount,
    estimatedMaxCalls: estimateBatchVisionCalls(kept.length),
  };
}

/**
 * Pick the single highest-VOI pending question across all screenshots in `"needs_question"` state.
 */
export function getNextBatchQuestion(
  items: readonly BatchScreenshotItem[],
): BatchQuestionTarget | null {
  const pending: BatchQuestionTarget[] = [];
  for (const item of items) {
    if (item.status !== "needs_question" || !item.question || !item.session) {
      continue;
    }
    const field = item.question.field;
    const candidates = item.session.candidatesByField[field] ?? [];
    const voiImpactSen = computeVoiImpact(
      item.session.setup,
      item.session.existingPlans,
      item.session.draft.values,
      field,
      candidates,
    );
    pending.push({
      itemId: item.id,
      label: item.label,
      imageUrl: item.imageUrl,
      question: item.question,
      voiImpactSen,
    });
  }

  if (pending.length === 0) return null;
  pending.sort((a, b) => b.voiImpactSen - a.voiImpactSen);
  return pending[0] ?? null;
}

/**
 * Apply the user's answer to a pending screenshot question and re-evaluate batch duplicates.
 */
export function answerBatchReaderQuestion(
  items: readonly BatchScreenshotItem[],
  itemId: string,
  answer: string,
  existingPlans: readonly Plan[],
): BatchScreenshotItem[] {
  const updated = items.map((item) => {
    if (item.id !== itemId || item.status !== "needs_question" || !item.session) {
      return item;
    }
    const nextRes = answerReaderQuestion(item.session, answer);
    return itemResultToState(item, nextRes);
  });

  return flagBatchDuplicates(updated, existingPlans);
}

export function canConfirmAllBatchScreenshots(
  items: readonly BatchScreenshotItem[],
): boolean {
  if (
    items.some(
      (item) => item.status === "reading" || item.status === "needs_question",
    )
  ) {
    return false;
  }

  const doneItems = items.filter((item) => item.status === "done");
  if (doneItems.length === 0) return false;

  return doneItems.every((item) => {
    if (item.duplicateOf || !item.draft) return false;
    const d = item.draft;
    if (d.flaggedFields.length > 0 || d.arithmeticErrors.length > 0) {
      return false;
    }
    return (
      Boolean(d.values.name?.trim()) &&
      d.values.monthlyAmountSen !== null &&
      d.values.monthlyAmountSen > 0 &&
      d.values.remainingInstalments !== null &&
      d.values.remainingInstalments >= 1 &&
      Boolean(d.values.firstDueMonth)
    );
  });
}

export function batchScreenshotsToPreviewPlans(
  items: readonly BatchScreenshotItem[],
  idPrefix = "shot-preview",
): Plan[] {
  const result: Plan[] = [];
  items.forEach((item, index) => {
    if (
      (item.status !== "done" && item.status !== "needs_question") ||
      item.duplicateOf ||
      !item.draft
    ) {
      return;
    }
    const v = item.draft.values;
    if (
      v.monthlyAmountSen === null ||
      v.monthlyAmountSen <= 0 ||
      v.remainingInstalments === null ||
      v.remainingInstalments < 1 ||
      !v.firstDueMonth
    ) {
      return;
    }
    result.push({
      id: `${idPrefix}-${index + 1}`,
      name: v.name?.trim() || item.label || `Plan ${index + 1}`,
      monthlyAmountSen: v.monthlyAmountSen,
      remainingInstalments: v.remainingInstalments,
      firstDueMonth: v.firstDueMonth,
    });
  });
  return result;
}
