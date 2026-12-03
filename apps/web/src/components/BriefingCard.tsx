import type { ProactiveBriefing } from "@safemonth/core";
import type { CompletionProvenance } from "@safemonth/ai";
import type { AppMode } from "../auth/AuthControls";
import { formatSenToRM } from "../format";
import { useT, type Translator } from "../i18n";
import { formatTenthsPct } from "../strings";
import { ProvenanceChain } from "./ProvenanceBadge";
import { Button, Card } from "./ui";

interface BriefingCardProps {
  briefing: ProactiveBriefing;
  mode: AppMode;
  narrativeText?: string | null;
  narrativeProvenance?: CompletionProvenance;
  onAction: (status: ProactiveBriefing["status"]) => void;
  onDismiss: () => void;
  onPlanWishlist?: (() => void) | undefined;
  t?: Translator;
}

const BRIEFING_CARD_STYLE: Record<
  ProactiveBriefing["status"],
  {
    toneClass: string;
    badgeClass: string;
    statusKey: string;
    ctaKey: string;
  }
> = {
  shortfall: {
    toneClass:
      "border-[var(--sm-red-border)] bg-[var(--sm-red-bg)]/55",
    badgeClass:
      "border-[var(--sm-red-border)] bg-[var(--sm-red-bg)] text-[var(--sm-red-ink)]",
    statusKey: "common.statusShortfall",
    ctaKey: "briefing.ctaShortfall",
  },
  tight: {
    toneClass:
      "border-[var(--sm-amber-border)] bg-[var(--sm-amber-bg)]/55",
    badgeClass:
      "border-[var(--sm-amber-border)] bg-[var(--sm-amber-bg)] text-[var(--sm-amber-ink)]",
    statusKey: "common.statusTight",
    ctaKey: "briefing.ctaTight",
  },
  clear: {
    toneClass:
      "border-[var(--sm-green-border)] bg-[var(--sm-green-bg)]/50",
    badgeClass:
      "border-[var(--sm-green-border)] bg-[var(--sm-green-bg)] text-[var(--sm-green-ink)]",
    statusKey: "common.statusClear",
    ctaKey: "briefing.ctaClear",
  },
  empty: {
    toneClass:
      "border-[var(--sm-border)] bg-[var(--sm-surface)]",
    badgeClass:
      "border-[var(--sm-border-strong)] bg-[var(--sm-surface-soft)] text-[var(--sm-ink-muted)]",
    statusKey: "common.statusReady",
    ctaKey: "briefing.ctaEmpty",
  },
};

function buildHeadline(briefing: ProactiveBriefing, t: Translator): string {
  switch (briefing.status) {
    case "shortfall":
      return t("briefing.headlineShortfall", [
        briefing.redMonths.length,
        briefing.tightest?.month ?? briefing.redMonths[0] ?? "",
      ]);
    case "tight":
      return t("briefing.headlineTight", [
        briefing.amberMonths.length,
        briefing.tightest?.month ?? briefing.amberMonths[0] ?? "",
      ]);
    case "clear":
      return t("briefing.headlineClear", [briefing.instalmentFreeFrom]);
    case "empty":
      return t("briefing.headlineEmpty");
  }
}

/**
 * Proactive first-30-seconds briefing card anchored above the Home intake bar.
 * Headline and single action button come deterministically from `buildBriefing`;
 * optional grounded commentary never exceeds 2 sentences.
 */
export function BriefingCard({
  briefing,
  mode,
  narrativeText = null,
  narrativeProvenance,
  onAction,
  onDismiss,
  onPlanWishlist,
  t: tProp,
}: BriefingCardProps) {
  const t = useT(tProp);
  const style = BRIEFING_CARD_STYLE[briefing.status];
  const statusLabel = t(style.statusKey);
  const ctaLabel = t(style.ctaKey);
  const headline = buildHeadline(briefing, t);
  const showWishlistCta =
    Boolean(onPlanWishlist) &&
    (briefing.status === "clear" || briefing.status === "tight");

  return (
    <Card
      radius="xl"
      padding="sm"
      className={`sm-fade-up space-y-3 border ${style.toneClass}`}
      aria-label={t("briefing.ariaLabel")}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide ${style.badgeClass}`}
          >
            {statusLabel}
          </span>
          {mode === "sample" && (
            <span className="inline-flex items-center rounded-full border border-[var(--sm-accent-border)] bg-[var(--sm-accent-soft)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--sm-accent-soft-ink)]">
              {t("briefing.samplePersonaLabel")} ·{" "}
              {t("briefing.sampleModeBadge")}
            </span>
          )}
          <ProvenanceChain
            mode={mode}
            advisorProvenance={narrativeProvenance}
            engineChecked
          />
        </div>
        <button
          type="button"
          onClick={onDismiss}
          className="min-h-[36px] rounded-lg px-2 py-1 text-xs font-semibold text-[var(--sm-ink-muted)] hover:bg-[var(--sm-surface-soft)] hover:text-[var(--sm-ink)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sm-accent)]"
        >
          {t("briefing.dismissLabel")}
        </button>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0 flex-1 space-y-1">
          <p className="text-base font-extrabold leading-snug text-[var(--sm-ink)] sm:text-lg">
            {headline}
          </p>
          {narrativeText ? (
            <p className="text-sm leading-relaxed text-[var(--sm-ink-muted)]">
              {narrativeText}
            </p>
          ) : (
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-[var(--sm-ink-muted)]">
              {briefing.peakStack && (
                <span className="sm-num">
                  {t("briefing.peakStackLine", [
                    briefing.peakStack.month,
                    briefing.peakStack.planIds.length,
                    formatSenToRM(briefing.peakStack.plansOutflowSen),
                    formatTenthsPct(briefing.peakStack.incomeShareTenthsPct),
                  ])}
                </span>
              )}
              {briefing.instalmentFreeFrom && (
                <span className="sm-num font-medium text-[var(--sm-ink)]">
                  {t("briefing.instalmentFreeLine", [
                    briefing.instalmentFreeFrom,
                  ])}
                </span>
              )}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {showWishlistCta && (
            <Button
              type="button"
              variant="secondary"
              compact
              onClick={onPlanWishlist}
              className="shrink-0"
            >
              {t("briefing.wishlistCta")}
            </Button>
          )}
          <Button
            type="button"
            variant="primary"
            compact
            onClick={() => onAction(briefing.status)}
            className="shrink-0"
          >
            {ctaLabel}
          </Button>
        </div>
      </div>
    </Card>
  );
}
