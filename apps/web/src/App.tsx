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
import { createBrowserRoleRouting } from "./aiClient";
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
    <main className="min-h-screen bg-slate-50 px-4 py-8 text-slate-900">
      <div className="mx-auto max-w-4xl space-y-6">
        <header>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            SafeMonth
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Plans stay on your device. Every figure and status is calculated
            deterministically.
          </p>
        </header>

        <AuthControls
          publishableKey={publishableKey}
          mode={mode}
          onModeChange={setMode}
          onTokenGetterChange={(getter) => setTokenGetter(() => getter)}
        />

        {mode === "sample" && (
          <section className="rounded-lg border border-slate-200 bg-white p-4 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-slate-700">
                <span className="font-semibold text-slate-900">
                  Demo Rehearsal (Offline Sample Mode):{" "}
                </span>
                Runs the full flow without login or network calls.
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setSetup(SAMPLE_FIXTURE_SETUP);
                    setWhatIfResult(null);
                    setFixResult(null);
                    setPreviewFix(null);
                    setSolverPreview(null);
                    void persistState(SAMPLE_FIXTURE_SETUP, plans);
                  }}
                  className="rounded border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-800 hover:bg-slate-50"
                >
                  Load Sample Setup
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSetup(SAMPLE_FIXTURE_SETUP);
                    setPlans(SAMPLE_FIXTURE_PLANS);
                    setWhatIfResult(null);
                    setFixResult(null);
                    setPreviewFix(null);
                    setSolverPreview(null);
                    void persistState(SAMPLE_FIXTURE_SETUP, SAMPLE_FIXTURE_PLANS);
                  }}
                  className="rounded border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-800 hover:bg-slate-50"
                >
                  Load Full Fixture F
                </button>
                <button
                  type="button"
                  onClick={() => setShowEvalSlide((v) => !v)}
                  className="rounded bg-slate-900 px-2.5 py-1 text-xs font-medium text-white hover:bg-slate-800"
                >
                  {showEvalSlide ? "Hide Eval Slide" : "Show Eval Slide"}
                </button>
              </div>
            </div>
          </section>
        )}

        {showEvalSlide && <EvalSummarySlide report={SAMPLE_EVAL_REPORT} />}

        {storageStatus === "loading" ? (
          <section className="rounded-lg border border-slate-200 bg-white p-5 text-sm text-slate-600">
            Loading local data...
          </section>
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

            {manualNotice && (
              <p className="rounded-md border border-amber-300 bg-amber-50 px-4 py-2 text-xs text-amber-900">
                {manualNotice}
              </p>
            )}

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
              onPreviewOption={(opt) => setSolverPreview(opt)}
            />

            {displayedSchedule ? (
              <ScheduleView
                schedule={displayedSchedule}
                probabilities={probabilities}
                simulating={simulating}
              />
            ) : (
              <section className="rounded-lg border border-dashed border-slate-300 bg-white p-6 text-center text-sm text-slate-500">
                Apply your monthly setup above to see the 12-month cash-flow
                view.
              </section>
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
