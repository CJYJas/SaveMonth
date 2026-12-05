import { useCallback, useEffect, useRef, useState } from "react";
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
import { type CommitPlansResult, useFixApplier } from "../fixApply";
import { useT } from "../i18n";
import type { WhatIfDraftState } from "../storage/draftStore";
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
  onCommitPlans?: ((nextPlans: Plan[]) => Promise<CommitPlansResult> | CommitPlansResult) | undefined;
  onUndoFixApplied?: (() => void) | undefined;
  onClearResult: () => void;
  initialDraft?: WhatIfDraftState | undefined;
  onDraftChange?: ((draft: WhatIfDraftState) => void) | undefined;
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
  onCommitPlans,
  onUndoFixApplied,
  onClearResult,
  initialDraft,
  onDraftChange,
  onTranscribeAudio,
}: WhatIfPanelProps) {
  const t = useT();
  const [question, setQuestion] = useState(initialDraft?.question ?? "");
  const onDraftChangeRef = useRef(onDraftChange);
  onDraftChangeRef.current = onDraftChange;
  useEffect(() => {
    onDraftChangeRef.current?.({ question });
  }, [question]);
  const [busy, setBusy] = useState(false);
  const [fixBusy, setFixBusy] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [showHardshipLetter, setShowHardshipLetter] = useState(false);

  const baselineSchedule = setup ? buildSchedule(setup, plans) : null;
  const commitPlans = useCallback(
    async (
      nextPlans: Plan[],
      meta: { fix?: VerifiedFix; previousPlans: Plan[] },
    ): Promise<CommitPlansResult> => {
      if (onCommitPlans) {
        return onCommitPlans(nextPlans);
      }
      if (meta.fix) {
        onApplyFix?.(meta.fix);
      }
      return { ok: true };
    },
    [onCommitPlans, onApplyFix],
  );

  const {
    appliedFix,
    applyBusy,
    applyError,
    applyFix,
    undoFix,
    resetAppliedFix,
  } = useFixApplier({
    setup,
    plans,
    baselineSchedule,
    commitPlans,
    t,
    onAfterUndo: () => {
      onUndoFixApplied?.();
    },
  });

  const hasRedMonth = Boolean(
    !appliedFix &&
      (activeSchedule?.months.some((m) => m.status === "red") ?? false),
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
      setErrorBanner(t("whatIf.errFixAuth"));
      return;
    }
    if (!setup) {
      setErrorBanner(t("whatIf.errFixSetup"));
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
      resetAppliedFix();
    } catch (err) {
      const code = err instanceof Error ? err.message : "unknown";
      setErrorBanner(
        code === "quota_exceeded"
          ? t("whatIf.errQuota")
          : t("whatIf.errFixFailed"),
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
      setErrorBanner(t("whatIf.errAuth"));
      return;
    }
    if (!setup) {
      setErrorBanner(t("whatIf.errSetup"));
      return;
    }
    if (!queryText.trim()) {
      setErrorBanner(t("whatIf.errEmpty"));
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
      resetAppliedFix();
    } catch (err) {
      const code = err instanceof Error ? err.message : "unknown";
      if (code === "quota_exceeded") {
        setErrorBanner(t("whatIf.errQuota"));
      } else if (code === "provider_not_configured") {
        setErrorBanner(t("whatIf.errNotConfigured"));
      } else if (code === "capability_not_verified") {
        setErrorBanner(t("whatIf.errCapNotVerified"));
      } else {
        setErrorBanner(t("whatIf.errGeneric"));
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
        <h2 className="text-lg font-bold text-[var(--sm-ink)]">
          {t("whatIf.title")}
        </h2>
        <p className="mt-1 text-sm text-[var(--sm-ink-muted)]">
          {t("whatIf.subtitle")}
        </p>
      </div>

      <form onSubmit={handleSubmit} className="flex flex-wrap gap-2.5">
        <input
          type="text"
          aria-label={t("whatIf.inputAria")}
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder={t("whatIf.placeholder")}
          className="sm-input min-w-0 flex-1 basis-60"
        />
        <VoiceInputButton
          prominent
          disabled={busy}
          onTranscript={(transcript) => setQuestion(transcript)}
          {...(mode === "live" && onTranscribeAudio ? { onTranscribeAudio } : {})}
        />
        <Button type="submit" variant="primary" disabled={busy}>
          {busy ? t("whatIf.checkingBtn") : t("whatIf.checkBtn")}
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
            {t("whatIf.sampleLaptopBtn")}
          </Button>
        )}
      </form>

      {busy && (
        <div className="flex items-center gap-3 rounded-2xl border border-[var(--sm-border)] bg-[var(--sm-surface-soft)] px-4 py-3">
          <Mascot mood="thinking" size={38} />
          <div className="flex-1 space-y-1.5">
            <p className="text-xs font-semibold text-[var(--sm-ink)]">
              {t("whatIf.runningSim")}
            </p>
            <div className="sm-skeleton h-2.5 w-44 rounded-full" />
          </div>
        </div>
      )}

      {errorBanner && <Notice tone="error">{errorBanner}</Notice>}

      {activeResult && (
        <VerdictResultPanel
          baselineSchedule={
            appliedFix
              ? appliedFix.previousSchedule
              : setup
                ? buildSchedule(setup, plans)
                : activeResult.schedule
          }
          simulatedSchedule={
            appliedFix ? appliedFix.appliedSchedule : activeResult.schedule
          }
          {...(setup ? { setup, bufferSen: setup.bufferSen } : {})}
          {...((appliedFix ? appliedFix.purchase : activeResult.simulatedPurchase)
            ? {
                purchase: (appliedFix
                  ? appliedFix.purchase
                  : activeResult.simulatedPurchase)!,
              }
            : {})}
          isPreview={!appliedFix}
          advisorExplanation={activeResult.explanation}
          usedFallbackTemplate={activeResult.usedFallbackTemplate}
          advisorProvenance={activeResult.provenance}
          toolCallCount={activeResult.toolCallCount}
          fixResult={fixResult}
          fixBusy={fixBusy}
          appliedFix={appliedFix}
          applyBusy={applyBusy}
          applyError={applyError}
          {...(hasRedMonth ? { onFixIt: handleFixIt } : {})}
          onPreviewFix={(fix) => void applyFix(fix)}
          onUndoFix={() => void undoFix()}
          {...(fixResult
            ? { onDraftLetter: () => setShowHardshipLetter(true) }
            : {})}
          onClear={() => {
            setShowHardshipLetter(false);
            resetAppliedFix();
            onClearResult();
          }}
          headerBadge={
            appliedFix
              ? t("verdict.fixAppliedBadge")
              : t("verdict.whatIfPreviewBadge")
          }
        />
      )}

      {!activeResult && hasRedMonth && (
        <Card tone="danger" padding="sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs font-semibold text-[var(--sm-red-ink)]">
              {targetFixMonth
                ? t("whatIf.shortfallSelected", [targetFixMonth])
                : t("whatIf.redMonthPrompt")}
            </span>
            <Button
              type="button"
              variant="primary"
              compact
              disabled={fixBusy}
              onClick={handleFixIt}
            >
              {fixBusy ? t("whatIf.findingFixes") : t("verdict.fixIt")}
            </Button>
          </div>
        </Card>
      )}

      {!activeResult && fixResult && (
        <div className="space-y-3">
          <FixTraceView
            result={fixResult}
            onPreviewFix={(fix) => void applyFix(fix)}
            appliedFix={appliedFix}
            applyBusy={applyBusy}
            applyError={applyError}
            onUndoFix={() => void undoFix()}
          />
          <div className="flex justify-end">
            <Button
              type="button"
              variant="secondary"
              compact
              onClick={() => setShowHardshipLetter(true)}
            >
              {t("verdict.draftRestructuringLetter")}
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
