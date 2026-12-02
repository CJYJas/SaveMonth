import { useEffect, useMemo, useRef, useState } from "react";
import {
  buildBriefing,
  buildSchedule,
  type Plan,
  type ProactiveBriefing,
  type Schedule,
  type Setup,
  type YearMonth,
} from "@safemonth/core";
import {
  answerBatchReaderQuestion,
  answerIntentQuestion,
  type BatchScreenshotItem,
  batchScreenshotsToPreviewPlans,
  type CompletionProvenance,
  confirmBatchStartMonth,
  draftBriefingNote,
  estimateBatchVisionCalls,
  extractPlanBatch,
  type FixRedMonthResult,
  flagBatchDuplicates,
  getNextBatchQuestion,
  intentToPlanDraft,
  intentToPurchase,
  MAX_MULTI_SCREENSHOTS,
  type MessagePart,
  nextIntentQuestion,
  type ParsedIntent,
  parseIntent,
  parseIntents,
  plansToPreviewPlans,
  type RoleRouting,
  runFixRedMonthAgent,
  type ScreenshotInputItem,
  type VerifiedFix,
} from "@safemonth/ai";
import type { AppMode } from "../../auth/AuthControls";
import { formatSenInput, formatSenToRM } from "../../format";
import { parseSetupForm, type SetupFormFields } from "../../manualForm";
import {
  createSampleBatchIntentRouting,
  createSampleIntentRouting,
  createSampleMultiScreenshotRouting,
  createSampleRouting,
  SAMPLE_SCREENSHOT_ITEMS,
} from "../../sample/sampleFlow";
import { UI_STRINGS } from "../../strings";
import { BatchPlanCards } from "../BatchPlanCards";
import { BriefingCard } from "../BriefingCard";
import { ConfirmPlanCard } from "../ConfirmPlanCard";
import { HardshipLetterCard } from "../FeesAndDrafterPanel";
import { MultiScreenshotCards } from "../MultiScreenshotCards";
import { nextPlanId } from "../PlanForm";
import { VerdictResultPanel } from "../VerdictResultPanel";
import { VoiceInputButton, type VoiceInputStage } from "../VoiceInputButton";
import { Button, Card, Mascot, Notice } from "../ui";

export interface HomeViewProps {
  setup: Setup | null;
  plans: readonly Plan[];
  schedule: Schedule | null;
  probabilities?: Readonly<Record<YearMonth, number>> | null;
  simulating?: boolean;
  mode: AppMode;
  routing: RoleRouting | null;
  onApplySetup: (setup: Setup) => void;
  onPlanSaved: (plan: Plan) => void;
  onPlansBatchSaved?: (plans: Plan[]) => void;
  onOpenBehind: () => void;
  onNavigateOverview: () => void;
  briefingDismissed?: boolean;
  onDismissBriefing?: () => void;
  onLoadSampleFixture?: () => void;
  onTranscribeAudio?: (audio: Blob) => Promise<{
    text: string;
    provenance?: CompletionProvenance;
  }>;
}

const SAMPLE_PROMPTS: readonly string[] = [
  "I want to buy a 4000 ringgit laptop with monthly instalments for 1 year",
  "Saya nak beli phone RM2,500 bayar 6 bulan",
  "My phone plan is 600 a month for 4 more months starting December",
  "I want a laptop",
  UI_STRINGS.batch.samplePrompt,
];

function isLikelyBatchInput(text: string): boolean {
  const moneyMatches = text.match(/\brm\s*\d/gi)?.length ?? 0;
  if (moneyMatches >= 2) return true;
  const termMatches =
    text.match(/\d+\s*(?:months?|mos?|bulan|bln)\b/gi)?.length ?? 0;
  if (termMatches >= 2) return true;
  const clauses = text
    .split(/,|;|\band\b|\bdan\b/i)
    .map((s) => s.trim())
    .filter(Boolean);
  return clauses.length >= 2 && clauses.filter((c) => /\d/.test(c)).length >= 2;
}

type HomeStage = "idle" | "reading" | "checking";

function setupToFormFields(setup: Setup | null): SetupFormFields {
  if (!setup) {
    return {
      income: "4000",
      fixedCosts: "2500",
      buffer: "500",
      startMonth: "2026-12",
    };
  }
  return {
    income: formatSenInput(setup.incomeSen),
    fixedCosts: formatSenInput(setup.fixedCostsSen),
    buffer: formatSenInput(setup.bufferSen),
    startMonth: setup.startMonth,
  };
}

function buildBaselineVerdict(
  schedule: Schedule | null,
  hasPreviewPurchase: boolean,
): string {
  if (!schedule) {
    return "Set your Monthly Income, Fixed Costs, and Buffer above to preview your 12-month cash flow.";
  }
  const redMonths = schedule.months.filter((m) => m.status === "red");
  const amberMonths = schedule.months.filter((m) => m.status === "amber");
  if (redMonths.length > 0) {
    const firstRed = redMonths[0]!;
    return hasPreviewPurchase
      ? `This purchase pushes ${redMonths.length} month${redMonths.length > 1 ? "s" : ""} into shortfall — earliest is ${firstRed.month} at ${formatSenToRM(firstRed.netSen)}.`
      : `${redMonths.length} month${redMonths.length > 1 ? "s" : ""} currently fall below your buffer — earliest shortfall is ${firstRed.month} (${formatSenToRM(firstRed.netSen)}).`;
  }
  if (amberMonths.length > 0) {
    return hasPreviewPurchase
      ? `Fits without a red month, with ${amberMonths.length} tight amber month${amberMonths.length > 1 ? "s" : ""}.`
      : `No red months right now; ${amberMonths.length} month${amberMonths.length > 1 ? "s" : ""} are tight (above zero, below buffer).`;
  }
  return hasPreviewPurchase
    ? "Safe impact: all 12 months remain green above your target buffer."
    : "Healthy baseline: all 12 months stay green above your target buffer.";
}

/**
 * Primary "Add & check" Home workspace (`/app` & `/`):
 * compact inline budget strip, unified voice/text/screenshot intake, live draft + chips,
 * and live 12-month strip (verdict-first on mobile, side-by-side on desktop).
 */
export function HomeView({
  setup,
  plans,
  schedule,
  probabilities = null,
  mode,
  routing,
  onApplySetup,
  onPlanSaved,
  onPlansBatchSaved,
  onOpenBehind,
  onNavigateOverview,
  briefingDismissed: controlledDismissed,
  onDismissBriefing,
  onLoadSampleFixture,
  onTranscribeAudio,
}: HomeViewProps) {
  // Compact inline budget editor state
  const [editingBudget, setEditingBudget] = useState(false);
  const [budgetFields, setBudgetFields] = useState<SetupFormFields>(() =>
    setupToFormFields(setup),
  );
  const [budgetError, setBudgetError] = useState<string | null>(null);

  // Unified input state
  const [inputText, setInputText] = useState("");
  const [queuedImages, setQueuedImages] = useState<ScreenshotInputItem[]>([]);
  const [queuedTruncatedCount, setQueuedTruncatedCount] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [stage, setStage] = useState<HomeStage>("idle");
  const [asrStage, setAsrStage] = useState<VoiceInputStage>("idle");
  const [inputError, setInputError] = useState<string | null>(null);

  // Parsed intent, voice batch, & multi-screenshot draft state
  const [intent, setIntent] = useState<ParsedIntent | null>(null);
  const [batchPlans, setBatchPlans] = useState<ParsedIntent[]>([]);
  const [batchTruncatedCount, setBatchTruncatedCount] = useState(0);
  const [screenshotBatchItems, setScreenshotBatchItems] = useState<
    BatchScreenshotItem[]
  >([]);
  const [screenshotTruncatedCount, setScreenshotTruncatedCount] = useState(0);
  const [separatedPurchaseNotice, setSeparatedPurchaseNotice] = useState<
    string | null
  >(null);
  const [asrProvenance, setAsrProvenance] = useState<
    CompletionProvenance | undefined
  >(undefined);
  const [customChipAnswer, setCustomChipAnswer] = useState("");
  const [confirmedSavedNotice, setConfirmedSavedNotice] = useState<string | null>(
    null,
  );
  const [homeFixResult, setHomeFixResult] = useState<FixRedMonthResult | null>(
    null,
  );
  const [homeFixPreview, setHomeFixPreview] = useState<VerifiedFix | null>(null);
  const [homeFixBusy, setHomeFixBusy] = useState(false);
  const [showHardshipLetter, setShowHardshipLetter] = useState(false);

  // Proactive Briefing state (session dismissible; recomputed whenever setup/plans change)
  const [localBriefingDismissed, setLocalBriefingDismissed] = useState(false);
  const briefingDismissed = controlledDismissed ?? localBriefingDismissed;
  function handleDismissBriefing() {
    if (onDismissBriefing) {
      onDismissBriefing();
    } else {
      setLocalBriefingDismissed(true);
    }
  }
  const [briefingNote, setBriefingNote] = useState<{
    text: string;
    provenance?: CompletionProvenance;
  } | null>(null);
  const intentInputRef = useRef<HTMLInputElement | null>(null);

  const briefing = useMemo(
    () => (setup ? buildBriefing(setup, plans) : null),
    [setup, plans],
  );

  const plansSignature = useMemo(
    () =>
      JSON.stringify({
        setup,
        plans: plans.map((p) => [
          p.id,
          p.monthlyAmountSen,
          p.remainingInstalments,
          p.firstDueMonth,
        ]),
      }),
    [setup, plans],
  );

  useEffect(() => {
    setBriefingNote(null);
    if (
      !setup ||
      !briefing ||
      briefing.status === "empty" ||
      mode !== "live" ||
      !routing
    ) {
      return;
    }
    let cancelled = false;
    void draftBriefingNote({ setup, plans, briefing, routing }).then((res) => {
      if (cancelled) return;
      if (!res.usedFallbackTemplate) {
        setBriefingNote({
          text: res.text,
          ...(res.provenance ? { provenance: res.provenance } : {}),
        });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [plansSignature, mode, routing]);

  function handleBriefingAction(status: ProactiveBriefing["status"]) {
    if (status === "shortfall") {
      void handleFixIt();
      return;
    }
    if (status === "tight") {
      onNavigateOverview();
      return;
    }
    intentInputRef.current?.focus();
  }

  function openBudgetEditor() {
    setBudgetFields(setupToFormFields(setup));
    setBudgetError(null);
    setEditingBudget(true);
  }

  function handleSaveBudget(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const res = parseSetupForm(budgetFields);
    if (!res.ok) {
      const firstErr =
        res.errors.income ??
        res.errors.fixedCosts ??
        res.errors.buffer ??
        res.errors.startMonth ??
        "Check budget values.";
      setBudgetError(firstErr);
      return;
    }
    setBudgetError(null);
    setEditingBudget(false);
    onApplySetup(res.value);
  }

  function handleScreenshotFiles(fileList: FileList | null | undefined) {
    if (!fileList || fileList.length === 0) return;
    const imageFiles = Array.from(fileList).filter((f) =>
      f.type.startsWith("image/"),
    );
    if (imageFiles.length === 0) return;

    void Promise.all(
      imageFiles.map(
        (file, idx) =>
          new Promise<ScreenshotInputItem | null>((resolve) => {
            const reader = new FileReader();
            reader.onload = () => {
              if (typeof reader.result === "string") {
                resolve({
                  id: `shot-${Date.now()}-${idx}`,
                  label: file.name || `Screenshot ${idx + 1}`,
                  imageUrl: reader.result,
                });
              } else {
                resolve(null);
              }
            };
            reader.onerror = () => resolve(null);
            reader.readAsDataURL(file);
          }),
      ),
    ).then((loaded) => {
      const valid = loaded.filter(
        (item): item is ScreenshotInputItem => item !== null,
      );
      if (valid.length === 0) return;
      setQueuedImages((prev) => {
        const merged = [...prev, ...valid];
        const excess = Math.max(0, merged.length - MAX_MULTI_SCREENSHOTS);
        setQueuedTruncatedCount(excess);
        return merged.slice(0, MAX_MULTI_SCREENSHOTS);
      });
    });
  }

  async function runScreenshotBatch(
    images: readonly ScreenshotInputItem[],
    overflowCount = 0,
  ) {
    setInputError(null);
    setConfirmedSavedNotice(null);
    if (images.length === 0) return;

    const activeSetup = setup ?? {
      startMonth: "2026-12",
      incomeSen: 400000,
      fixedCostsSen: 250000,
      bufferSen: 50000,
    };
    const activeRouting =
      mode === "sample" ? createSampleMultiScreenshotRouting() : routing;
    if (!activeRouting) {
      setInputError(
        "Live AI is unavailable right now. Switch to Sample mode or sign in.",
      );
      return;
    }

    const truncated =
      overflowCount + Math.max(0, images.length - MAX_MULTI_SCREENSHOTS);
    const capped = images.slice(0, MAX_MULTI_SCREENSHOTS);

    setBatchPlans([]);
    setBatchTruncatedCount(0);
    setSeparatedPurchaseNotice(null);
    setIntent(null);
    setHomeFixResult(null);
    setHomeFixPreview(null);
    setShowHardshipLetter(false);
    setScreenshotTruncatedCount(truncated);
    setScreenshotBatchItems(
      capped.map((img) => ({
        id: img.id,
        label: img.label,
        imageUrl: img.imageUrl,
        status: "reading",
      })),
    );

    setStage("reading");
    try {
      const result = await extractPlanBatch({
        images: capped,
        setup: activeSetup,
        existingPlans: plans,
        routing: activeRouting,
        onItemUpdate: (_item, all) => {
          setScreenshotBatchItems([...all]);
        },
      });
      setStage("checking");
      setScreenshotBatchItems(result.items);
      setQueuedImages([]);
      setQueuedTruncatedCount(0);
    } catch {
      setInputError("Could not read screenshots right now. Please retry.");
    } finally {
      setStage("idle");
    }
  }

  async function runParse(overrideText?: string) {
    setInputError(null);
    setConfirmedSavedNotice(null);
    const activeText = overrideText ?? inputText;
    if (!activeText.trim() && queuedImages.length === 0) {
      setInputError("Speak, type a plan/purchase, or drop screenshots first.");
      return;
    }

    if (queuedImages.length > 0 && (queuedImages.length > 1 || !activeText.trim())) {
      await runScreenshotBatch(queuedImages, queuedTruncatedCount);
      return;
    }

    const firstImage = queuedImages[0]?.imageUrl ?? null;
    const activeSetup = setup ?? {
      startMonth: "2026-12",
      incomeSen: 400000,
      fixedCostsSen: 250000,
      bufferSen: 50000,
    };

    const batchMode = !firstImage && isLikelyBatchInput(activeText);
    const activeRouting =
      mode === "sample"
        ? batchMode
          ? createSampleBatchIntentRouting(activeText)
          : createSampleIntentRouting(activeText, Boolean(firstImage))
        : routing;
    if (!activeRouting) {
      setInputError(
        "Live AI is unavailable right now. Switch to Sample mode or sign in.",
      );
      return;
    }

    const parts: MessagePart[] = [];
    if (activeText.trim()) {
      parts.push({ type: "text", text: activeText.trim() });
    }
    if (firstImage) {
      parts.push({ type: "image_url", imageUrl: firstImage });
    }

    setStage("reading");
    try {
      if (batchMode) {
        const res = await parseIntents({
          input: activeText.trim(),
          setup: activeSetup,
          existingPlans: plans,
          routing: activeRouting,
        });
        setStage("checking");
        setHomeFixResult(null);
        setHomeFixPreview(null);
        setShowHardshipLetter(false);
        setCustomChipAnswer("");
        setScreenshotBatchItems([]);
        setScreenshotTruncatedCount(0);

        if (res.plans.length === 0 && res.purchases.length === 0) {
          setBatchPlans([]);
          setBatchTruncatedCount(0);
          setSeparatedPurchaseNotice(null);
          setIntent(null);
          setInputError(UI_STRINGS.batch.emptyBatch);
        } else {
          setBatchPlans(res.plans);
          setBatchTruncatedCount(res.truncatedCount);
          const firstPurchase = res.purchases[0] ?? null;
          setIntent(firstPurchase);
          setSeparatedPurchaseNotice(
            res.plans.length > 0 && firstPurchase
              ? UI_STRINGS.batch.separatedPurchaseNotice(
                  firstPurchase.fields.name.value ?? "",
                )
              : null,
          );
        }
        return;
      }

      const parsed = await parseIntent({
        input:
          parts.length === 1 && parts[0]?.type === "text" ? parts[0].text : parts,
        setup: activeSetup,
        existingPlans: plans,
        routing: activeRouting,
      });
      setStage("checking");
      setBatchPlans([]);
      setBatchTruncatedCount(0);
      setSeparatedPurchaseNotice(null);
      setScreenshotBatchItems([]);
      setScreenshotTruncatedCount(0);
      setIntent(parsed);
      setHomeFixResult(null);
      setHomeFixPreview(null);
      setShowHardshipLetter(false);
      setCustomChipAnswer("");
    } catch {
      setInputError("Could not parse that input. Try editing fields below.");
    } finally {
      setStage("idle");
    }
  }

  async function handleFixIt() {
    if (!setup) return;
    const activeRouting = mode === "sample" ? createSampleRouting("fix") : routing;
    if (!activeRouting) {
      setInputError("Switch to Sample mode or sign in for Live mode to run Fix it.");
      return;
    }
    setHomeFixBusy(true);
    setInputError(null);
    try {
      const fixPurchase = intent ? intentToPurchase(intent) : null;
      const res = await runFixRedMonthAgent({
        setup,
        plans,
        ...(fixPurchase ? { purchase: fixPurchase } : {}),
        routing: activeRouting,
      });
      setHomeFixResult(res);
      setHomeFixPreview(null);
    } catch {
      setInputError("Could not check fixes right now. Your schedule is unchanged.");
    } finally {
      setHomeFixBusy(false);
    }
  }

  function handleSubmitBar(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void runParse();
  }

  function handleTapChip(field: string, value: string) {
    if (!intent) return;
    const effectiveSetup = setup ?? {
      startMonth: "2026-12",
      incomeSen: 400000,
      fixedCostsSen: 250000,
      bufferSen: 50000,
    };
    const updated = answerIntentQuestion(intent, field, value, effectiveSetup);
    setIntent(updated);
    setCustomChipAnswer("");
  }

  const previewPurchase = intent ? intentToPurchase(intent) : null;
  const activeSetup = setup;
  const batchPreviewPlans = useMemo(
    () => plansToPreviewPlans(batchPlans, "batch-preview"),
    [batchPlans],
  );
  const screenshotPreviewPlans = useMemo(
    () => batchScreenshotsToPreviewPlans(screenshotBatchItems, "shot-preview"),
    [screenshotBatchItems],
  );
  const activeScreenshotQuestion = useMemo(
    () => getNextBatchQuestion(screenshotBatchItems),
    [screenshotBatchItems],
  );
  const effectivePlansForPreview = useMemo(
    () =>
      batchPreviewPlans.length > 0 || screenshotPreviewPlans.length > 0
        ? [...plans, ...batchPreviewPlans, ...screenshotPreviewPlans]
        : plans,
    [plans, batchPreviewPlans, screenshotPreviewPlans],
  );
  const baselineSchedule = activeSetup ? buildSchedule(activeSetup, plans) : null;
  const livePreviewSchedule =
    homeFixPreview?.schedule ??
    (activeSetup &&
    (previewPurchase ||
      batchPreviewPlans.length > 0 ||
      screenshotPreviewPlans.length > 0)
      ? buildSchedule(
          activeSetup,
          effectivePlansForPreview,
          previewPurchase ?? undefined,
        )
      : schedule);

  const activeQuestion =
    intent && activeSetup
      ? nextIntentQuestion(intent, activeSetup, plans)
      : intent
        ? nextIntentQuestion(
            intent,
            {
              startMonth: "2026-12",
              incomeSen: 400000,
              fixedCostsSen: 250000,
              bufferSen: 50000,
            },
            plans,
          )
        : null;

  return (
    <div className="space-y-5">
      {/* Header row with Missed a payment? secondary entry */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-extrabold tracking-tight text-[var(--sm-ink)] sm:text-2xl">
            Add &amp; check
          </h1>
          <p className="text-xs text-[var(--sm-ink-muted)] sm:text-sm">
            Speak, type, or drop a screenshot — SafeMonth checks your 12-month cash flow immediately.
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenBehind}
          className="min-h-[36px] rounded-lg px-2 py-1 text-xs font-semibold text-[var(--accent-primary)] underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]"
        >
          Missed a payment?
        </button>
      </div>

      {/* Stage 1 Proactive Briefing (dismissible for session; recomputed on plan changes) */}
      {briefing && !briefingDismissed && (
        <BriefingCard
          briefing={briefing}
          mode={mode}
          narrativeText={briefingNote?.text ?? null}
          {...(briefingNote?.provenance
            ? { narrativeProvenance: briefingNote.provenance }
            : {})}
          onAction={handleBriefingAction}
          onDismiss={handleDismissBriefing}
        />
      )}

      {/* Compact inline budget strip synced with Settings */}
      <Card padding="sm" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs sm:text-sm">
            <span>
              <span className="font-medium text-[var(--sm-ink-muted)]">
                Monthly Income:{" "}
              </span>
              <strong className="sm-num text-[var(--sm-ink)]">
                {setup ? formatSenToRM(setup.incomeSen) : "Not set"}
              </strong>
            </span>
            <span>
              <span className="font-medium text-[var(--sm-ink-muted)]">
                Fixed Costs:{" "}
              </span>
              <strong className="sm-num text-[var(--sm-ink)]">
                {setup ? formatSenToRM(setup.fixedCostsSen) : "Not set"}
              </strong>
            </span>
            <span>
              <span className="font-medium text-[var(--sm-ink-muted)]">
                Buffer:{" "}
              </span>
              <strong className="sm-num text-[var(--sm-ink)]">
                {setup ? formatSenToRM(setup.bufferSen) : "Not set"}
              </strong>
            </span>
            {setup && (
              <span className="text-xs text-[var(--sm-ink-subtle)]">
                Start {setup.startMonth}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!setup && mode === "sample" && onLoadSampleFixture && (
              <Button
                type="button"
                variant="primary"
                compact
                onClick={onLoadSampleFixture}
              >
                Load Sample Fixture F
              </Button>
            )}
            <Button
              type="button"
              variant="secondary"
              compact
              onClick={() =>
                editingBudget ? setEditingBudget(false) : openBudgetEditor()
              }
            >
              {editingBudget ? "Close" : "Edit budget"}
            </Button>
          </div>
        </div>

        {editingBudget && (
          <form
            onSubmit={handleSaveBudget}
            className="grid grid-cols-1 gap-2.5 border-t border-[var(--sm-border)] pt-3 sm:grid-cols-5"
          >
            <div>
              <label
                htmlFor="inline-income"
                className="block text-[11px] font-semibold text-[var(--sm-ink-muted)]"
              >
                Monthly Income (RM)
              </label>
              <input
                id="inline-income"
                type="text"
                value={budgetFields.income}
                onChange={(e) =>
                  setBudgetFields((p) => ({ ...p, income: e.target.value }))
                }
                className="sm-input mt-1 w-full text-xs"
              />
            </div>
            <div>
              <label
                htmlFor="inline-fixed"
                className="block text-[11px] font-semibold text-[var(--sm-ink-muted)]"
              >
                Fixed Costs (RM)
              </label>
              <input
                id="inline-fixed"
                type="text"
                value={budgetFields.fixedCosts}
                onChange={(e) =>
                  setBudgetFields((p) => ({ ...p, fixedCosts: e.target.value }))
                }
                className="sm-input mt-1 w-full text-xs"
              />
            </div>
            <div>
              <label
                htmlFor="inline-buffer"
                className="block text-[11px] font-semibold text-[var(--sm-ink-muted)]"
              >
                Buffer (RM)
              </label>
              <input
                id="inline-buffer"
                type="text"
                value={budgetFields.buffer}
                onChange={(e) =>
                  setBudgetFields((p) => ({ ...p, buffer: e.target.value }))
                }
                className="sm-input mt-1 w-full text-xs"
              />
            </div>
            <div>
              <label
                htmlFor="inline-start"
                className="block text-[11px] font-semibold text-[var(--sm-ink-muted)]"
              >
                Start Month
              </label>
              <input
                id="inline-start"
                type="text"
                value={budgetFields.startMonth}
                onChange={(e) =>
                  setBudgetFields((p) => ({ ...p, startMonth: e.target.value }))
                }
                className="sm-input mt-1 w-full text-xs"
              />
            </div>
            <div className="flex items-end">
              <Button type="submit" variant="primary" compact className="w-full">
                Save Budget
              </Button>
            </div>
            {budgetError && (
              <p className="col-span-full text-xs font-medium text-[var(--sm-red-ink)]">
                {budgetError}
              </p>
            )}
          </form>
        )}
      </Card>

      {/* Unified Input Bar: Voice (ASR) + Text + Screenshot Drop */}
      <Card
        padding="sm"
        className={`space-y-3 transition-colors ${
          isDragging ? "border-[var(--accent-primary)] bg-[var(--sm-accent-soft)]/30" : ""
        }`}
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragging(false);
          handleScreenshotFiles(e.dataTransfer.files);
        }}
      >
        <form onSubmit={handleSubmitBar} className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="home-intent-input" className="sr-only">
              Speak, type a purchase or instalment plan, or drop a screenshot
            </label>
            <input
              ref={intentInputRef}
              id="home-intent-input"
              type="text"
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              placeholder="Speak, type (e.g. 4000 ringgit laptop for 1 year), or drop screenshots..."
              className="sm-input w-full min-w-0 sm:w-auto sm:flex-1 sm:basis-56"
            />
            <VoiceInputButton
              prominent
              disabled={stage !== "idle"}
              onStateChange={setAsrStage}
              onTranscript={(transcript, prov) => {
                setInputText(transcript);
                if (prov) setAsrProvenance(prov);
                void runParse(transcript);
              }}
              {...(mode === "live" && onTranscribeAudio ? { onTranscribeAudio } : {})}
            />
            <label
              htmlFor="home-screenshot-input"
              className="inline-flex min-h-[44px] cursor-pointer items-center justify-center rounded-xl border border-[var(--sm-border-strong)] bg-[var(--sm-surface)] px-3 py-2 text-xs font-semibold text-[var(--sm-ink)] hover:bg-[var(--sm-surface-soft)] focus-within:outline-none focus-within:ring-2 focus-within:ring-[var(--accent-primary)]"
            >
              Screenshots (up to 4)
              <input
                id="home-screenshot-input"
                type="file"
                accept="image/*"
                multiple
                onChange={(e) => {
                  handleScreenshotFiles(e.target.files);
                  e.target.value = "";
                }}
                className="sr-only"
              />
            </label>
            <Button type="submit" variant="primary" disabled={stage !== "idle"}>
              {stage !== "idle" ? "Checking..." : "Check"}
            </Button>
          </div>

          {queuedImages.length > 0 && (
            <div className="space-y-2 rounded-xl border border-[var(--sm-border)] bg-[var(--sm-surface-soft)] p-2.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-[var(--sm-ink)]">
                  {UI_STRINGS.screenshots.quotaNotice(
                    queuedImages.length,
                    estimateBatchVisionCalls(queuedImages.length),
                  )}
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  compact
                  onClick={() => {
                    setQueuedImages([]);
                    setQueuedTruncatedCount(0);
                  }}
                >
                  {UI_STRINGS.screenshots.clearAll}
                </Button>
              </div>
              <p className="text-[11px] text-[var(--sm-ink-muted)]">
                {UI_STRINGS.screenshots.privacyNotice}
              </p>
              {queuedTruncatedCount > 0 && (
                <p className="font-medium text-[var(--sm-amber-ink)]">
                  {UI_STRINGS.screenshots.truncatedNotice(queuedTruncatedCount)}
                </p>
              )}
              <div className="flex flex-wrap gap-2">
                {queuedImages.map((img) => (
                  <div
                    key={img.id}
                    className="flex items-center gap-1.5 rounded-lg border border-[var(--sm-border)] bg-[var(--sm-surface)] p-1 pr-2"
                  >
                    <img
                      src={img.imageUrl}
                      alt={img.label}
                      className="h-8 w-8 rounded object-cover"
                    />
                    <span className="max-w-[110px] truncate text-[11px] font-medium text-[var(--sm-ink)]">
                      {img.label}
                    </span>
                    <button
                      type="button"
                      aria-label={`Remove ${img.label}`}
                      onClick={() =>
                        setQueuedImages((prev) =>
                          prev.filter((item) => item.id !== img.id),
                        )
                      }
                      className="rounded px-1 text-[11px] font-bold text-[var(--sm-ink-muted)] hover:text-[var(--sm-ink)]"
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-medium text-[var(--sm-ink-subtle)]">
              Try:
            </span>
            {SAMPLE_PROMPTS.map((samplePrompt) => (
              <button
                key={samplePrompt}
                type="button"
                onClick={() => {
                  setInputText(samplePrompt);
                  void runParse(samplePrompt);
                }}
                className="max-w-full whitespace-normal rounded-full border border-[var(--sm-border)] bg-[var(--sm-surface-soft)] px-2.5 py-1.5 text-left text-[11px] font-medium text-[var(--sm-ink-muted)] hover:border-[var(--sm-border-strong)] hover:text-[var(--sm-ink)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]"
              >
                {samplePrompt}
              </button>
            ))}
            <button
              type="button"
              onClick={() => {
                setQueuedImages([...SAMPLE_SCREENSHOT_ITEMS]);
                void runScreenshotBatch(SAMPLE_SCREENSHOT_ITEMS);
              }}
              className="max-w-full whitespace-normal rounded-full border border-[var(--accent-primary)]/40 bg-[var(--sm-accent-soft)]/40 px-2.5 py-1.5 text-left text-[11px] font-semibold text-[var(--accent-primary)] hover:border-[var(--accent-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]"
            >
              {UI_STRINGS.screenshots.sampleMultiLabel}
            </button>
          </div>
        </form>

        {(asrStage !== "idle" || stage !== "idle") && (
          <div
            role="status"
            aria-live="polite"
            className="flex flex-wrap items-center gap-2 rounded-xl border border-[var(--sm-border)] bg-[var(--sm-surface-soft)] px-3 py-2 text-xs font-semibold text-[var(--sm-ink)]"
          >
            <Mascot mood="thinking" size={28} />
            <span>
              {asrStage === "listening"
                ? "Stage 1/3: Listening to your voice (ASR)..."
                : asrStage === "transcribing"
                  ? "Stage 1/3: Transcribing audio (ILMU ASR)..."
                  : stage === "reading"
                    ? queuedImages.length > 0 || screenshotBatchItems.length > 0
                      ? "Stage 2/3: Reading screenshots (ILMU Vision)..."
                      : "Stage 2/3: Parsing intent & figures (GLM)..."
                    : "Stage 3/3: Checking 12-month math (Core Engine)..."}
            </span>
          </div>
        )}

        {inputError && <Notice tone="error">{inputError}</Notice>}
        {separatedPurchaseNotice && (
          <Notice tone="info">{separatedPurchaseNotice}</Notice>
        )}
        {confirmedSavedNotice && (
          <Notice tone="success">{confirmedSavedNotice}</Notice>
        )}
      </Card>

      {(screenshotBatchItems.length > 0 || screenshotTruncatedCount > 0) && (
        <MultiScreenshotCards
          setup={setup}
          existingPlans={plans}
          items={screenshotBatchItems}
          activeQuestion={activeScreenshotQuestion}
          truncatedCount={screenshotTruncatedCount}
          mode={mode}
          onAnswerQuestion={(itemId, answer) =>
            setScreenshotBatchItems((prev) =>
              answerBatchReaderQuestion(prev, itemId, answer, plans),
            )
          }
          onConfirmOne={(itemId, plan) => {
            onPlanSaved(plan);
            setScreenshotBatchItems((prev) =>
              flagBatchDuplicates(
                prev.filter((i) => i.id !== itemId),
                [...plans, plan],
              ),
            );
            setConfirmedSavedNotice(`Saved plan "${plan.name}" to your schedule.`);
          }}
          onConfirmAll={(confirmedPlans) => {
            if (onPlansBatchSaved) {
              onPlansBatchSaved(confirmedPlans);
            } else {
              confirmedPlans.forEach(onPlanSaved);
            }
            setScreenshotBatchItems([]);
            setScreenshotTruncatedCount(0);
            setQueuedImages([]);
            setQueuedTruncatedCount(0);
            setConfirmedSavedNotice(
              `Saved ${confirmedPlans.length} plan${confirmedPlans.length === 1 ? "" : "s"} to your schedule.`,
            );
          }}
          onRemoveItem={(itemId) =>
            setScreenshotBatchItems((prev) =>
              flagBatchDuplicates(
                prev.filter((i) => i.id !== itemId),
                plans,
              ),
            )
          }
          onClearAll={() => {
            setScreenshotBatchItems([]);
            setScreenshotTruncatedCount(0);
            setQueuedImages([]);
            setQueuedTruncatedCount(0);
          }}
        />
      )}

      {batchPlans.length > 0 && (
        <BatchPlanCards
          setup={setup}
          existingPlans={plans}
          batchPlans={batchPlans}
          truncatedCount={batchTruncatedCount}
          mode={mode}
          onConfirmBatchStartMonth={(startMonth) =>
            setBatchPlans((prev) => confirmBatchStartMonth(prev, startMonth))
          }
          onUpdateCardStartMonth={(cardIndex, startMonth) =>
            setBatchPlans((prev) =>
              prev.map((item, i) =>
                i === cardIndex
                  ? confirmBatchStartMonth([item], startMonth)[0]!
                  : item,
              ),
            )
          }
          onConfirmOne={(cardIndex, plan) => {
            onPlanSaved(plan);
            setBatchPlans((prev) => prev.filter((_, i) => i !== cardIndex));
            setConfirmedSavedNotice(`Saved plan "${plan.name}" to your schedule.`);
          }}
          onConfirmAll={(confirmedPlans) => {
            if (onPlansBatchSaved) {
              onPlansBatchSaved(confirmedPlans);
            } else {
              confirmedPlans.forEach(onPlanSaved);
            }
            setBatchPlans([]);
            setBatchTruncatedCount(0);
            if (!intent) {
              setInputText("");
            }
            setConfirmedSavedNotice(
              `Saved ${confirmedPlans.length} plan${confirmedPlans.length === 1 ? "" : "s"} to your schedule.`,
            );
          }}
          onRemoveCard={(cardIndex) =>
            setBatchPlans((prev) => prev.filter((_, i) => i !== cardIndex))
          }
          onDismissBatch={() => {
            setBatchPlans([]);
            setBatchTruncatedCount(0);
            setSeparatedPurchaseNotice(null);
          }}
        />
      )}

      {/* Main split: Mobile stacks Verdict & Strip first (order-1), Desktop sits side-by-side */}
      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
        {/* Live 12-Month Verdict & Changed-Ranges Diff */}
        <div className="order-1 space-y-4 lg:order-2 lg:col-span-7">
          {baselineSchedule && livePreviewSchedule ? (
            <VerdictResultPanel
              baselineSchedule={baselineSchedule}
              simulatedSchedule={livePreviewSchedule}
              {...(homeFixPreview?.purchase ?? previewPurchase
                ? { purchase: (homeFixPreview?.purchase ?? previewPurchase)! }
                : {})}
              isPreview
              asrProvenance={asrProvenance}
              parserProvenance={intent?.provenance}
              fixResult={homeFixResult}
              fixBusy={homeFixBusy}
              onFixIt={() => void handleFixIt()}
              onPreviewFix={(fix) => setHomeFixPreview(fix)}
              {...(homeFixResult
                ? { onDraftLetter: () => setShowHardshipLetter(true) }
                : {})}
              {...(intent || homeFixResult || homeFixPreview
                ? {
                    onClear: () => {
                      setIntent(null);
                      setHomeFixResult(null);
                      setHomeFixPreview(null);
                      setShowHardshipLetter(false);
                    },
                  }
                : {})}
              probabilities={probabilities}
              extraNotes={[
                ...(intent?.assumptions.length
                  ? [`Assumptions flagged: ${intent.assumptions.join("; ")}`]
                  : []),
              ]}
            />
          ) : (
            <Card radius="xl" className="space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full border border-[var(--sm-amber-border)] bg-[var(--sm-amber-bg)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--sm-amber-ink)]">
                  Preview, nothing saved
                </span>
              </div>
              <p className="text-base font-bold text-[var(--sm-ink)]">
                {buildBaselineVerdict(null, false)}
              </p>
              <div className="flex items-center justify-between gap-3 rounded-xl border border-dashed border-[var(--sm-border-strong)] bg-[var(--sm-surface-soft)] px-4 py-3 text-xs text-[var(--sm-ink-muted)]">
                <span>Save your inline budget above to calculate all 12 months.</span>
                <Button
                  type="button"
                  variant="secondary"
                  compact
                  onClick={openBudgetEditor}
                >
                  Set Budget
                </Button>
              </div>
              <details className="rounded-xl border border-[var(--sm-border)] bg-[var(--sm-surface-soft)] px-3 py-2 text-xs">
                <summary className="cursor-pointer rounded-lg py-0.5 font-semibold text-[var(--sm-ink)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]">
                  See month by month
                </summary>
                <p className="mt-2 text-[var(--sm-ink-muted)]">
                  Waiting for your monthly setup above.
                </p>
              </details>
              <details className="rounded-xl border border-[var(--sm-border)] bg-[var(--sm-surface-soft)] px-3 py-2 text-xs">
                <summary className="cursor-pointer rounded-lg py-0.5 font-semibold text-[var(--sm-ink)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]">
                  How this was checked
                </summary>
                <p className="mt-2 text-[var(--sm-ink-muted)]">
                  All figures come deterministically from `@safemonth/core`.
                </p>
              </details>
            </Card>
          )}
          <div className="flex justify-end px-1">
            <button
              type="button"
              onClick={onNavigateOverview}
              className="min-h-[36px] rounded-lg px-2 py-1 text-xs font-semibold text-[var(--accent-primary)] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]"
            >
              Open full Overview
            </button>
          </div>
          {homeFixResult && showHardshipLetter && (
            <HardshipLetterCard
              setup={setup}
              plans={plans}
              routing={routing}
              mode={mode}
              onClose={() => setShowHardshipLetter(false)}
            />
          )}
        </div>

        {/* Live Draft Card + Tappable Chips */}
        <div className="order-2 space-y-4 lg:order-1 lg:col-span-5">
          {intent ? (
            intent.kind === "plan" && setup ? (
              <ConfirmPlanCard
                draft={intentToPlanDraft(intent)}
                {...(intent.provenance ? { provenance: intent.provenance } : {})}
                originalText={inputText}
                originalImageUrl={queuedImages[0]?.imageUrl ?? null}
                nextId={nextPlanId(plans)}
                onConfirm={(plan) => {
                  onPlanSaved(plan);
                  setIntent(null);
                  setInputText("");
                  setQueuedImages([]);
                  setQueuedTruncatedCount(0);
                  setConfirmedSavedNotice(`Saved plan "${plan.name}" to your schedule.`);
                }}
                onCancelToManual={() => setIntent(null)}
              />
            ) : (
              <Card radius="xl" className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-base font-bold text-[var(--sm-ink)]">
                      Live Draft
                    </h2>
                    <p className="text-xs text-[var(--sm-ink-muted)]">
                      {intent.kind === "purchase"
                        ? "Purchase preview — nothing is saved to your plans."
                        : "Clarify whether this is a new purchase or existing plan."}
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    compact
                    onClick={() => setIntent(null)}
                  >
                    Clear
                  </Button>
                </div>

                <dl className="grid grid-cols-2 gap-2.5 text-xs">
                  <div className="rounded-xl border border-[var(--sm-border)] bg-[var(--sm-surface-soft)] p-2.5">
                    <dt className="text-[var(--sm-ink-muted)]">Item</dt>
                    <dd className="mt-0.5 font-bold text-[var(--sm-ink)]">
                      {intent.fields.name.value ?? "Missing"}
                    </dd>
                  </div>
                  <div
                    className={`rounded-xl border p-2.5 ${
                      intent.fields.amountSen.value === null
                        ? "border-[var(--sm-amber-border)] bg-[var(--sm-amber-bg)]/50"
                        : "border-[var(--sm-border)] bg-[var(--sm-surface-soft)]"
                    }`}
                  >
                    <dt className="text-[var(--sm-ink-muted)]">Amount</dt>
                    <dd className="sm-num mt-0.5 font-bold text-[var(--sm-ink)]">
                      {intent.fields.amountSen.value !== null
                        ? formatSenToRM(intent.fields.amountSen.value)
                        : "Missing"}
                    </dd>
                  </div>
                  <div
                    className={`rounded-xl border p-2.5 ${
                      intent.fields.method.value === null
                        ? "border-[var(--sm-amber-border)] bg-[var(--sm-amber-bg)]/50"
                        : "border-[var(--sm-border)] bg-[var(--sm-surface-soft)]"
                    }`}
                  >
                    <dt className="text-[var(--sm-ink-muted)]">Method &amp; Term</dt>
                    <dd className="sm-num mt-0.5 font-bold text-[var(--sm-ink)]">
                      {intent.fields.method.value === "cash"
                        ? "Cash"
                        : intent.fields.method.value === "instalment"
                          ? intent.fields.n.value
                            ? `${intent.fields.n.value} months`
                            : "Instalment (? months)"
                          : "Missing"}
                    </dd>
                  </div>
                  <div
                    className={`rounded-xl border p-2.5 ${
                      intent.fields.month.flagged
                        ? "border-[var(--sm-amber-border)] bg-[var(--sm-amber-bg)]/50"
                        : "border-[var(--sm-border)] bg-[var(--sm-surface-soft)]"
                    }`}
                  >
                    <dt className="text-[var(--sm-ink-muted)]">
                      Start Month {intent.fields.month.flagged ? "(flagged)" : ""}
                    </dt>
                    <dd className="sm-num mt-0.5 font-bold text-[var(--sm-ink)]">
                      {intent.fields.month.value ?? "Missing"}
                    </dd>
                  </div>
                </dl>

                {intent.assumptions.length > 0 && (
                  <Notice tone="warning">
                    <span className="text-xs font-medium">
                      Flagged defaults: {intent.assumptions.join(" · ")}
                    </span>
                  </Notice>
                )}

                {activeQuestion && (
                  <Card tone="warning" padding="sm" className="space-y-2.5">
                    <p className="text-xs font-bold text-[var(--sm-ink)]">
                      {activeQuestion.prompt}
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {activeQuestion.chips.map((chip) => (
                        <Button
                          key={chip}
                          type="button"
                          variant="secondary"
                          compact
                          onClick={() => handleTapChip(activeQuestion.field, chip)}
                        >
                          {chip}
                        </Button>
                      ))}
                    </div>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        aria-label={`Answer for ${activeQuestion.field}`}
                        value={customChipAnswer}
                        onChange={(e) => setCustomChipAnswer(e.target.value)}
                        placeholder="Or type another value"
                        className="sm-input min-w-0 flex-1 text-xs"
                      />
                      <Button
                        type="button"
                        variant="primary"
                        compact
                        onClick={() =>
                          handleTapChip(activeQuestion.field, customChipAnswer)
                        }
                      >
                        Apply
                      </Button>
                    </div>
                  </Card>
                )}
              </Card>
            )
          ) : (
            <Card tone="soft" radius="xl" className="space-y-2">
              <h2 className="text-base font-bold text-[var(--sm-ink)]">
                Quick Draft &amp; Guidance
              </h2>
              <p className="text-xs leading-relaxed text-[var(--sm-ink-muted)]">
                Ask about any upcoming purchase in English, Bahasa Melayu, or Manglish, or
                upload a BNPL screenshot. Missing required fields appear as one-tap chips
                here — nothing is saved without your explicit confirmation.
              </p>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
