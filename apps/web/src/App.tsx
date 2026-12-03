import { useCallback, useEffect, useMemo, useRef, useState } from "react";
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
  isDevBypassEnabled,
  type TokenGetter,
} from "./auth/AuthControls";
import {
  AppShell,
  type AppTab,
  type ProxyReachability,
  routeForTab,
  tabFromPathname,
} from "./components/layout/AppShell";
import { nextPlanId } from "./components/PlanForm";
import { StorageControls } from "./components/StorageControls";
import { Button, Card, Mascot } from "./components/ui";
import { AdvisorView } from "./components/views/AdvisorView";
import { BehindView } from "./components/views/BehindView";
import { DashboardView } from "./components/views/DashboardView";
import { HomeView } from "./components/views/HomeView";
import { PlansView } from "./components/views/PlansView";
import { SettingsView } from "./components/views/SettingsView";
import { WishlistView } from "./components/views/WishlistView";
import {
  SAMPLE_FIXTURE_PLANS,
  SAMPLE_FIXTURE_SETUP,
} from "./sample/sampleFlow";
import {
  createLocalStorage,
  type LocalStorageService,
} from "./storage/localStore";
import {
  applyTheme,
  resolveInitialTheme,
  setThemePreference,
  type ThemeMode,
} from "./theme";
import {
  type AppLanguage,
  createTranslator,
  I18nProvider,
} from "./i18n";
import { LANGUAGES_CONFIG } from "./i18n/config";

const LANG_INTL_TAG: Record<string, string> = Object.fromEntries(
  LANGUAGES_CONFIG.map((l) => [l.id, l.intlTag ?? ""]),
);
import {
  applyDocumentLanguage,
  languageForNavigator,
  readStoredLanguageSync,
  resolveInitialLanguage,
  writeStoredLanguageSync,
} from "./i18n/persist";
import { LanguageSwitcher } from "./components/LanguageSwitcher";

export function App() {
  const publishableKey = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY;
  const devBypassAuth = isDevBypassEnabled(import.meta.env);

  const [mode, setMode] = useState<AppMode>(
    publishableKey || devBypassAuth ? "live" : "sample",
  );
  const [language, setLanguage] = useState<AppLanguage>(() =>
    typeof window !== "undefined"
      ? resolveInitialLanguage(
          readStoredLanguageSync(),
          typeof navigator !== "undefined"
            ? navigator.language
            : undefined,
        )
      : "en",
  );
  const t = useMemo(() => createTranslator(language), [language]);

  const handleLanguageChange = useCallback((next: AppLanguage) => {
    setLanguage(next);
    writeStoredLanguageSync(next);
    applyDocumentLanguage(next);
  }, []);

  const [letterLanguage, setLetterLanguage] = useState<"en" | "ms">(() => {
    const stored = readStoredLanguageSync();
    return stored === "ms" ? "ms" : "en";
  });
  const handleLetterLanguageChange = useCallback((next: "en" | "ms") => {
    setLetterLanguage(next);
  }, []);

  useEffect(() => {
    applyDocumentLanguage(language);
  }, [language]);
  const tokenGetterRef = useRef<TokenGetter | null>(null);
  const [hasLiveAuth, setHasLiveAuth] = useState(false);
  const handleTokenGetterChange = useCallback((getter: TokenGetter | null) => {
    tokenGetterRef.current = getter;
    setHasLiveAuth(Boolean(getter));
  }, []);
  const stableGetToken = useCallback<TokenGetter>(
    () =>
      tokenGetterRef.current
        ? tokenGetterRef.current()
        : Promise.resolve(null),
    [],
  );
  const [proxyStatus, setProxyStatus] = useState<ProxyReachability>(
    publishableKey || devBypassAuth ? "checking" : "sample",
  );
  const [theme, setTheme] = useState<ThemeMode>(() => resolveInitialTheme());
  const [activeTab, setActiveTab] = useState<AppTab>(() =>
    typeof window !== "undefined"
      ? tabFromPathname(window.location.pathname)
      : "home",
  );
  const [pendingAutoFix, setPendingAutoFix] = useState(false);

  function navigateToTab(nextTab: AppTab) {
    setActiveTab(nextTab);
    if (typeof window !== "undefined" && window.history?.pushState) {
      const nextRoute = routeForTab(nextTab);
      if (window.location.pathname !== nextRoute) {
        window.history.pushState(null, "", nextRoute);
      }
    }
  }

  useEffect(() => {
    if (typeof window === "undefined") return;
    function onPopState() {
      setActiveTab(tabFromPathname(window.location.pathname));
    }
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);
  const [targetFixMonth, setTargetFixMonth] = useState<YearMonth | null>(null);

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
  const [briefingDismissed, setBriefingDismissed] = useState(false);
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

  useEffect(() => {
    applyTheme(theme);
  }, [theme]);

  useEffect(() => {
    if (mode !== "live") {
      setProxyStatus("sample");
      return;
    }
    let cancelled = false;
    setProxyStatus("checking");
    void fetch("/api/llm?health=1", { method: "GET" })
      .then((res) => {
        if (!cancelled) {
          setProxyStatus(
            res.ok || res.status === 405 ? "connected" : "unreachable",
          );
        }
      })
      .catch(() => {
        if (!cancelled) {
          setProxyStatus("unreachable");
        }
      });
    return () => {
      cancelled = true;
    };
  }, [mode]);

  const routing = useMemo(
    () =>
      hasLiveAuth
        ? createBrowserRoleRouting({
            getToken: stableGetToken,
            onFallbackEnabled: setFallbackEnabled,
          })
        : null,
    [hasLiveAuth, stableGetToken],
  );

  const transcribeAudio = useMemo(
    () =>
      hasLiveAuth
        ? createBrowserAudioTranscriber(
            { getToken: stableGetToken },
            {
              // Pass an ASR language hint ONLY for a fixed language; never in "auto".
              languageHint: () =>
                language === "auto" ? null : LANG_INTL_TAG[language] ?? null,
            },
          )
        : undefined,
    [hasLiveAuth, stableGetToken, language],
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
      setStorageError(t("app.saveError"));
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

  function handleLoadSampleSetup() {
    setSetup(SAMPLE_FIXTURE_SETUP);
    setWhatIfResult(null);
    setFixResult(null);
    setPreviewFix(null);
    setSolverPreview(null);
    void persistState(SAMPLE_FIXTURE_SETUP, plans);
    navigateToTab("overview");
  }

  function handleLoadSampleFixture() {
    setSetup(SAMPLE_FIXTURE_SETUP);
    setPlans(SAMPLE_FIXTURE_PLANS);
    setWhatIfResult(null);
    setFixResult(null);
    setPreviewFix(null);
    setSolverPreview(null);
    void persistState(SAMPLE_FIXTURE_SETUP, SAMPLE_FIXTURE_PLANS);
    navigateToTab("overview");
  }

  function handleToggleTheme() {
    const next: ThemeMode = theme === "dark" ? "light" : "dark";
    setTheme(next);
    setThemePreference(next);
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

  const redCount =
    displayedSchedule?.months.filter((m) => m.status === "red").length ?? 0;

  const navBadges: Partial<Record<AppTab, string>> = {
    ...(redCount > 0 ? { overview: t("nav.redBadge", [redCount]) } : {}),
    ...(plans.length > 0 ? { plans: String(plans.length) } : {}),
  };

  const sidebarFooter =
    mode === "sample" ? (
      <Card tone="accent" padding="sm" className="space-y-2.5">
        <p className="text-xs font-bold text-[var(--sm-accent-soft-ink)]">
          {t("app.quickDemoSafetyNet")}
        </p>
        <p className="text-[11px] leading-relaxed text-[var(--sm-ink-muted)]">
          {t("app.sampleOfflineNote")}
        </p>
        <Button
          type="button"
          variant="primary"
          compact
          className="w-full"
          onClick={handleLoadSampleFixture}
        >
          {t("settings.loadFixtureF")}
        </Button>
      </Card>
    ) : undefined;

  return (
    <I18nProvider value={t}>
      <AppShell
        activeTab={activeTab}
        onTabChange={navigateToTab}
        theme={theme}
        onToggleTheme={handleToggleTheme}
        mode={mode}
        proxyStatus={proxyStatus}
        badges={navBadges}
        sidebarFooter={sidebarFooter}
        language={language}
        onLanguageChange={handleLanguageChange}
        t={t}
        headerAuth={
          <AuthControls
            variant="header"
            publishableKey={publishableKey}
            devBypassAuth={devBypassAuth}
            mode={mode}
            onModeChange={setMode}
            onTokenGetterChange={handleTokenGetterChange}
          />
        }
      >
        {storageStatus === "loading" ? (
          <Card className="space-y-3">
            <div className="flex items-center gap-3">
              <Mascot mood="resting" size={44} />
              <div className="space-y-1.5">
                <p className="text-sm font-semibold text-[var(--sm-ink)]">
                  {t("app.checkingSavedPlans")}
                </p>
                <p className="text-xs text-[var(--sm-ink-muted)]">
                  {t("app.loadingLocalData")}
                </p>
              </div>
            </div>
          <div className="grid gap-2 sm:grid-cols-3">
            <div className="sm-skeleton h-10 rounded-xl" />
            <div className="sm-skeleton h-10 rounded-xl" />
            <div className="sm-skeleton h-10 rounded-xl" />
          </div>
        </Card>
      ) : storageStatus === "locked" ? (
        <StorageControls
          storageStatus={storageStatus}
          isEncrypted={activePassphrase !== null}
          errorMessage={storageError}
          onUnlock={handleUnlock}
          onEnableEncryption={handleEnableEncryption}
          onDisableEncryption={handleDisableEncryption}
          onClearData={handleClearData}
        />
      ) : (
        <>
          {activeTab === "home" && (
            <HomeView
              setup={setup}
              plans={plans}
              schedule={displayedSchedule}
              probabilities={probabilities}
              simulating={simulating}
              mode={mode}
              routing={routing}
              onApplySetup={(nextSetup) => {
                setSetup(nextSetup);
                setWhatIfResult(null);
                void persistState(nextSetup, plans);
              }}
              onPlanSaved={(plan) => {
                const nextPlans = [...plans, plan];
                setPlans(nextPlans);
                setWhatIfResult(null);
                setManualNotice(null);
                void persistState(setup, nextPlans);
              }}
              onPlansBatchSaved={(newPlans) => {
                const nextPlans = [...plans, ...newPlans];
                setPlans(nextPlans);
                setWhatIfResult(null);
                setManualNotice(null);
                void persistState(setup, nextPlans);
              }}
              onOpenBehind={() => navigateToTab("behind")}
              onOpenWishlist={() => navigateToTab("wishlist")}
              onNavigateOverview={() => navigateToTab("overview")}
              briefingDismissed={briefingDismissed}
              onDismissBriefing={() => setBriefingDismissed(true)}
              onLoadSampleFixture={handleLoadSampleFixture}
              {...(transcribeAudio ? { onTranscribeAudio: transcribeAudio } : {})}
            />
          )}

          {activeTab === "overview" && (
            <DashboardView
              setup={setup}
              schedule={displayedSchedule}
              probabilities={probabilities}
              simulating={simulating}
              recoveredMonths={recoveredMonths}
              hasPreviewActive={Boolean(
                previewFix || solverPreview || whatIfResult,
              )}
              mode={mode}
              onResetPreview={() => {
                setWhatIfResult(null);
                setFixResult(null);
                setPreviewFix(null);
                setSolverPreview(null);
                setTargetFixMonth(null);
              }}
              onFixItMonth={(month) => {
                setTargetFixMonth(month);
                navigateToTab("advisor");
                setPendingAutoFix(true);
              }}
              onOpenSettings={() => navigateToTab("settings")}
              onOpenPlans={() => navigateToTab("plans")}
              onLoadSampleFixture={handleLoadSampleFixture}
            />
          )}

          {activeTab === "plans" && (
            <PlansView
              setup={setup}
              plans={plans}
              routing={routing}
              mode={mode}
              fallbackEnabled={fallbackEnabled}
              nextPlanId={nextPlanId(plans)}
              manualNotice={manualNotice}
              onPlanConfirmed={(plan) => {
                const nextPlans = [...plans, plan];
                setPlans(nextPlans);
                setWhatIfResult(null);
                setManualNotice(null);
                void persistState(setup, nextPlans);
              }}
              onOpenManualForm={(reason) => setManualNotice(reason)}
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
              {...(transcribeAudio ? { onTranscribeAudio: transcribeAudio } : {})}
            />
          )}

          {activeTab === "advisor" && (
            <AdvisorView
              setup={setup}
              plans={plans}
              routing={routing}
              mode={mode}
              activeResult={whatIfResult}
              activeSchedule={displayedSchedule}
              fixResult={fixResult}
              pendingAutoFix={pendingAutoFix}
              targetFixMonth={targetFixMonth}
              hasPreviewApplied={Boolean(previewFix || solverPreview)}
              onAutoFixConsumed={() => setPendingAutoFix(false)}
              onResult={(res) => {
                setWhatIfResult(res);
                setFixResult(null);
                setPreviewFix(null);
                setSolverPreview(null);
                setTargetFixMonth(null);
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
              onPreviewOption={(opt) => {
                setPreviewFix(null);
                setSolverPreview(opt);
              }}
              onOpenOverview={() => navigateToTab("overview")}
              {...(transcribeAudio ? { onTranscribeAudio: transcribeAudio } : {})}
            />
          )}

          {activeTab === "behind" && (
            <BehindView
              setup={setup}
              plans={plans}
              routing={routing}
              mode={mode}
              onPreviewProposal={(opt) => {
                setPreviewFix(null);
                setSolverPreview(opt);
                navigateToTab("overview");
              }}
              onOpenSettings={() => navigateToTab("settings")}
            />
          )}

          {activeTab === "wishlist" && (
            <WishlistView
              setup={setup}
              plans={plans}
              routing={routing}
              mode={mode}
              language={language === "auto" ? "en" : language}
              onOpenSettings={() => navigateToTab("settings")}
              {...(transcribeAudio ? { onTranscribeAudio: transcribeAudio } : {})}
            />
          )}

          {activeTab === "settings" && (
            <SettingsView
              publishableKey={publishableKey}
              devBypassAuth={devBypassAuth}
              mode={mode}
              proxyStatus={proxyStatus}
              language={language}
              onLanguageChange={handleLanguageChange}
              letterLanguage={letterLanguage}
              onLetterLanguageChange={handleLetterLanguageChange}
              t={t}
              setup={setup}
              onApplySetup={(nextSetup) => {
                setSetup(nextSetup);
                setWhatIfResult(null);
                void persistState(nextSetup, plans);
              }}
              showEvalSlide={showEvalSlide}
              onToggleEvalSlide={() => setShowEvalSlide((v) => !v)}
              onLoadSampleSetup={handleLoadSampleSetup}
              onLoadSampleFixture={handleLoadSampleFixture}
              storageStatus={storageStatus}
              isEncrypted={activePassphrase !== null}
              storageError={storageError}
              onUnlock={handleUnlock}
              onEnableEncryption={handleEnableEncryption}
              onDisableEncryption={handleDisableEncryption}
              onClearData={handleClearData}
            />
          )}
        </>
      )}
      </AppShell>
    </I18nProvider>
  );
}
