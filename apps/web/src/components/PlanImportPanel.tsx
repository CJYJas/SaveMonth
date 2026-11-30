import { useState } from "react";
import type { Plan, Setup } from "@safemonth/core";
import {
  answerReaderQuestion,
  type CompletionProvenance,
  extractPlan,
  type MessagePart,
  type PlanDraft,
  type ReaderQuestion,
  type ReaderSession,
  type RoleRouting,
} from "@safemonth/ai";
import type { AppMode } from "../auth/AuthControls";
import {
  createSampleRouting,
  SAMPLE_PLAN_A_TEXT,
  SAMPLE_PLAN_B_TEXT,
} from "../sample/sampleFlow";
import { ConfirmPlanCard } from "./ConfirmPlanCard";

export const UPLOAD_PRIVACY_LINE =
  "We store your sign-in details. Plans and screenshots stay on your device; screenshots are sent to our AI provider to be read and are not saved by us.";

export const FALLBACK_UPLOAD_PRIVACY_LINE =
  "We store your sign-in details. Plans and screenshots stay on your device; screenshots and audio are sent only to ILMU (never OpenRouter fallback), and when fallback is enabled text queries may route to ILMU or OpenRouter and are not saved by us.";

interface PlanImportPanelProps {
  setup: Setup | null;
  existingPlans: readonly Plan[];
  routing: RoleRouting | null;
  mode: AppMode;
  fallbackEnabled?: boolean;
  nextPlanId: string;
  onPlanConfirmed: (plan: Plan) => void;
  onOpenManualForm: (reason: string) => void;
}

type ImportPhase =
  | { stage: "idle" }
  | { stage: "reading" }
  | { stage: "question"; question: ReaderQuestion; session: ReaderSession }
  | { stage: "confirm"; draft: PlanDraft; provenance?: CompletionProvenance };

function formatFailureReason(reason: string): string {
  switch (reason) {
    case "not_authenticated":
      return "Please sign in first to read plans with AI, or use the manual form below.";
    case "quota_exceeded":
      return "Daily AI call quota reached. You can continue adding plans with the manual form below.";
    case "provider_not_configured":
      return "Live AI provider is not configured on the server yet. Please use the manual form below.";
    case "capability_not_verified":
      return "Live AI model capability is not verified yet. Please use Sample mode or the manual form below.";
    case "parse_failed":
    case "too_many_missing_fields":
    case "arithmetic_failed_twice":
    case "too_many_questions":
      return "We could not verify all fields from that input safely. Please enter the plan manually below.";
    default:
      return "Could not extract the plan automatically. Please use the manual form below.";
  }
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
}: PlanImportPanelProps) {
  const [pastedText, setPastedText] = useState("");
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [answerText, setAnswerText] = useState("");
  const [phase, setPhase] = useState<ImportPhase>({ stage: "idle" });
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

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

  async function handleExtract(overrideText?: string) {
    setErrorBanner(null);
    const activeText = overrideText ?? pastedText;

    let activeRouting = routing;
    if (mode === "sample") {
      activeRouting = createSampleRouting(
        existingPlans.length === 0 ? "planA" : "planB",
      );
    } else if (!activeRouting) {
      setErrorBanner(
        "Live AI sign-in is unavailable right now. Switch to Sample mode or use the manual form below.",
      );
      return;
    }

    if (!setup) {
      setErrorBanner(
        "Apply your Monthly Setup first so extraction impact checks can evaluate your 12-month schedule.",
      );
      return;
    }
    if (!activeText.trim() && !imageUrl) {
      setErrorBanner("Upload a screenshot or paste plan text first.");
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

      if (result.status === "question") {
        setAnswerText("");
        setPhase({
          stage: "question",
          question: result.question,
          session: result.session,
        });
      } else if (result.status === "confirm") {
        setPhase({
          stage: "confirm",
          draft: result.draft,
          ...(result.provenance ? { provenance: result.provenance } : {}),
        });
      } else {
        const msg = formatFailureReason(result.reason);
        setErrorBanner(msg);
        setPhase({ stage: "idle" });
        onOpenManualForm(msg);
      }
    } catch (err) {
      const code = err instanceof Error ? err.message : "provider_failed";
      const msg = formatFailureReason(code);
      setErrorBanner(msg);
      setPhase({ stage: "idle" });
      onOpenManualForm(msg);
    }
  }

  function handleAnswerSubmit(value: string) {
    if (phase.stage !== "question") return;
    const next = answerReaderQuestion(phase.session, value);
    if (next.status === "question") {
      setAnswerText("");
      setPhase({
        stage: "question",
        question: next.question,
        session: next.session,
      });
    } else if (next.status === "confirm") {
      setPhase({
        stage: "confirm",
        draft: next.draft,
        ...(next.provenance ? { provenance: next.provenance } : {}),
      });
    } else {
      const msg = formatFailureReason(next.reason);
      setErrorBanner(msg);
      setPhase({ stage: "idle" });
      onOpenManualForm(msg);
    }
  }

  return (
    <section className="rounded-lg border border-slate-200 bg-white p-5 shadow-xs">
      <h2 className="text-lg font-semibold text-slate-900">
        Import Plan from Screenshot or Text
      </h2>
      <p className="mt-1 rounded-md bg-slate-100 px-3 py-2 text-xs text-slate-700">
        {fallbackEnabled ? FALLBACK_UPLOAD_PRIVACY_LINE : UPLOAD_PRIVACY_LINE}
      </p>

      {phase.stage === "confirm" ? (
        <div className="mt-4">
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
              onOpenManualForm("Switched to manual plan form.");
            }}
          />
        </div>
      ) : (
        <div className="mt-4 space-y-3">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="import-screenshot"
                className="block text-sm font-medium text-slate-700"
              >
                Plan Screenshot (optional)
              </label>
              <input
                id="import-screenshot"
                type="file"
                accept="image/*"
                onChange={handleFileChange}
                className="mt-1 block w-full text-xs text-slate-700"
              />
            </div>

            <div>
              <label
                htmlFor="import-text"
                className="block text-sm font-medium text-slate-700"
              >
                Or Paste Plan Details (EN / BM)
              </label>
              <textarea
                id="import-text"
                rows={2}
                value={pastedText}
                onChange={(e) => setPastedText(e.target.value)}
                placeholder="e.g. Atome Phone RM500 x 6 due 15 Dis 2026"
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-1.5 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
              />
            </div>
          </div>

          {phase.stage === "question" && (
            <div className="rounded-md border border-amber-300 bg-amber-50 p-4">
              <p className="text-sm font-medium text-amber-950">
                {phase.question.prompt}
              </p>
              {phase.question.candidates.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-2">
                  {phase.question.candidates.map((cand) => (
                    <button
                      key={cand}
                      type="button"
                      onClick={() => handleAnswerSubmit(cand)}
                      className="rounded border border-amber-400 bg-white px-2.5 py-1 text-xs font-medium text-amber-900 hover:bg-amber-100"
                    >
                      {cand}
                    </button>
                  ))}
                </div>
              )}
              <div className="mt-3 flex gap-2">
                <input
                  type="text"
                  value={answerText}
                  onChange={(e) => setAnswerText(e.target.value)}
                  placeholder="Or type the correct value"
                  className="flex-1 rounded border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900"
                />
                <button
                  type="button"
                  onClick={() => handleAnswerSubmit(answerText)}
                  className="rounded bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
                >
                  Submit Answer
                </button>
              </div>
            </div>
          )}

          {errorBanner && (
            <p className="rounded-md bg-red-50 px-3 py-2 text-xs text-red-700">
              {errorBanner}
            </p>
          )}

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={phase.stage === "reading"}
              onClick={() => void handleExtract()}
              className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
            >
              {phase.stage === "reading" ? "Reading Plan..." : "Read Plan with AI"}
            </button>
            {mode === "sample" && (
              <button
                type="button"
                disabled={phase.stage === "reading"}
                onClick={() => {
                  const sampleText =
                    existingPlans.length === 0
                      ? SAMPLE_PLAN_A_TEXT
                      : SAMPLE_PLAN_B_TEXT;
                  setPastedText(sampleText);
                  void handleExtract(sampleText);
                }}
                className="rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-50"
              >
                {existingPlans.length === 0
                  ? "Load Sample Plan A"
                  : "Load Sample Plan B"}
              </button>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
