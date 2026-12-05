import { useEffect } from "react";
import type { Setup } from "@safemonth/core";
import type { AppMode } from "../../auth/AuthControls";
import type { AppLanguage } from "../../i18n/config";
import { LANGUAGES_CONFIG } from "../../i18n/config";
import type { Translator } from "../../i18n";
import { SAMPLE_EVAL_REPORT } from "../../sample/sampleEvalReport";
import type { ProxyReachability } from "../layout/AppShell";
import { EvalSummarySlide } from "../EvalSummarySlide";
import { LanguageSwitcher } from "../LanguageSwitcher";
import { PageHelpButton } from "../PageHelpButton";
import { SetupForm } from "../SetupForm";
import { StorageControls } from "../StorageControls";
import { Button, Card, Notice } from "../ui";

interface SettingsViewProps {
  publishableKey: string | undefined;
  devBypassAuth: boolean;
  mode: AppMode;
  proxyStatus: ProxyReachability;
  language: AppLanguage;
  onLanguageChange: (lang: AppLanguage) => void;
  letterLanguage: "en" | "ms";
  onLetterLanguageChange: (lang: "en" | "ms") => void;
  t: Translator;
  setup: Setup | null;
  onApplySetup: (setup: Setup) => void;
  showEvalSlide: boolean;
  onToggleEvalSlide: () => void;
  onLoadSampleSetup: () => void;
  onLoadSampleFixture: () => void;
  storageStatus: "loading" | "empty" | "locked" | "ready" | "error";
  isEncrypted: boolean;
  storageError: string | null;
  onUnlock: (passphrase: string) => Promise<void>;
  onEnableEncryption: (passphrase: string) => Promise<void>;
  onDisableEncryption: () => Promise<void>;
  onClearData: () => Promise<void>;
  persistenceBlocked?: boolean | undefined;
  onReturnToSignIn?: (() => void) | undefined;
  onReopenChecklist?: (() => void) | undefined;
}

/** Settings tab: Monthly Budget Setup, Access / Proxy status, Demo Rehearsal, and Device Storage. */
export function SettingsView({
  publishableKey,
  devBypassAuth,
  mode,
  proxyStatus,
  language,
  onLanguageChange,
  letterLanguage,
  onLetterLanguageChange,
  t,
  setup,
  onApplySetup,
  showEvalSlide,
  onToggleEvalSlide,
  onLoadSampleSetup,
  onLoadSampleFixture,
  storageStatus,
  isEncrypted,
  storageError,
  onUnlock,
  onEnableEncryption,
  onDisableEncryption,
  onClearData,
  persistenceBlocked = false,
  onReturnToSignIn,
  onReopenChecklist,
}: SettingsViewProps) {
  const hasClerk = Boolean(publishableKey?.trim());

  useEffect(() => {
    if (!showEvalSlide || typeof window === "undefined") return;
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        onToggleEvalSlide();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [showEvalSlide, onToggleEvalSlide]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h1 className="text-xl font-extrabold tracking-tight text-[var(--sm-ink)] sm:text-2xl">
            {t("nav.settings")}
          </h1>
          <p className="mt-0.5 text-xs text-[var(--sm-ink-muted)] sm:text-sm">
            {t("firstRun.settingsEmptyDesc")}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {onReopenChecklist && (
            <Button
              type="button"
              variant="secondary"
              compact
              onClick={onReopenChecklist}
            >
              {t("firstRun.reopenChecklistBtn")}
            </Button>
          )}
          <PageHelpButton page="settings" />
        </div>
      </div>

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
        <SetupForm setup={setup} onApply={onApplySetup} />

        <div className="space-y-6">
          <Card radius="xl" className="space-y-3">
            <h2 className="text-lg font-bold text-[var(--sm-ink)]">
              {t("settings.languageHeading")}
            </h2>
            <LanguageSwitcher
              language={language}
              onLanguageChange={onLanguageChange}
              t={t}
              variant="settings"
            />
            <p className="text-xs text-[var(--sm-ink-muted)]">
              {t("settings.languageHint")}
            </p>
            <div className="border-t border-[var(--sm-border)] pt-3">
              <h3 className="text-sm font-bold text-[var(--sm-ink)]">
                {t("settings.letterLanguageHeading")}
              </h3>
              <p className="mt-1 text-xs text-[var(--sm-ink-muted)]">
                {t("settings.letterLanguageHint")}
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                {(
                  [
                    ["en", "English"],
                    ["ms", "Bahasa Melayu"],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={letterLanguage === id}
                    onClick={() => onLetterLanguageChange(id)}
                    className={`sm-press min-h-[40px] rounded-xl border px-3 text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] ${
                      letterLanguage === id
                        ? "border-[var(--sm-accent-border)] bg-[var(--sm-accent-soft)] text-[var(--sm-accent-soft-ink)]"
                        : "border-[var(--sm-border-strong)] bg-[var(--bg-surface)] text-[var(--text-primary)]"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {(language === "zh" || language === "ta") && (
                <Notice tone="info">
                  {t("settings.bankNoteZhTa")}
                </Notice>
              )}
            </div>
            {/* Per-language model capability flags (probe-gated). */}
            <p className="text-[11px] text-[var(--sm-ink-subtle,theme(colors.slate.400))]">
              {LANGUAGES_CONFIG.filter((l) => l.id !== "auto")
                .map(
                  (l) =>
                    `${l.nativeLabel}: ${l.beta ? t("common.betaLabel") : t("settings.okBadge")}`,
                )
                .join(" · ")}
            </p>
          </Card>

          <Card radius="xl" className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-bold text-[var(--sm-ink)]">
                {t("settings.proxyHeading")}
              </h2>
              <span className="rounded-full border border-[var(--sm-border)] bg-[var(--sm-surface-soft)] px-2.5 py-0.5 text-xs font-semibold text-[var(--sm-ink)]">
                {mode === "live"
                  ? t("common.liveModeLabel")
                  : t("common.sampleModeLabel")}
              </span>
            </div>

            {mode === "sample" ? (
              <Notice tone="info">
                {t("settings.sampleOfflineNotice")}
              </Notice>
            ) : (
              <Notice
                tone={proxyStatus === "connected" ? "success" : "warning"}
              >
                {proxyStatus === "connected"
                  ? t("settings.proxyConnectedNotice")
                  : proxyStatus === "checking"
                    ? t("settings.proxyCheckingNotice")
                    : t("settings.proxyUnreachableNotice")}
              </Notice>
            )}

            {import.meta.env.DEV &&
              !import.meta.env.PROD &&
              !hasClerk &&
              devBypassAuth && (
                <Notice tone="warning">
                  Local dev auth bypass is active (<code>DEV_BYPASS_AUTH</code>).
                  Clerk JWT remains mandatory in production deployments.
                </Notice>
              )}

            {!hasClerk &&
              (!import.meta.env.DEV || import.meta.env.PROD || !devBypassAuth) && (
                <Notice tone="info">
                  {t("settings.clerkMissingNotice")}
                </Notice>
              )}
          </Card>

          {mode === "sample" && (
            <Card tone="accent" radius="xl" className="space-y-3">
              <div>
                <h2 className="text-base font-bold text-[var(--sm-accent-soft-ink)]">
                  {t("settings.demoHeading")}
                </h2>
                <p className="mt-1 text-xs text-[var(--sm-ink-muted)]">
                  {t("settings.demoSubtitle")}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="primary"
                  compact
                  onClick={onLoadSampleFixture}
                >
                  {t("settings.loadFixtureF")}
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  compact
                  onClick={onLoadSampleSetup}
                >
                  {t("settings.loadSampleSetup")}
                </Button>
                <Button
                  type="button"
                  variant="soft"
                  compact
                  onClick={onToggleEvalSlide}
                >
                  {showEvalSlide
                    ? t("settings.hideEvalSlide")
                    : t("settings.showEvalSlide")}
                </Button>
              </div>
            </Card>
          )}

          {persistenceBlocked && (
            <Notice tone="info">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span>{t("settings.sampleStorageBlocked")}</span>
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
          )}

          <StorageControls
            storageStatus={storageStatus}
            isEncrypted={isEncrypted}
            errorMessage={storageError}
            persistenceBlocked={persistenceBlocked}
            onUnlock={onUnlock}
            onEnableEncryption={onEnableEncryption}
            onDisableEncryption={onDisableEncryption}
            onClearData={onClearData}
          />
        </div>
      </div>

      {showEvalSlide && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={t("settings.evalDialogAria")}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs"
          onClick={onToggleEvalSlide}
        >
          <div
            className="max-h-[90vh] w-full max-w-5xl overflow-y-auto rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-app)] p-4 shadow-2xl sm:p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex items-center justify-between gap-2">
              <span className="text-xs font-bold uppercase tracking-wide text-[var(--sm-ink-muted)]">
                {t("settings.evalBanner")}
              </span>
              <Button
                type="button"
                variant="secondary"
                compact
                onClick={onToggleEvalSlide}
              >
                {t("settings.closeEvalSlide")}
              </Button>
            </div>
            <EvalSummarySlide report={SAMPLE_EVAL_REPORT} />
          </div>
        </div>
      )}
    </div>
  );
}
