import { useEffect, useState } from "react";
import { buildSchedule, type Plan, type Schedule, type Setup, type YearMonth } from "@safemonth/core";
import {
  type CompletionProvenance,
  type FixRedMonthResult,
  type RoleRouting,
  runFixRedMonthAgent,
  runWhatIfAgent,
  type VerifiedFix,
  type WhatIfResult,
} from "@safemonth/ai";
import type { AppMode } from "../auth/AuthControls";
import {
  createSampleRouting,
  SAMPLE_DEMO_PURCHASE_QUESTION,
} from "../sample/sampleFlow";
import { HardshipLetterCard } from "./FeesAndDrafterPanel";
import { FixTraceView } from "./FixTraceView";
import { VerdictResultPanel } from "./VerdictResultPanel";
import { Button, Card, Mascot, Notice } from "./ui";
import { VoiceInputButton } from "./VoiceInputButton";

interface WhatIfPanelProps {
  setup: Setup | null;
  plans: readonly Plan[];
  routing: RoleRouting | null;
  mode: AppMode;
  activeResult: WhatIfResult | null;
  activeSchedule?: Schedule | null;
  fixResult?: FixRedMonthResult | null;
  pendingAutoFix?: boolean;
  targetFixMonth?: YearMonth | null;
  onAutoFixConsumed?: () => void;
  onResult: (result: WhatIfResult) => void;
  onFixResult?: (result: FixRedMonthResult) => void;
  onApplyFix?: (fix: VerifiedFix) => void;
  onClearResult: () => void;
  onTranscribeAudio?: (audio: Blob) => Promise<{
    text: string;
    provenance?: CompletionProvenance;
  }>;
}

export function WhatIfPanel({
  setup,
  plans,
  routing,
  mode,
  activeResult,
  activeSchedule,
  fixResult,
  pendingAutoFix = false,
  targetFixMonth = null,
  onAutoFixConsumed,
  onResult,
  onFixResult,
  onApplyFix,
  onClearResult,
  onTranscribeAudio,
}: WhatIfPanelProps) {
  const [question, setQuestion] = useState("");
  const [busy, setBusy] = useState(false);
  const [fixBusy, setFixBusy] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [showHardshipLetter, setShowHardshipLetter] = useState(false);

  const hasRedMonth = Boolean(
    activeSchedule?.months.some((m) => m.status === "red"),
  );

  useEffect(() => {
    if (pendingAutoFix) {
      onAutoFixConsumed?.();
      void handleFixIt();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingAutoFix]);

  async function handleFixIt() {
    setErrorBanner(null);
    const activeRouting =
      mode === "sample" ? createSampleRouting("fix") : routing;
    if (!activeRouting) {
      setErrorBanner(
        "Switch to Sample mode or sign in for Live mode to run Fix it.",
      );
      return;
    }
    if (!setup) {
      setErrorBanner("Apply your Monthly Setup first.");
      return;
    }

    setFixBusy(true);
    try {
      const res = await runFixRedMonthAgent({
        setup,
        plans,
        ...(activeResult?.simulatedPurchase
          ? { purchase: activeResult.simulatedPurchase }
          : {}),
        routing: activeRouting,
      });
      onFixResult?.(res);
    } catch (err) {
      const code = err instanceof Error ? err.message : "unknown";
      setErrorBanner(
        code === "quota_exceeded"
          ? "Daily AI call quota reached. Your local schedule remains available."
          : "Could not run Fix it right now. Your schedule is unchanged.",
      );
    } finally {
      setFixBusy(false);
    }
  }

  async function runQuery(queryText: string) {
    setErrorBanner(null);

    const activeRouting =
      mode === "sample" ? createSampleRouting("whatIf") : routing;
    if (!activeRouting) {
      setErrorBanner(
        "Live AI sign-in is unavailable right now. Switch to Sample mode or sign in with Clerk.",
      );
      return;
    }
    if (!setup) {
      setErrorBanner("Apply your Monthly Setup first before asking a what-if.");
      return;
    }
    if (!queryText.trim()) {
      setErrorBanner("Enter a what-if question first.");
      return;
    }

    setBusy(true);
    try {
      const res = await runWhatIfAgent({
        question: queryText.trim(),
        setup,
        plans,
        routing: activeRouting,
      });
      onResult(res);
    } catch (err) {
      const code = err instanceof Error ? err.message : "unknown";
      if (code === "quota_exceeded") {
        setErrorBanner(
          "Daily AI call quota reached. Your local schedule remains available.",
        );
      } else if (code === "provider_not_configured") {
        setErrorBanner(
          "Live AI provider is not configured on the server yet.",
        );
      } else if (code === "capability_not_verified") {
        setErrorBanner(
          "Live AI model capability is not verified yet. Use Sample mode or run pnpm probe:ilmu.",
        );
      } else {
        setErrorBanner(
          "Could not complete the what-if check right now. Your baseline schedule is unchanged.",
        );
      }
    } finally {
      setBusy(false);
    }
  }

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void runQuery(question);
  }

  return (
    <Card radius="xl" className="space-y-4">
      <div>
        <h2 className="text-lg font-bold text-[var(--sm-ink)]">Ask a What-If</h2>
        <p className="mt-1 text-sm text-[var(--sm-ink-muted)]">
          Ask about a purchase in English or Bahasa Malaysia. Every figure and
          month is verified by deterministic engine code.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="flex flex-wrap gap-2.5">
        <input
          type="text"
          aria-label="What-if question"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="Can I buy a RM3,000 laptop in March?"
          className="sm-input min-w-0 flex-1 basis-60"
        />
        <VoiceInputButton
          prominent
          disabled={busy}
          onTranscript={(transcript) => setQuestion(transcript)}
          {...(mode === "live" && onTranscribeAudio ? { onTranscribeAudio } : {})}
        />
        <Button type="submit" variant="primary" disabled={busy}>
          {busy ? "Checking..." : "Check Affordability"}
        </Button>
        {mode === "sample" && (
          <Button
            type="button"
            variant="soft"
            compact
            disabled={busy}
            onClick={() => {
              setQuestion(SAMPLE_DEMO_PURCHASE_QUESTION);
              void runQuery(SAMPLE_DEMO_PURCHASE_QUESTION);
            }}
          >
            Run Sample Laptop What-If
          </Button>
        )}
      </form>

      {busy && (
        <div className="flex items-center gap-3 rounded-2xl border border-[var(--sm-border)] bg-[var(--sm-surface-soft)] px-4 py-3">
          <Mascot mood="thinking" size={38} />
          <div className="flex-1 space-y-1.5">
            <p className="text-xs font-semibold text-[var(--sm-ink)]">
              Running what-if simulation...
            </p>
            <div className="sm-skeleton h-2.5 w-44 rounded-full" />
          </div>
        </div>
      )}

      {errorBanner && <Notice tone="error">{errorBanner}</Notice>}

      {activeResult && (
        <VerdictResultPanel
          baselineSchedule={
            setup ? buildSchedule(setup, plans) : activeResult.schedule
          }
          simulatedSchedule={activeResult.schedule}
          {...(activeResult.simulatedPurchase
            ? { purchase: activeResult.simulatedPurchase }
            : {})}
          advisorExplanation={activeResult.explanation}
          usedFallbackTemplate={activeResult.usedFallbackTemplate}
          advisorProvenance={activeResult.provenance}
          toolCallCount={activeResult.toolCallCount}
          fixResult={fixResult}
          fixBusy={fixBusy}
          {...(hasRedMonth ? { onFixIt: handleFixIt } : {})}
          {...(onApplyFix ? { onPreviewFix: onApplyFix } : {})}
          {...(fixResult
            ? { onDraftLetter: () => setShowHardshipLetter(true) }
            : {})}
          onClear={() => {
            setShowHardshipLetter(false);
            onClearResult();
          }}
          headerBadge="What-If Preview, nothing saved"
        />
      )}

      {!activeResult && hasRedMonth && (
        <Card tone="danger" padding="sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs font-semibold text-[var(--sm-red-ink)]">
              {targetFixMonth
                ? `Shortfall month selected: ${targetFixMonth}. Check safer timing or instalment spreads?`
                : "Your 12-month schedule has at least one red month. Want to check safer timing or instalment spreads?"}
            </span>
            <Button
              type="button"
              variant="primary"
              compact
              disabled={fixBusy}
              onClick={handleFixIt}
            >
              {fixBusy ? "Finding verified fixes..." : "Fix it"}
            </Button>
          </div>
        </Card>
      )}

      {!activeResult && fixResult && onApplyFix && (
        <div className="space-y-3">
          <FixTraceView result={fixResult} onPreviewFix={onApplyFix} />
          <div className="flex justify-end">
            <Button
              type="button"
              variant="secondary"
              compact
              onClick={() => setShowHardshipLetter(true)}
            >
              Draft restructuring letter
            </Button>
          </div>
        </div>
      )}

      {fixResult && showHardshipLetter && (
        <HardshipLetterCard
          setup={setup}
          plans={plans}
          routing={routing}
          mode={mode}
          onClose={() => setShowHardshipLetter(false)}
        />
      )}
    </Card>
  );
}
