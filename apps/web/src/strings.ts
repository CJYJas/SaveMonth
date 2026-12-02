import type { BriefingStatus } from "@safemonth/core";

/**
 * Format integer tenths of a percent cleanly without floating-point arithmetic (e.g. 325 -> "32.5%").
 */
export function formatTenthsPct(tenths: number): string {
  const safe = Math.trunc(tenths);
  const sign = safe < 0 ? "-" : "";
  const abs = Math.abs(safe);
  const whole = Math.floor(abs / 10);
  const dec = abs % 10;
  return `${sign}${whole}.${dec}%`;
}

/**
 * Centralized UI strings for Stages 1–4 ("First 30 Seconds" experience).
 * Kept in one file so an i18n/t() layer can extract them cleanly later.
 */
export const UI_STRINGS = {
  briefing: {
    samplePersonaLabel: "Aisyah's plans",
    sampleModeBadge: "Sample data · Fictional persona",
    dismissLabel: "Dismiss",
    statusBadges: {
      shortfall: "Shortfall",
      tight: "Tight",
      clear: "Clear",
      empty: "Ready",
    } satisfies Record<BriefingStatus, string>,
    ctaLabels: {
      shortfall: "Check a fix",
      tight: "See what stacks up",
      clear: "Check a purchase",
      empty: "Add your first plan",
    } satisfies Record<BriefingStatus, string>,
    headlines: {
      shortfall: (redCount: number, month: string) =>
        `${redCount} shortfall month${redCount > 1 ? "s" : ""} ahead — ${month} dips below RM 0.00.`,
      tight: (amberCount: number, month: string) =>
        `${amberCount} tight month${amberCount > 1 ? "s" : ""} ahead — ${month} dips below your buffer.`,
      clear: (freeFrom: string | null) =>
        freeFrom
          ? `Your 12-month cash flow stays safe — instalments clear from ${freeFrom}.`
          : "All 12 months stay safe above your target buffer.",
      empty: () =>
        "Welcome — add an active instalment plan or test a purchase below.",
    },
    peakStackLine: (
      month: string,
      planCount: number,
      outflowFormatted: string,
      shareFormatted: string,
    ) =>
      `Peak stack in ${month}: ${planCount} plans (${outflowFormatted}, ${shareFormatted} of income).`,
    instalmentFreeLine: (month: string) => `Instalment-free from ${month}.`,
  },
  batch: {
    sectionTitle: "Detected existing plans",
    sectionSubtitle:
      "Review flagged defaults before saving to your 12-month schedule.",
    previewBadge: "Preview, nothing saved",
    batchStartPrompt: "Do all of these start this month?",
    confirmStartYesPrefix: "Yes — start all in ",
    confirmAll: "Confirm all",
    confirmOne: "Confirm",
    removeCard: "Remove",
    flaggedBadge: "Needs check",
    missingBadge: "Missing",
    resolvedBadge: "Ready",
    flaggedHint: "Confirm or edit flagged fields before saving all.",
    truncatedNotice: (extraCount: number) =>
      `Kept the first 6 items; ${extraCount} extra ${extraCount === 1 ? "item was" : "items were"} not read.`,
    separatedPurchaseNotice: (name: string) =>
      `${name || "Your new purchase"} is checked separately below as a what-if and not mixed into saved plans.`,
    emptyBatch:
      "No plans or purchases were read. Try naming a plan amount and months left.",
    monthlySuffix: "/mo",
    monthsLeft: (n: number) => `${n} month${n === 1 ? "" : "s"} left`,
    startsIn: (month: string) => `Starts ${month}`,
    samplePrompt:
      "SPayLater RM90 left 3 months, Atome RM150 left 5 months, Grab RM80 left 2 months",
    samplePromptLabel: "Try batch voice",
  },
  screenshots: {
    sectionTitle: "Screenshot batch",
    previewBadge: "Preview, nothing saved",
    quotaNotice: (imageCount: number, maxCalls: number) =>
      `${imageCount} screenshot${imageCount === 1 ? "" : "s"} queued · uses up to ${maxCalls} AI vision checks (max 4 images, 3 checks each).`,
    privacyNotice:
      "Screenshots stay in memory only for reading and are never stored by SafeMonth.",
    truncatedNotice: (extraCount: number) =>
      `Kept the first 4 screenshots; ${extraCount} extra ${extraCount === 1 ? "image was" : "images were"} not queued.`,
    statusLabels: {
      reading: "Reading…",
      done: "Done",
      needs_question: "Needs a question",
      not_a_plan: "not a plan",
      failed: "Failed",
    },
    duplicateBadge: "Possible duplicate",
    duplicateHintBatch: (label: string) =>
      `Matches ${label} earlier in this batch — remove duplicate before confirming all.`,
    duplicateHintExisting: (name: string) =>
      `Matches saved plan "${name}" — remove duplicate before confirming all.`,
    confirmAll: "Confirm all",
    confirmOne: "Confirm",
    removeImage: "Remove",
    clearAll: "Clear all",
    questionHeading: "Quick check before saving",
    answerPlaceholder: "Type a value or tap a chip",
    sampleMultiLabel: "Try 3 app screenshots",
  },
} as const;
