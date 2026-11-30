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
      <span className="rounded bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-900">
        Served by fallback ({provenance.provider} / {provenance.model})
      </span>
    );
  }

  if (provenance.provider === "ilmu") {
    return (
      <span className="rounded bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-indigo-900">
        Served by ILMU ({provenance.model}
        {provenance.escalated ? " • escalated" : ""})
      </span>
    );
  }

  return (
    <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-800">
      Served by {provenance.provider} ({provenance.model})
    </span>
  );
}
