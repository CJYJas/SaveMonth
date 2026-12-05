import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ClerkProvider, useAuth } from "@clerk/clerk-react";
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
  canPersistToDevice,
  ClerkMountedContext,
  isClerkGateEnabled,
  isDevBypassEnabled,
  type TokenGetter,
} from "./auth/AuthControls";
import type { CommitPlansResult } from "./fixApply";
import { SignInLanding } from "./auth/SignInLanding";
import {
  AppShell,
  type AppTab,
  type ProxyReachability,
  routeForTab,
  tabFromPathname,
} from "./components/layout/AppShell";
import { FirstVisitBanner } from "./components/FirstVisitBanner";
import { GetStartedChecklist } from "./components/GetStartedChecklist";
import { RestoredWorkBanner } from "./components/RestoredWorkBanner";
import { nextPlanId } from "./components/PlanForm";
import {
  deriveSetupStatus,
  readWelcomeDismissed,
  writeWelcomeDismissed,
} from "./setupStatus";
import { StorageControls } from "./components/StorageControls";
import { Button, Card, Mascot, Notice } from "./components/ui";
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
  clearAllDrafts,
  createDraftDebouncer,
  hasNonEmptyDrafts,
  loadDraft,
  sanitizeDraftState,
  saveDraft,
  type DraftDebouncer,
  type DraftSections,
} from "./storage/draftStore";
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

export interface AppProps {
  publishableKeyOverride?: string | undefined;
  devBypassOverride?: boolean | undefined;
  clerkAuthOverride?: { isLoaded: boolean; isSignedIn: boolean; userId?: string | null } | undefined;
  signInCtaSlotOverride?: ReactNode | undefined;
  headerAuthOverride?: ReactNode | undefined;
  localStoreOverride?: LocalStorageService | undefined;
}

interface AppSharedUiProps {
  publishableKey: string | undefined;
  devBypassAuth: boolean;
  clerkGateEnabled: boolean;
  initialMode: AppMode;
  clerkSignedIn?: boolean;
  clerkUserId?: string | null | undefined;
  language: AppLanguage;
  letterLanguage: "en" | "ms";
  theme: ThemeMode;
  t: ReturnType<typeof createTranslator>;
  onLanguageChange: (next: AppLanguage) => void;
  onLetterLanguageChange: (next: "en" | "ms") => void;
  onToggleTheme: () => void;
  onReturnToSignIn?: (() => void) | undefined;
  headerAuthOverride?: ReactNode | undefined;
  localStoreOverride?: LocalStorageService | undefined;
}

function AppContent({
  publishableKey,
  devBypassAuth,
  clerkGateEnabled,
  initialMode,
  clerkSignedIn,
  clerkUserId,
  language,
  letterLanguage,
  theme,
  t,
  onLanguageChange,
  onLetterLanguageChange,
  onToggleTheme,
  onReturnToSignIn,
  headerAuthOverride,
  localStoreOverride,
}: AppSharedUiProps) {
  const [mode, setMode] = useState<AppMode>(initialMode);
  const [authSavePrompt, setAuthSavePrompt] = useState(false);
  const clerkSignedInActive = Boolean(clerkSignedIn);
  const persistenceAllowed = canPersistToDevice({
    mode,
    clerkSignedIn: clerkSignedInActive,
    devBypassAuth,
  });
  const canReadDeviceStorage = clerkSignedInActive || devBypassAuth;
  const prevClerkSignedInRef = useRef(clerkSignedIn);
  useEffect(() => {
    if (!prevClerkSignedInRef.current && clerkSignedIn) {
      setMode("live");
      setAuthSavePrompt(false);
    }
    prevClerkSignedInRef.current = clerkSignedIn;
  }, [clerkSignedIn]);

  function handleModeChange(nextMode: AppMode) {
    setAuthSavePrompt(false);
    if (nextMode === "live" && clerkGateEnabled && !clerkSignedInActive) {
      if (onReturnToSignIn) {
        onReturnToSignIn();
      } else {
        setAuthSavePrompt(true);
      }
      return;
    }
    setMode(nextMode);
  }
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
    initialMode === "live" ? "checking" : "sample",
  );
  const [activeTab, setActiveTab] = useState<AppTab>(() =>
    typeof window !== "undefined"
      ? tabFromPathname(window.location.pathname)
      : "home",
  );
  const [pendingAutoFix, setPendingAutoFix] = useState(false);
  const [welcomeDismissed, setWelcomeDismissed] = useState<boolean>(() =>
    readWelcomeDismissed(),
  );
  const [overviewViewed, setOverviewViewed] = useState(false);
  const [checklistReopened, setChecklistReopened] = useState(false);

  const [draftSections, setDraftSections] = useState<DraftSections>({});
  const draftSectionsRef = useRef<DraftSections>({});
  const [draftResetKey, setDraftResetKey] = useState(0);
  const [restoredBannerVisible, setRestoredBannerVisible] = useState(false);
  const [draftNotice, setDraftNotice] = useState<string | null>(null);
  const draftDebouncerRef = useRef<DraftDebouncer | null>(null);
  const draftLoadedKeyRef = useRef<string | null>(null);

  const draftScope =
    mode === "sample"
      ? "sample"
      : clerkUserId
        ? clerkUserId
        : "live-local";
  const canPersistDrafts = mode === "sample" || persistenceAllowed;

  function navigateToTab(nextTab: AppTab) {
    setActiveTab(nextTab);
    if (nextTab === "overview") {
      setOverviewViewed(true);
    }
    if (hasNonEmptyDrafts(draftSectionsRef.current)) {
      const updated = sanitizeDraftState({
        ...draftSectionsRef.current,
        activeTab: nextTab,
      });
      if (JSON.stringify(updated) !== JSON.stringify(draftSectionsRef.current)) {
        draftSectionsRef.current = updated;
        draftDebouncerRef.current?.schedule();
      }
    }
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
  if (localStoreOverride) {
    storageRef.current = localStoreOverride;
  } else if (!storageRef.current) {
    storageRef.current =
      typeof indexedDB !== "undefined"
        ? createLocalStorage()
        : createLocalStorage({
            get: async () => undefined,
            set: async () => {},
            clear: async () => {},
          });
  }

  const [storageStatus, setStorageStatus] = useState<
    "loading" | "empty" | "locked" | "ready" | "error"
  >(canReadDeviceStorage ? "loading" : "empty");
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
    if (!canReadDeviceStorage) {
      setStorageStatus("empty");
      setStorageError(null);
      return;
    }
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
  }, [canReadDeviceStorage]);

  async function persistState(
    nextSetup: Setup | null,
    nextPlans: Plan[],
    passphrase: string | null = activePassphrase,
  ) {
    if (!persistenceAllowed) {
      if (mode === "live" && !clerkSignedInActive && !devBypassAuth) {
        setAuthSavePrompt(true);
      }
      return;
    }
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

  async function handleCommitPlans(nextPlans: Plan[]): Promise<CommitPlansResult> {
    if (mode === "live" && !clerkSignedInActive && !devBypassAuth) {
      setAuthSavePrompt(true);
      return { ok: false, reason: "sign_in_required" };
    }
    if (persistenceAllowed) {
      try {
        await storageRef.current?.save(
          { setup, plans: nextPlans },
          activePassphrase ?? undefined,
        );
        setStorageStatus("ready");
        setStorageError(null);
      } catch (err) {
        if (import.meta.env.DEV) {
          console.error(
            "[SafeMonth] Failed to save applied plans:",
            err instanceof Error ? err.name : "save_failed",
          );
        }
        setStorageError(t("app.saveError"));
        return { ok: false, reason: "save_failed" };
      }
    }
    setPlans(nextPlans);
    setPreviewFix(null);
    setSolverPreview(null);
    return { ok: true };
  }

  async function handleUnlock(passphrase: string) {
    if (!canReadDeviceStorage) {
      setAuthSavePrompt(true);
      return;
    }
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

  async function persistDraftNow(
    overrideSections: DraftSections = draftSectionsRef.current,
    passphraseOverride: string | null = activePassphrase,
  ) {
    if (!canPersistDrafts) return;
    if (mode === "live" && (storageStatus === "loading" || storageStatus === "locked")) {
      return;
    }
    const res = await saveDraft({
      mode,
      scope: draftScope,
      drafts: overrideSections,
      passphrase: passphraseOverride ?? undefined,
      idbStore: storageRef.current?.getKeyValueStore?.(),
    });
    if (!res.ok && res.error) {
      setDraftNotice(t("draft.saveErrorNotice"));
    }
  }

  const persistDraftNowRef = useRef(persistDraftNow);
  persistDraftNowRef.current = persistDraftNow;

  useEffect(() => {
    const debouncer = createDraftDebouncer(() => persistDraftNowRef.current(), 500);
    draftDebouncerRef.current = debouncer;

    function handleVisibilityChange() {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") {
        void debouncer.flush();
      }
    }
    function handlePageHide() {
      void debouncer.flush();
    }

    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", handleVisibilityChange);
    }
    if (typeof window !== "undefined") {
      window.addEventListener("pagehide", handlePageHide);
    }
    return () => {
      debouncer.cancel();
      if (typeof document !== "undefined") {
        document.removeEventListener("visibilitychange", handleVisibilityChange);
      }
      if (typeof window !== "undefined") {
        window.removeEventListener("pagehide", handlePageHide);
      }
    };
  }, []);

  useEffect(() => {
    if (!canPersistDrafts) return;
    if (mode === "live" && (storageStatus === "loading" || storageStatus === "locked")) {
      return;
    }
    const loadKey = `${mode}:${draftScope}:${activePassphrase ?? "plain"}`;
    if (draftLoadedKeyRef.current === loadKey) return;
    draftLoadedKeyRef.current = loadKey;

    let cancelled = false;
    void loadDraft({
      mode,
      scope: draftScope,
      storeLocked: mode === "live" && storageStatus === "locked",
      passphrase: activePassphrase ?? undefined,
      idbStore: storageRef.current?.getKeyValueStore?.(),
    }).then((res) => {
      if (cancelled) return;
      if (res.status === "restored") {
        draftSectionsRef.current = res.drafts;
        setDraftSections(res.drafts);
        setDraftResetKey((k) => k + 1);
        setRestoredBannerVisible(true);
        setDraftNotice(null);
        if (res.drafts.activeTab && res.drafts.activeTab !== activeTab) {
          setActiveTab(res.drafts.activeTab);
        }
      } else if (res.status === "error") {
        setDraftNotice(t("draft.restoreErrorNotice"));
      }
    });
    return () => {
      cancelled = true;
    };
  }, [canPersistDrafts, mode, draftScope, storageStatus, activePassphrase]);

  const handleSectionDraftChange = useCallback(
    <K extends keyof Omit<DraftSections, "activeTab">>(
      section: K,
      data: DraftSections[K],
    ) => {
      const candidate: DraftSections = {
        ...draftSectionsRef.current,
        [section]: data,
      };
      if (hasNonEmptyDrafts(candidate)) {
        candidate.activeTab = activeTab;
      }
      const next = sanitizeDraftState(candidate);
      if (JSON.stringify(next) === JSON.stringify(draftSectionsRef.current)) {
        return;
      }
      draftSectionsRef.current = next;
      if (restoredBannerVisible && !hasNonEmptyDrafts(next)) {
        setRestoredBannerVisible(false);
      }
      draftDebouncerRef.current?.schedule();
    },
    [activeTab, restoredBannerVisible],
  );

  async function handleDiscardDrafts() {
    draftDebouncerRef.current?.cancel();
    draftSectionsRef.current = {};
    setDraftSections({});
    setDraftResetKey((k) => k + 1);
    setRestoredBannerVisible(false);
    setDraftNotice(t("draft.dismissedNotice"));
    await clearAllDrafts({
      scope: draftScope,
      idbStore: storageRef.current?.getKeyValueStore?.(),
    });
  }

  async function handleEnableEncryption(passphrase: string) {
    if (!persistenceAllowed) {
      if (mode === "live" && !clerkSignedInActive && !devBypassAuth) {
        setAuthSavePrompt(true);
      }
      return;
    }
    setActivePassphrase(passphrase);
    await persistState(setup, plans, passphrase);
    await persistDraftNow(draftSectionsRef.current, passphrase);
  }

  async function handleDisableEncryption() {
    if (!persistenceAllowed) {
      if (mode === "live" && !clerkSignedInActive && !devBypassAuth) {
        setAuthSavePrompt(true);
      }
      return;
    }
    setActivePassphrase(null);
    await persistState(setup, plans, null);
    await persistDraftNow(draftSectionsRef.current, null);
  }

  async function handleClearData() {
    draftDebouncerRef.current?.cancel();
    draftSectionsRef.current = {};
    setDraftSections({});
    setDraftResetKey((k) => k + 1);
    setRestoredBannerVisible(false);
    setDraftNotice(null);
    await clearAllDrafts({
      scope: draftScope,
      idbStore: storageRef.current?.getKeyValueStore?.(),
    });
    if (canReadDeviceStorage && persistenceAllowed) {
      await storageRef.current?.clear();
    }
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

  function handleApplySetup(nextSetup: Setup) {
    setSetup(nextSetup);
    setWhatIfResult(null);
    void persistState(nextSetup, plans);
  }

  function handleDismissWelcome() {
    setWelcomeDismissed(true);
    writeWelcomeDismissed(true);
  }

  const setupStatus = deriveSetupStatus(setup);
  const baselineSchedule =
    setup && setupStatus === "complete" ? buildSchedule(setup, plans) : null;
  const effectiveOverviewViewed =
    overviewViewed ||
    (activeTab === "overview" && setupStatus === "complete" && plans.length >= 1);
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
    if (!setup || setupStatus !== "complete" || typeof Worker === "undefined") {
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

  const checklistNode = (
    <GetStartedChecklist
      setupStatus={setupStatus}
      plansCount={plans.length}
      overviewViewed={effectiveOverviewViewed}
      forceShow={checklistReopened}
      onStepBasics={() => navigateToTab("settings")}
      onStepPlans={() => navigateToTab("plans")}
      onStepOverview={() => {
        setOverviewViewed(true);
        navigateToTab("overview");
      }}
      onDismiss={() => setChecklistReopened(false)}
    />
  );

  return (
    <AppShell
      activeTab={activeTab}
      onTabChange={navigateToTab}
      theme={theme}
      onToggleTheme={onToggleTheme}
      mode={mode}
      proxyStatus={proxyStatus}
      badges={navBadges}
      sidebarFooter={sidebarFooter}
      language={language}
      onLanguageChange={onLanguageChange}
      t={t}
      headerAuth={
        headerAuthOverride ?? (
          <AuthControls
            variant="header"
            publishableKey={publishableKey}
            devBypassAuth={devBypassAuth}
            mode={mode}
            onModeChange={handleModeChange}
            onTokenGetterChange={handleTokenGetterChange}
            {...(onReturnToSignIn ? { onReturnToSignIn } : {})}
          />
        )
      }
    >
      {!welcomeDismissed && (
        <FirstVisitBanner
          mode={mode}
          onTrySample={() => {
            if (mode !== "sample") {
              setMode("sample");
            }
            handleLoadSampleFixture();
            handleDismissWelcome();
          }}
          onDismiss={handleDismissWelcome}
        />
      )}
      {mode === "sample" && (
        <div className="mb-4">
          <Notice tone="info">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span>{t("app.sampleTempBanner")}</span>
              {onReturnToSignIn && (
                <Button
                  type="button"
                  variant="secondary"
                  compact
                  onClick={onReturnToSignIn}
                >
                  {t("header.signIn")}
                </Button>
              )}
            </div>
          </Notice>
        </div>
      )}
      {restoredBannerVisible && (
        <RestoredWorkBanner onDiscard={() => void handleDiscardDrafts()} />
      )}
      {draftNotice && (
        <div className="mb-4">
          <Notice tone="info">{draftNotice}</Notice>
        </div>
      )}
      {authSavePrompt && (
        <div className="mb-4">
          <Notice tone="warning">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span>{t("app.signInToSaveNotice")}</span>
              {onReturnToSignIn && (
                <Button
                  type="button"
                  variant="secondary"
                  compact
                  onClick={onReturnToSignIn}
                >
                  {t("header.signIn")}
                </Button>
              )}
            </div>
          </Notice>
        </div>
      )}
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
              key={`home-${draftResetKey}`}
              setup={setup}
              plans={plans}
              schedule={displayedSchedule}
              probabilities={probabilities}
              simulating={simulating}
              mode={mode}
              routing={routing}
              checklist={checklistNode}
              initialDraft={draftSections.home}
              onDraftChange={(d) => handleSectionDraftChange("home", d)}
              onApplySetup={handleApplySetup}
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
              onCommitPlans={handleCommitPlans}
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
              plansCount={plans.length}
              schedule={displayedSchedule}
              probabilities={probabilities}
              simulating={simulating}
              recoveredMonths={recoveredMonths}
              hasPreviewActive={Boolean(
                previewFix || solverPreview || whatIfResult,
              )}
              mode={mode}
              checklist={checklistNode}
              onApplySetup={handleApplySetup}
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
              key={`plans-${draftResetKey}`}
              setup={setup}
              plans={plans}
              routing={routing}
              mode={mode}
              fallbackEnabled={fallbackEnabled}
              nextPlanId={nextPlanId(plans)}
              manualNotice={manualNotice}
              initialDraft={draftSections.planImport}
              onDraftChange={(d) => handleSectionDraftChange("planImport", d)}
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
              key={`advisor-${draftResetKey}`}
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
              initialWhatIfDraft={draftSections.whatIf}
              onWhatIfDraftChange={(d) => handleSectionDraftChange("whatIf", d)}
              initialSolverDraft={draftSections.solver}
              onSolverDraftChange={(d) => handleSectionDraftChange("solver", d)}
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
              onCommitPlans={handleCommitPlans}
              onUndoFixApplied={() => {
                setPreviewFix(null);
                setSolverPreview(null);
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
              onApplySetup={handleApplySetup}
              {...(transcribeAudio ? { onTranscribeAudio: transcribeAudio } : {})}
            />
          )}

          {activeTab === "behind" && (
            <BehindView
              key={`behind-${draftResetKey}`}
              setup={setup}
              plans={plans}
              routing={routing}
              mode={mode}
              initialDraft={draftSections.behind}
              onDraftChange={(d) => handleSectionDraftChange("behind", d)}
              onPreviewProposal={(opt) => {
                setPreviewFix(null);
                setSolverPreview(opt);
                navigateToTab("overview");
              }}
              onOpenSettings={() => navigateToTab("settings")}
              onApplySetup={handleApplySetup}
            />
          )}

          {activeTab === "wishlist" && (
            <WishlistView
              key={`wishlist-${draftResetKey}`}
              setup={setup}
              plans={plans}
              routing={routing}
              mode={mode}
              language={language === "auto" ? "en" : language}
              initialDraft={draftSections.wishlist}
              onDraftChange={(d) => handleSectionDraftChange("wishlist", d)}
              onOpenSettings={() => navigateToTab("settings")}
              onApplySetup={handleApplySetup}
              onCommitPlans={async (nextPlans) => {
                const res = await handleCommitPlans(nextPlans);
                if (res.ok) {
                  setWhatIfResult(null);
                  setManualNotice(null);
                }
                return res;
              }}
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
              onLanguageChange={onLanguageChange}
              letterLanguage={letterLanguage}
              onLetterLanguageChange={onLetterLanguageChange}
              t={t}
              setup={setup}
              onApplySetup={handleApplySetup}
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
              persistenceBlocked={!persistenceAllowed}
              onReopenChecklist={() => {
                setChecklistReopened(true);
                navigateToTab("home");
              }}
              {...(onReturnToSignIn ? { onReturnToSignIn } : {})}
            />
          )}
        </>
      )}
    </AppShell>
  );
}

interface ClerkGatedViewProps {
  isLoaded: boolean;
  isSignedIn: boolean;
  userId?: string | null | undefined;
  publishableKey: string | undefined;
  devBypassAuth: boolean;
  clerkGateEnabled: boolean;
  language: AppLanguage;
  letterLanguage: "en" | "ms";
  theme: ThemeMode;
  t: ReturnType<typeof createTranslator>;
  onLanguageChange: (next: AppLanguage) => void;
  onLetterLanguageChange: (next: "en" | "ms") => void;
  onToggleTheme: () => void;
  signInCtaSlotOverride?: ReactNode | undefined;
  headerAuthOverride?: ReactNode | undefined;
  localStoreOverride?: LocalStorageService | undefined;
}

function ClerkGatedView({
  isLoaded,
  isSignedIn,
  userId,
  publishableKey,
  devBypassAuth,
  clerkGateEnabled,
  language,
  letterLanguage,
  theme,
  t,
  onLanguageChange,
  onLetterLanguageChange,
  onToggleTheme,
  signInCtaSlotOverride,
  headerAuthOverride,
  localStoreOverride,
}: ClerkGatedViewProps) {
  const [guestSampleEntered, setGuestSampleEntered] = useState(false);
  const wasSignedInRef = useRef(isSignedIn);
  const lastSignedInUserIdRef = useRef<string | null | undefined>(userId);

  useEffect(() => {
    if (isSignedIn && userId) {
      lastSignedInUserIdRef.current = userId;
    }
    if (wasSignedInRef.current && !isSignedIn) {
      setGuestSampleEntered(false);
      void clearAllDrafts({
        scope: lastSignedInUserIdRef.current ?? "live-local",
        idbStore: localStoreOverride?.getKeyValueStore?.(),
      });
    } else if (wasSignedInRef.current !== isSignedIn) {
      setGuestSampleEntered(false);
    }
    wasSignedInRef.current = isSignedIn;
  }, [isSignedIn, userId, localStoreOverride]);

  function handleReturnToSignIn() {
    setGuestSampleEntered(false);
    if (
      typeof window !== "undefined" &&
      window.history?.pushState &&
      window.location.pathname !== "/app"
    ) {
      window.history.pushState(null, "", "/app");
    }
  }

  if (!isLoaded) {
    return (
      <SignInLanding
        loading
        theme={theme}
        onToggleTheme={onToggleTheme}
        language={language}
        onLanguageChange={onLanguageChange}
        t={t}
        onEnterSampleMode={() => setGuestSampleEntered(true)}
        {...(signInCtaSlotOverride !== undefined
          ? { signInCtaSlot: signInCtaSlotOverride }
          : {})}
      />
    );
  }

  if (!isSignedIn && !guestSampleEntered) {
    return (
      <SignInLanding
        theme={theme}
        onToggleTheme={onToggleTheme}
        language={language}
        onLanguageChange={onLanguageChange}
        t={t}
        onEnterSampleMode={() => setGuestSampleEntered(true)}
        {...(signInCtaSlotOverride !== undefined
          ? { signInCtaSlot: signInCtaSlotOverride }
          : {})}
      />
    );
  }

  return (
    <AppContent
      publishableKey={publishableKey}
      devBypassAuth={devBypassAuth}
      clerkGateEnabled={clerkGateEnabled}
      initialMode={isSignedIn ? "live" : "sample"}
      clerkSignedIn={isSignedIn}
      clerkUserId={userId}
      language={language}
      letterLanguage={letterLanguage}
      theme={theme}
      t={t}
      onLanguageChange={onLanguageChange}
      onLetterLanguageChange={onLetterLanguageChange}
      onToggleTheme={onToggleTheme}
      {...(!isSignedIn ? { onReturnToSignIn: handleReturnToSignIn } : {})}
      headerAuthOverride={headerAuthOverride}
      localStoreOverride={localStoreOverride}
    />
  );
}

function ClerkLiveGate(props: Omit<ClerkGatedViewProps, "isLoaded" | "isSignedIn">) {
  const { isLoaded, isSignedIn, userId } = useAuth();
  return (
    <ClerkGatedView
      {...props}
      isLoaded={isLoaded}
      isSignedIn={Boolean(isSignedIn)}
      userId={userId}
    />
  );
}

export function App({
  publishableKeyOverride,
  devBypassOverride,
  clerkAuthOverride,
  signInCtaSlotOverride,
  headerAuthOverride,
  localStoreOverride,
}: AppProps) {
  const publishableKey =
    (publishableKeyOverride !== undefined
      ? publishableKeyOverride
      : import.meta.env.VITE_CLERK_PUBLISHABLE_KEY)?.trim() || undefined;
  const devBypassAuth =
    devBypassOverride !== undefined
      ? devBypassOverride
      : isDevBypassEnabled(import.meta.env);
  const clerkGateEnabled = isClerkGateEnabled(publishableKey, devBypassAuth);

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

  const [theme, setTheme] = useState<ThemeMode>(() => resolveInitialTheme());
  const handleToggleTheme = useCallback(() => {
    setTheme((prev) => {
      const next: ThemeMode = prev === "dark" ? "light" : "dark";
      setThemePreference(next);
      return next;
    });
  }, []);

  useEffect(() => {
    applyDocumentLanguage(language);
  }, [language]);

  useEffect(() => {
    applyTheme(theme);
  }, [theme]);

  const sharedUiProps = {
    publishableKey,
    devBypassAuth,
    clerkGateEnabled,
    language,
    letterLanguage,
    theme,
    t,
    onLanguageChange: handleLanguageChange,
    onLetterLanguageChange: handleLetterLanguageChange,
    onToggleTheme: handleToggleTheme,
    localStoreOverride,
  };

  if (clerkGateEnabled) {
    if (clerkAuthOverride) {
      return (
        <I18nProvider value={t}>
          <ClerkGatedView
            {...sharedUiProps}
            isLoaded={clerkAuthOverride.isLoaded}
            isSignedIn={clerkAuthOverride.isSignedIn}
            userId={clerkAuthOverride.userId}
            {...(signInCtaSlotOverride !== undefined
              ? { signInCtaSlotOverride }
              : {})}
            {...(headerAuthOverride !== undefined
              ? { headerAuthOverride }
              : {})}
          />
        </I18nProvider>
      );
    }

    return (
      <I18nProvider value={t}>
        <ClerkProvider publishableKey={publishableKey!}>
          <ClerkMountedContext.Provider value={true}>
            <ClerkLiveGate {...sharedUiProps} />
          </ClerkMountedContext.Provider>
        </ClerkProvider>
      </I18nProvider>
    );
  }

  return (
    <I18nProvider value={t}>
      <AppContent
        {...sharedUiProps}
        initialMode={devBypassAuth ? "live" : "sample"}
        {...(headerAuthOverride !== undefined ? { headerAuthOverride } : {})}
      />
    </I18nProvider>
  );
}
