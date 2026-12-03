import type { CompletionProvenance } from "@safemonth/ai";
import type { AppMode } from "../auth/AuthControls";
import { useT } from "../i18n";

interface ProvenanceBadgeProps {
  provenance?: CompletionProvenance | undefined;
}

/**
 * Renders server-returned provider provenance only.
 * MockProvider (Sample mode or client mocks) never reports as ILMU.
 */
export function ProvenanceBadge({ provenance }: ProvenanceBadgeProps) {
  const t = useT();
  if (!provenance || provenance.provider === "mock") {
    return null;
  }

  if (provenance.fellBack) {
    return (
      <span className="inline-flex items-center rounded-full border border-[var(--sm-amber-border)] bg-[var(--sm-amber-bg)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--sm-amber-ink)]">
        {t("provenance.fallbackBadge", [provenance.provider, provenance.model])}
      </span>
    );
  }

  if (provenance.provider === "ilmu") {
    return (
      <span className="inline-flex items-center rounded-full border border-[var(--sm-ai-border)] bg-[var(--sm-ai-bg)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--sm-ai-ink)]">
        {t("provenance.ilmuBadge", [provenance.model, provenance.escalated])}
      </span>
    );
  }

  return (
    <span className="inline-flex items-center rounded-full border border-[var(--sm-border)] bg-[var(--sm-surface-soft)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--sm-ink-muted)]">
      {t("provenance.otherProviderBadge", [
        provenance.provider,
        provenance.model,
      ])}
    </span>
  );
}

interface ProvenanceChainProps {
  mode: AppMode;
  asrProvenance?: CompletionProvenance | undefined;
  parserProvenance?: CompletionProvenance | undefined;
  advisorProvenance?: CompletionProvenance | undefined;
  engineChecked?: boolean;
}

/**
 * Subtle multi-step ILMU chain chips rendered strictly from server-returned provenance.
 */
export function ProvenanceChain({
  mode,
  asrProvenance,
  parserProvenance,
  advisorProvenance,
  engineChecked = true,
}: ProvenanceChainProps) {
  const t = useT();
  const isMock =
    mode === "sample" ||
    parserProvenance?.provider === "mock" ||
    advisorProvenance?.provider === "mock" ||
    asrProvenance?.provider === "mock";

  const chips: Array<{ label: string; title?: string; tone: "ai" | "green" | "muted" }> =
    [];

  if (isMock && (asrProvenance || parserProvenance || advisorProvenance || mode === "sample")) {
    chips.push({ label: t("provenance.sampleModeMock"), tone: "muted" });
  } else {
    if (asrProvenance && asrProvenance.provider !== "mock") {
      chips.push({
        label: t("provenance.heardByAsr"),
        title: `${asrProvenance.provider} / ${asrProvenance.model}`,
        tone: "ai",
      });
    }
    if (parserProvenance && parserProvenance.provider !== "mock") {
      const isVision = parserProvenance.model.toLowerCase().includes("vision");
      chips.push({
        label: isVision ? t("provenance.readByVision") : t("provenance.readByGlm"),
        title: `${parserProvenance.provider} / ${parserProvenance.model}`,
        tone: "ai",
      });
    }
    if (advisorProvenance && advisorProvenance.provider !== "mock") {
      chips.push({
        label: t("provenance.reasonedByGlm"),
        title: `${advisorProvenance.provider} / ${advisorProvenance.model}`,
        tone: "ai",
      });
    }
  }

  if (engineChecked) {
    chips.push({ label: t("provenance.checkedByEngine"), tone: "green" });
  }

  if (chips.length === 0) return null;

  return (
    <div
      className="flex flex-wrap items-center gap-1.5"
      aria-label={t("provenance.chainAria")}
    >
      {chips.map((chip) => (
        <span
          key={chip.label}
          title={chip.title}
          className={
            chip.tone === "green"
              ? "inline-flex items-center rounded-full border border-[var(--sm-green-border)] bg-[var(--sm-green-bg)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--sm-green-ink)]"
              : chip.tone === "ai"
                ? "inline-flex items-center rounded-full border border-[var(--sm-ai-border)] bg-[var(--sm-ai-bg)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--sm-ai-ink)]"
                : "inline-flex items-center rounded-full border border-[var(--sm-border)] bg-[var(--sm-surface-soft)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--sm-ink-muted)]"
          }
        >
          {chip.label}
        </span>
      ))}
    </div>
  );
}
