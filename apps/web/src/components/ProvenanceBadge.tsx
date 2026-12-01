import type { CompletionProvenance } from "@safemonth/ai";

interface ProvenanceBadgeProps {
  provenance?: CompletionProvenance | undefined;
}

/**
 * Renders server-returned provider provenance only.
 * MockProvider (Sample mode or client mocks) never reports as ILMU.
 */
export function ProvenanceBadge({ provenance }: ProvenanceBadgeProps) {
  if (!provenance || provenance.provider === "mock") {
    return null;
  }

  if (provenance.fellBack) {
    return (
      <span className="inline-flex items-center rounded-full border border-[var(--sm-amber-border)] bg-[var(--sm-amber-bg)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--sm-amber-ink)]">
        Served by fallback ({provenance.provider} / {provenance.model})
      </span>
    );
  }

  if (provenance.provider === "ilmu") {
    return (
      <span className="inline-flex items-center rounded-full border border-[var(--sm-ai-border)] bg-[var(--sm-ai-bg)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--sm-ai-ink)]">
        Served by ILMU ({provenance.model}
        {provenance.escalated ? " • escalated" : ""})
      </span>
    );
  }

  return (
    <span className="inline-flex items-center rounded-full border border-[var(--sm-border)] bg-[var(--sm-surface-soft)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--sm-ink-muted)]">
      Served by {provenance.provider} ({provenance.model})
    </span>
  );
}
