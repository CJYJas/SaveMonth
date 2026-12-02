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
} as const;
