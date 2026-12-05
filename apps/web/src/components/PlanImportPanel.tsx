import { useEffect, useRef, useState } from "react";
import type { Plan, Setup } from "@safemonth/core";
import {
  answerReaderQuestion,
  type CompletionProvenance,
  extractPlan,
  type ExtractPlanResult,
  hasExtractedCoreValues,
  type MessagePart,
  type PlanDraft,
  type ReaderQuestion,
  type ReaderSession,
  type RoleRouting,
} from "@safemonth/ai";
import type { AppMode } from "../auth/AuthControls";
import { createTranslator, type Translator, useT } from "../i18n";
import type { PlanImportDraftState } from "../storage/draftStore";
import {
  createSampleRouting,
  SAMPLE_PLAN_A_TEXT,
  SAMPLE_PLAN_B_TEXT,
} from "../sample/sampleFlow";
import { ConfirmPlanCard } from "./ConfirmPlanCard";
import { Button, Card, Mascot, Notice } from "./ui";
import { VoiceInputButton } from "./VoiceInputButton";

export const UPLOAD_PRIVACY_LINE =
  "We store your sign-in details. Plans and screenshots stay on your device; screenshots are sent to our AI provider to be read and are not saved by us.";

export const FALLBACK_UPLOAD_PRIVACY_LINE =
  "We store your sign-in details. Plans and screenshots stay on your device; screenshots and audio are sent only to ILMU (never OpenRouter fallback), and when fallback is enabled text queries may route to ILMU or OpenRouter and are not saved by us.";

export const PARTIAL_PREFILL_INFO_LINE =
  "Extracted available details — please complete the highlighted missing fields below";

interface PlanImportPanelProps {
  setup: Setup | null;
  existingPlans: readonly Plan[];
  routing: RoleRouting | null;
  mode: AppMode;
  fallbackEnabled?: boolean;
  nextPlanId: string;
  onPlanConfirmed: (plan: Plan) => void;
  onOpenManualForm: (reason: string) => void;
  onPrefillManualForm?: (draft: PlanDraft, notice: string) => void;
  initialDraft?: PlanImportDraftState | undefined;
  onDraftChange?: ((draft: PlanImportDraftState) => void) | undefined;
  onTranscribeAudio?: (audio: Blob) => Promise<{
    text: string;
    provenance?: CompletionProvenance;
  }>;
}

type ImportPhase =
  | { stage: "idle" }
  | { stage: "reading" }
  | { stage: "question"; question: ReaderQuestion; session: ReaderSession }
  | { stage: "confirm"; draft: PlanDraft; provenance?: CompletionProvenance };

function formatFailureReasonKey(reason: string):
  | "planImport.errNotAuth"
  | "planImport.errQuota"
  | "planImport.errNotConfigured"
  | "planImport.errCapNotVerified"
  | "planImport.errParseUnsafe"
  | "planImport.errGeneric" {
  switch (reason) {
    case "not_authenticated":
      return "planImport.errNotAuth";
    case "quota_exceeded":
      return "planImport.errQuota";
    case "provider_not_configured":
      return "planImport.errNotConfigured";
    case "capability_not_verified":
      return "planImport.errCapNotVerified";
    case "parse_failed":
    case "too_many_missing_fields":
    case "arithmetic_failed_twice":
    case "too_many_questions":
      return "planImport.errParseUnsafe";
    default:
      return "planImport.errGeneric";
  }
}

export type PlanImportOutcomeAction =
  | { kind: "confirm"; draft: PlanDraft; provenance?: CompletionProvenance }
  | { kind: "question"; question: ReaderQuestion; session: ReaderSession }
  | { kind: "prefill"; draft: PlanDraft; notice: string }
  | { kind: "error"; message: string };

export function resolveImportOutcome(
  result: ExtractPlanResult,
  translate?: Translator,
): PlanImportOutcomeAction {
  if (result.status === "confirm") {
    return {
      kind: "confirm",
      draft: result.draft,
      ...(result.provenance ? { provenance: result.provenance } : {}),
    };
  }
  const prefillNotice = translate
    ? translate("planImport.partialPrefillNotice")
    : PARTIAL_PREFILL_INFO_LINE;
  if (result.status === "question") {
    if (
      result.question.candidates.length === 0 &&
      hasExtractedCoreValues(result.session.draft.values)
    ) {
      return {
        kind: "prefill",
        draft: result.session.draft,
        notice: prefillNotice,
      };
    }
    return {
      kind: "question",
      question: result.question,
      session: result.session,
    };
  }
  if (result.partialDraft && hasExtractedCoreValues(result.partialDraft.values)) {
    return {
      kind: "prefill",
      draft: result.partialDraft,
      notice: prefillNotice,
    };
  }
  const errKey = formatFailureReasonKey(result.reason);
  const activeTranslate = translate ?? createTranslator("en");
  return { kind: "error", message: activeTranslate(errKey) };
}

export function PlanImportPanel({
  setup,
  existingPlans,
  routing,
  mode,
  fallbackEnabled = false,
  nextPlanId,
  onPlanConfirmed,
  onOpenManualForm,
  onPrefillManualForm,
  initialDraft,
  onDraftChange,
  onTranscribeAudio,
}: PlanImportPanelProps) {
  const t = useT();
  const [pastedText, setPastedText] = useState(initialDraft?.pastedText ?? "");
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [answerText, setAnswerText] = useState(initialDraft?.answerText ?? "");
  const [phase, setPhase] = useState<ImportPhase>(
    () => initialDraft?.phase ?? { stage: "idle" },
  );

  const onDraftChangeRef = useRef(onDraftChange);
  onDraftChangeRef.current = onDraftChange;
  useEffect(() => {
    const persistPhase =
      phase.stage === "question"
        ? { stage: "question" as const, question: phase.question, session: phase.session }
        : phase.stage === "confirm"
          ? { stage: "confirm" as const, draft: phase.draft }
          : undefined;
    onDraftChangeRef.current?.({
      pastedText,
      answerText,
      ...(persistPhase ? { phase: persistPhase } : {}),
    });
  }, [pastedText, answerText, phase]);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [infoBanner, setInfoBanner] = useState<string | null>(null);

  function handleFileChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) {
      setImageUrl(null);
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setImageUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  }

  function applyOutcome(action: PlanImportOutcomeAction) {
    if (action.kind === "question") {
      setAnswerText("");
      setPhase({
        stage: "question",
        question: action.question,
        session: action.session,
      });
    } else if (action.kind === "confirm") {
      setPhase({
        stage: "confirm",
        draft: action.draft,
        ...(action.provenance ? { provenance: action.provenance } : {}),
      });
    } else if (action.kind === "prefill") {
      setErrorBanner(null);
      setInfoBanner(action.notice);
      setPhase({ stage: "idle" });
      if (onPrefillManualForm) {
        onPrefillManualForm(action.draft, action.notice);
      } else {
        onOpenManualForm(action.notice);
      }
    } else {
      setErrorBanner(action.message);
      setPhase({ stage: "idle" });
      onOpenManualForm(action.message);
    }
  }

  async function handleExtract(overrideText?: string) {
    setErrorBanner(null);
    setInfoBanner(null);
    const activeText = overrideText ?? pastedText;

    let activeRouting = routing;
    if (mode === "sample") {
      activeRouting = createSampleRouting(
        existingPlans.length === 0 ? "planA" : "planB",
      );
    } else if (!activeRouting) {
      setErrorBanner(t("planImport.errLiveUnavailable"));
      return;
    }

    if (!setup) {
      setErrorBanner(t("planImport.errApplySetup"));
      return;
    }
    if (!activeText.trim() && !imageUrl) {
      setErrorBanner(t("planImport.errUploadOrPaste"));
      return;
    }

    const parts: MessagePart[] = [];
    if (activeText.trim()) {
      parts.push({ type: "text", text: activeText.trim() });
    }
    if (imageUrl) {
      parts.push({ type: "image_url", imageUrl });
    }

    setPhase({ stage: "reading" });
    try {
      const result = await extractPlan({
        input: parts.length === 1 && parts[0]?.type === "text" ? parts[0].text : parts,
        setup,
        existingPlans,
        routing: activeRouting,
      });

      applyOutcome(resolveImportOutcome(result, t));
    } catch (err) {
      const code = err instanceof Error ? err.message : "provider_failed";
      const msg = t(formatFailureReasonKey(code));
      setErrorBanner(msg);
      setPhase({ stage: "idle" });
      onOpenManualForm(msg);
    }
  }

  function handleAnswerSubmit(value: string) {
    if (phase.stage !== "question") return;
    applyOutcome(resolveImportOutcome(answerReaderQuestion(phase.session, value), t));
  }

  return (
    <Card className="space-y-4">
      <div>
        <h2 className="text-lg font-bold text-[var(--sm-ink)]">
          {t("planImport.title")}
        </h2>
        <Notice tone="privacy" className="mt-2">
          {fallbackEnabled
            ? t("planImport.fallbackPrivacyLine")
            : t("sensitive.privacyLine")}
        </Notice>
      </div>

      {phase.stage === "confirm" ? (
        <ConfirmPlanCard
          draft={phase.draft}
          {...(phase.provenance ? { provenance: phase.provenance } : {})}
          originalText={pastedText}
          originalImageUrl={imageUrl}
          nextId={nextPlanId}
          onConfirm={(plan) => {
            onPlanConfirmed(plan);
            setPhase({ stage: "idle" });
            setPastedText("");
            setImageUrl(null);
          }}
          onCancelToManual={() => {
            setPhase({ stage: "idle" });
            onOpenManualForm(t("plansView.switchedToManual"));
          }}
        />
      ) : (
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="import-screenshot"
                className="block text-sm font-semibold text-[var(--sm-ink)]"
              >
                {t("planImport.screenshotLabel")}
              </label>
              <input
                id="import-screenshot"
                type="file"
                accept="image/*"
                onChange={handleFileChange}
                className="sm-input mt-1.5 block w-full cursor-pointer py-2 text-xs file:mr-3 file:rounded-lg file:border-0 file:bg-[var(--sm-accent-soft)] file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-[var(--sm-accent-soft-ink)]"
              />
            </div>

            <div>
              <label
                htmlFor="import-text"
                className="block text-sm font-semibold text-[var(--sm-ink)]"
              >
                {t("planImport.pasteLabel")}
              </label>
              <textarea
                id="import-text"
                rows={2}
                value={pastedText}
                onChange={(e) => setPastedText(e.target.value)}
                placeholder={t("planImport.pastePlaceholder")}
                className="sm-input mt-1.5 w-full resize-y text-sm"
              />
            </div>
          </div>

          {phase.stage === "reading" && (
            <div className="flex items-center gap-3 rounded-2xl border border-[var(--sm-border)] bg-[var(--sm-surface-soft)] px-4 py-3">
              <Mascot mood="thinking" size={40} />
              <div className="flex-1 space-y-1.5">
                <p className="text-xs font-semibold text-[var(--sm-ink)]">
                  {t("planImport.readingDetails")}
                </p>
                <div className="sm-skeleton h-2.5 w-48 rounded-full" />
              </div>
            </div>
          )}

          {phase.stage === "question" && (
            <Card tone="warning" padding="sm" className="space-y-3">
              <p className="text-sm font-semibold text-[var(--sm-ink)]">
                {phase.question.prompt}
              </p>
              {phase.question.candidates.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {phase.question.candidates.map((cand) => (
                    <Button
                      key={cand}
                      type="button"
                      variant="secondary"
                      compact
                      onClick={() => handleAnswerSubmit(cand)}
                    >
                      {cand}
                    </Button>
                  ))}
                </div>
              )}
              <div className="flex flex-wrap gap-2">
                <input
                  type="text"
                  value={answerText}
                  onChange={(e) => setAnswerText(e.target.value)}
                  placeholder={t("planImport.typeValuePlaceholder")}
                  className="sm-input min-w-0 flex-1 basis-48"
                />
                <Button
                  type="button"
                  variant="primary"
                  compact
                  onClick={() => handleAnswerSubmit(answerText)}
                >
                  {t("planImport.submitAnswer")}
                </Button>
              </div>
            </Card>
          )}

          {infoBanner && <Notice tone="info">{infoBanner}</Notice>}

          {errorBanner && <Notice tone="error">{errorBanner}</Notice>}

          <div className="flex flex-wrap items-center gap-2.5">
            <Button
              type="button"
              variant="primary"
              disabled={phase.stage === "reading"}
              onClick={() => void handleExtract()}
            >
              {phase.stage === "reading"
                ? t("planImport.readingBtn")
                : t("planImport.readWithAiBtn")}
            </Button>
            <VoiceInputButton
              disabled={phase.stage === "reading"}
              onTranscript={(transcript) =>
                setPastedText((prev) =>
                  prev.trim() ? `${prev.trim()} ${transcript}` : transcript,
                )
              }
              {...(mode === "live" && onTranscribeAudio ? { onTranscribeAudio } : {})}
            />
            {mode === "sample" && (
              <Button
                type="button"
                variant="soft"
                disabled={phase.stage === "reading"}
                onClick={() => {
                  const sampleText =
                    existingPlans.length === 0
                      ? SAMPLE_PLAN_A_TEXT
                      : SAMPLE_PLAN_B_TEXT;
                  setPastedText(sampleText);
                  void handleExtract(sampleText);
                }}
              >
                {existingPlans.length === 0
                  ? t("planImport.loadSampleA")
                  : t("planImport.loadSampleB")}
              </Button>
            )}
          </div>
        </div>
      )}
    </Card>
  );
}
