import type { ReactNode } from "react";
import { SignInButton } from "@clerk/clerk-react";
import type { Translator } from "../i18n";
import type { AppLanguage } from "../i18n/config";
import type { ThemeMode } from "../theme";
import { LanguageSwitcher } from "../components/LanguageSwitcher";
import { Button, Card, Mascot } from "../components/ui";

export interface SignInLandingProps {
  theme: ThemeMode;
  onToggleTheme: () => void;
  language: AppLanguage;
  onLanguageChange: (lang: AppLanguage) => void;
  t: Translator;
  onEnterSampleMode: () => void;
  loading?: boolean;
  /** Optional slot override used in SSR unit tests where `<ClerkProvider>` is omitted. */
  signInCtaSlot?: ReactNode;
}

/**
 * Centered, 360px-safe, Day/Night theme-aware sign-in gate shown when Clerk is
 * configured (`VITE_CLERK_PUBLISHABLE_KEY` set and dev bypass inactive) and the
 * user has not signed in or explicitly chosen offline Sample mode yet.
 */
export function SignInLanding({
  theme,
  onToggleTheme,
  language,
  onLanguageChange,
  t,
  onEnterSampleMode,
  loading = false,
  signInCtaSlot,
}: SignInLandingProps) {
  const themeTooltip =
    theme === "dark" ? t("header.switchToDay") : t("header.switchToNight");

  return (
    <div
      data-theme={theme}
      className="flex min-h-screen flex-col items-center justify-center overflow-x-hidden bg-[var(--bg-app)] px-3 py-6 text-[var(--text-primary)] sm:px-6"
    >
      <div className="w-full max-w-md space-y-3">
        <div className="flex flex-wrap items-center justify-end gap-2">
          <LanguageSwitcher
            language={language}
            onLanguageChange={onLanguageChange}
            t={t}
          />
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={themeTooltip}
            title={themeTooltip}
            className="sm-press inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 rounded-xl border border-[var(--sm-border-strong)] bg-[var(--bg-surface)] px-2.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--sm-surface-soft)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]"
          >
            <span>
              {theme === "dark" ? t("header.dayLabel") : t("header.nightLabel")}
            </span>
          </button>
        </div>

        <main aria-label={t("signIn.title")}>
          <Card radius="xl" className="sm-fade-up w-full space-y-5">
            <div className="flex flex-col items-center gap-3 text-center">
              <Mascot mood={loading ? "resting" : "happy"} size={58} />
              <div className="space-y-1">
                <h1 className="text-2xl font-extrabold tracking-tight text-[var(--sm-ink)]">
                  {t("common.appName")}
                </h1>
                <p className="text-xs font-medium text-[var(--sm-ink-muted)] sm:text-sm">
                  {t("header.tagline")}
                </p>
              </div>
            </div>

            {loading ? (
              <div
                role="status"
                aria-live="polite"
                className="space-y-2 rounded-2xl border border-[var(--sm-border)] bg-[var(--sm-surface-soft)] px-4 py-4 text-center"
              >
                <p className="text-sm font-semibold text-[var(--sm-ink)]">
                  {t("signIn.checkingSession")}
                </p>
                <div className="sm-skeleton mx-auto h-3 w-40 rounded-full" />
              </div>
            ) : (
              <div className="space-y-4">
                <div className="space-y-1 text-center">
                  <h2 className="text-lg font-bold text-[var(--sm-ink)]">
                    {t("signIn.title")}
                  </h2>
                  <p className="text-xs leading-relaxed text-[var(--sm-ink-muted)] sm:text-sm">
                    {t("signIn.subtitle")}
                  </p>
                </div>

                <div className="space-y-2.5">
                  {signInCtaSlot ?? (
                    <SignInButton mode="modal">
                      <Button type="button" variant="primary" className="w-full">
                        {t("signIn.primaryCta")}
                      </Button>
                    </SignInButton>
                  )}

                  <Button
                    type="button"
                    variant="secondary"
                    className="w-full"
                    onClick={onEnterSampleMode}
                  >
                    {t("signIn.trySampleCta")}
                  </Button>
                </div>

                <p className="border-t border-[var(--sm-border)] pt-3 text-center text-[11px] leading-relaxed text-[var(--sm-ink-subtle)]">
                  {t("signIn.footerNote")}
                </p>
              </div>
            )}
          </Card>
        </main>
      </div>
    </div>
  );
}
