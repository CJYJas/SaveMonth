import { useEffect, useMemo, useRef, useState } from "react";
import {
  buildSchedule,
  type Plan,
  type Purchase,
  type Schedule,
  type Setup,
  type YearMonth,
} from "@safemonth/core";
import type {
  FixRedMonthResult,
  VerifiedFix,
  WhatIfResult,
} from "@safemonth/ai";
import type {
  MonteCarloWorkerRequest,
  MonteCarloWorkerResponse,
} from "./workers/montecarlo.worker";
import {
  createBrowserAudioTranscriber,
  createBrowserRoleRouting,
} from "./aiClient";
import {
  type AppMode,
  AuthControls,
  type TokenGetter,
} from "./auth/AuthControls";
import { ConstraintSolverPanel } from "./components/ConstraintSolverPanel";
import { EvalSummarySlide } from "./components/EvalSummarySlide";
import { FeesAndDrafterPanel } from "./components/FeesAndDrafterPanel";
import { nextPlanId, PlanForm } from "./components/PlanForm";
import { PlanImportPanel } from "./components/PlanImportPanel";
import { ScheduleView } from "./components/ScheduleView";
import { SetupForm } from "./components/SetupForm";
import { StorageControls } from "./components/StorageControls";
import { Button, Card, Mascot, Notice } from "./components/ui";
import { WhatIfPanel } from "./components/WhatIfPanel";
import { SAMPLE_EVAL_REPORT } from "./sample/sampleEvalReport";
import {
  SAMPLE_FIXTURE_PLANS,
  SAMPLE_FIXTURE_SETUP,
} from "./sample/sampleFlow";
import {
  createLocalStorage,
  type LocalStorageService,
} from "./storage/localStore";

export function App() {
  const publishableKey = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY;
  const [mode, setMode] = useState<AppMode>(publishableKey ? "live" : "sample");
  const [tokenGetter, setTokenGetter] = useState<TokenGetter | null>(null);
  const [fallbackEnabled, setFallbackEnabled] = useState(false);
  const [manualNotice, setManualNotice] = useState<string | null>(null);
  const storageRef = useRef<LocalStorageService | null>(null);
  if (!storageRef.current) {
    storageRef.current = createLocalStorage();
  }

  const [storageStatus, setStorageStatus] = useState<
    "loading" | "empty" | "locked" | "ready" | "error"
  >("loading");
  const [activePassphrase, setActivePassphrase] = useState<string | null>(null);
  const [storageError, setStorageError] = useState<string | null>(null);
  const [setup, setSetup] = useState<Setup | null>(null);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [whatIfResult, setWhatIfResult] = useState<WhatIfResult | null>(null);
  const [fixResult, setFixResult] = useState<FixRedMonthResult | null>(null);
  const [showEvalSlide, setShowEvalSlide] = useState(false);
  const [previewFix, setPreviewFix] = useState<VerifiedFix | null>(null);
  const [solverPreview, setSolverPreview] = useState<{
    schedule: Schedule;
    purchase: Purchase;
  } | null>(null);
  const [probabilities, setProbabilities] = useState<Record<
    YearMonth,
    number
  > | null>(null);
  const [simulating, setSimulating] = useState(false);
  const workerRef = useRef<Worker | null>(null);
  const workerSeqRef = useRef(0);

  const routing = useMemo(
    () =>
      tokenGetter
        ? createBrowserRoleRouting({
            getToken: tokenGetter,
            onFallbackEnabled: setFallbackEnabled,
          })
        : null,
    [tokenGetter],
  );

  const transcribeAudio = useMemo(
    () =>
      tokenGetter
        ? createBrowserAudioTranscriber({ getToken: tokenGetter })
        : undefined,
    [tokenGetter],
  );

  useEffect(() => {
    let cancelled = false;
    storageRef.current?.load().then((result) => {
      if (cancelled) return;
      if (result.status === "empty") {
        setStorageStatus("empty");
        setStorageError(null);
      } else if (result.status === "locked") {
        setStorageStatus("locked");
        setStorageError(null);
      } else if (result.status === "ready") {
        setSetup(result.data.setup);
        setPlans(result.data.plans);
        setStorageStatus("ready");
        setStorageError(null);
      } else {
        setStorageStatus("error");
        setStorageError(result.reason);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  async function persistState(
    nextSetup: Setup | null,
    nextPlans: Plan[],
    passphrase: string | null = activePassphrase,
  ) {
    try {
      await storageRef.current?.save(
        { setup: nextSetup, plans: nextPlans },
        passphrase ?? undefined,
      );
      setStorageStatus("ready");
      setStorageError(null);
    } catch {
      setStorageError("Could not save changes to local browser storage.");
    }
  }

  async function handleUnlock(passphrase: string) {
    const res = await storageRef.current?.unlock(passphrase);
    if (!res) return;
    if (!res.ok) {
      setStorageError(res.reason);
      return;
    }
    setActivePassphrase(passphrase);
    setSetup(res.data.setup);
    setPlans(res.data.plans);
    setStorageStatus("ready");
    setStorageError(null);
  }

  async function handleEnableEncryption(passphrase: string) {
    setActivePassphrase(passphrase);
    await persistState(setup, plans, passphrase);
  }

  async function handleDisableEncryption() {
    setActivePassphrase(null);
    await persistState(setup, plans, null);
  }

  async function handleClearData() {
    await storageRef.current?.clear();
    setActivePassphrase(null);
    setSetup(null);
    setPlans([]);
    setWhatIfResult(null);
    setFixResult(null);
    setPreviewFix(null);
    setSolverPreview(null);
    setStorageStatus("empty");
    setStorageError(null);
  }

  const baselineSchedule = setup ? buildSchedule(setup, plans) : null;
  const displayedSchedule = solverPreview
    ? solverPreview.schedule
    : previewFix
      ? previewFix.schedule
      : whatIfResult
        ? whatIfResult.schedule
        : baselineSchedule;

  const activePlans = previewFix ? previewFix.plans : plans;
  const activePurchase = solverPreview
    ? solverPreview.purchase
    : previewFix
      ? previewFix.purchase
      : whatIfResult?.simulatedPurchase;

  const recoveredMonths = useMemo(() => {
    const set = new Set<YearMonth>();
    if (!previewFix || !displayedSchedule) return set;
    const before = whatIfResult?.schedule ?? baselineSchedule;
    if (!before) return set;
    const beforeRed = new Set(
      before.months.filter((m) => m.status === "red").map((m) => m.month),
    );
    for (const m of displayedSchedule.months) {
      if (beforeRed.has(m.month) && m.status === "green") {
        set.add(m.month);
      }
    }
    return set;
  }, [previewFix, displayedSchedule, whatIfResult, baselineSchedule]);

  useEffect(() => {
    if (!setup || typeof Worker === "undefined") {
      setProbabilities(null);
      setSimulating(false);
      return;
    }

    if (!workerRef.current) {
      workerRef.current = new Worker(
        new URL("./workers/montecarlo.worker.ts", import.meta.url),
        { type: "module" },
      );
    }

    const worker = workerRef.current;
    const requestId = workerSeqRef.current + 1;
    workerSeqRef.current = requestId;
    setSimulating(true);

    worker.onmessage = (event: MessageEvent<MonteCarloWorkerResponse>) => {
      if (event.data.requestId !== workerSeqRef.current) return;
      const map: Record<YearMonth, number> = {};
      for (const m of event.data.result.months) {
        map[m.month] = m.pGreen;
      }
      setProbabilities(map);
      setSimulating(false);
    };

    const payload: MonteCarloWorkerRequest = {
      requestId,
      setup,
      plans: activePlans,
      ...(activePurchase ? { purchase: activePurchase } : {}),
    };
    worker.postMessage(payload);
  }, [setup, activePlans, activePurchase]);

  useEffect(() => {
    return () => {
      workerRef.current?.terminate();
      workerRef.current = null;
    };
  }, []);

  return (
    <main className="min-h-screen bg-[var(--sm-bg)] px-3 py-6 text-[var(--sm-ink)] sm:px-6 sm:py-8">
      <div className="mx-auto max-w-4xl space-y-6">
        <header className="rounded-3xl border border-[var(--sm-border)] bg-[var(--sm-surface)] p-5 shadow-[var(--sm-shadow-hero)] sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <Mascot mood="happy" size={58} />
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-2xl font-extrabold tracking-tight text-[var(--sm-ink)] sm:text-3xl">
                    SafeMonth
                  </h1>
                  <span className="rounded-full border border-[var(--sm-accent-border)] bg-[var(--sm-accent-soft)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--sm-accent-soft-ink)]">
                    Cash-flow buddy
                  </span>
                </div>
                <p className="mt-1 text-sm text-[var(--sm-ink-muted)]">
                  Jom check! Plans stay on your device. Every figure and status
                  is calculated deterministically.
                </p>
              </div>
            </div>
          </div>
        </header>

        <AuthControls
          publishableKey={publishableKey}
          mode={mode}
          onModeChange={setMode}
          onTokenGetterChange={(getter) => setTokenGetter(() => getter)}
        />

        {mode === "sample" && (
          <Card tone="accent" radius="xl" className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="max-w-lg text-sm text-[var(--sm-ink)]">
                <span className="font-bold text-[var(--sm-accent-soft-ink)]">
                  Demo Rehearsal (Offline Sample Mode):{" "}
                </span>
                <span className="text-xs text-[var(--sm-ink-muted)]">
                  Runs the full flow without login or network calls.
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="primary"
                  compact
                  onClick={() => {
                    setSetup(SAMPLE_FIXTURE_SETUP);
                    setPlans(SAMPLE_FIXTURE_PLANS);
                    setWhatIfResult(null);
                    setFixResult(null);
                    setPreviewFix(null);
                    setSolverPreview(null);
                    void persistState(SAMPLE_FIXTURE_SETUP, SAMPLE_FIXTURE_PLANS);
                  }}
                >
                  Load Full Fixture F
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  compact
                  onClick={() => {
                    setSetup(SAMPLE_FIXTURE_SETUP);
                    setWhatIfResult(null);
                    setFixResult(null);
                    setPreviewFix(null);
                    setSolverPreview(null);
                    void persistState(SAMPLE_FIXTURE_SETUP, plans);
                  }}
                >
                  Load Sample Setup
                </Button>
                <Button
                  type="button"
                  variant="soft"
                  compact
                  onClick={() => setShowEvalSlide((v) => !v)}
                >
                  {showEvalSlide ? "Hide Eval Slide" : "Show Eval Slide"}
                </Button>
              </div>
            </div>
          </Card>
        )}

        {showEvalSlide && <EvalSummarySlide report={SAMPLE_EVAL_REPORT} />}

        {storageStatus === "loading" ? (
          <Card className="space-y-3">
            <div className="flex items-center gap-3">
              <Mascot mood="resting" size={44} />
              <div className="space-y-1.5">
                <p className="text-sm font-semibold text-[var(--sm-ink)]">
                  Checking your saved local plans...
                </p>
                <p className="text-xs text-[var(--sm-ink-muted)]">
                  Loading local data...
                </p>
              </div>
            </div>
            <div className="grid gap-2 sm:grid-cols-3">
              <div className="sm-skeleton h-10 rounded-xl" />
              <div className="sm-skeleton h-10 rounded-xl" />
              <div className="sm-skeleton h-10 rounded-xl" />
            </div>
          </Card>
        ) : (
          <StorageControls
            storageStatus={storageStatus}
            isEncrypted={activePassphrase !== null}
            errorMessage={storageError}
            onUnlock={handleUnlock}
            onEnableEncryption={handleEnableEncryption}
            onDisableEncryption={handleDisableEncryption}
            onClearData={handleClearData}
          />
        )}

        {storageStatus !== "loading" && storageStatus !== "locked" && (
          <>
            <SetupForm
              setup={setup}
              onApply={(nextSetup) => {
                setSetup(nextSetup);
                setWhatIfResult(null);
                void persistState(nextSetup, plans);
              }}
            />

            <PlanImportPanel
              setup={setup}
              existingPlans={plans}
              routing={routing}
              mode={mode}
              fallbackEnabled={fallbackEnabled}
              nextPlanId={nextPlanId(plans)}
              onPlanConfirmed={(plan) => {
                const nextPlans = [...plans, plan];
                setPlans(nextPlans);
                setWhatIfResult(null);
                setManualNotice(null);
                void persistState(setup, nextPlans);
              }}
              onOpenManualForm={(reason) => setManualNotice(reason)}
            />

            {manualNotice && <Notice tone="warning">{manualNotice}</Notice>}

            <PlanForm
              plans={plans}
              onAddPlan={(plan) => {
                const nextPlans = [...plans, plan];
                setPlans(nextPlans);
                setWhatIfResult(null);
                setManualNotice(null);
                void persistState(setup, nextPlans);
              }}
              onRemovePlan={(id) => {
                const nextPlans = plans.filter((p) => p.id !== id);
                setPlans(nextPlans);
                setWhatIfResult(null);
                void persistState(setup, nextPlans);
              }}
            />

            <WhatIfPanel
              setup={setup}
              plans={plans}
              routing={routing}
              mode={mode}
              activeResult={whatIfResult}
              activeSchedule={displayedSchedule}
              fixResult={fixResult}
              {...(transcribeAudio ? { onTranscribeAudio: transcribeAudio } : {})}
              onResult={(res) => {
                setWhatIfResult(res);
                setFixResult(null);
                setPreviewFix(null);
                setSolverPreview(null);
              }}
              onFixResult={setFixResult}
              onApplyFix={(fix) => {
                setSolverPreview(null);
                setPreviewFix(fix);
              }}
              onClearResult={() => {
                setWhatIfResult(null);
                setFixResult(null);
                setPreviewFix(null);
                setSolverPreview(null);
              }}
            />

            <ConstraintSolverPanel
              setup={setup}
              plans={plans}
              routing={routing}
              mode={mode}
              {...(transcribeAudio ? { onTranscribeAudio: transcribeAudio } : {})}
              onPreviewOption={(opt) => setSolverPreview(opt)}
            />

            {displayedSchedule ? (
              <ScheduleView
                schedule={displayedSchedule}
                probabilities={probabilities}
                simulating={simulating}
                recoveredMonths={recoveredMonths}
              />
            ) : (
              <Card tone="soft" radius="xl" className="border-dashed text-center">
                <div className="mx-auto flex max-w-md flex-col items-center gap-2.5 py-2">
                  <Mascot mood="happy" size={52} />
                  <h2 className="text-base font-bold text-[var(--sm-ink)]">
                    Your 12-month outlook awaits
                  </h2>
                  <p className="text-sm text-[var(--sm-ink-muted)]">
                    Apply your monthly setup above — or load Sample Fixture F —
                    to see the 12-month cash-flow view.
                  </p>
                </div>
              </Card>
            )}

            <FeesAndDrafterPanel
              setup={setup}
              plans={plans}
              routing={routing}
              mode={mode}
            />
          </>
        )}
      </div>
    </main>
  );
}
