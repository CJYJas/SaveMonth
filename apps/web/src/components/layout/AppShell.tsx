import type { ReactNode } from "react";
import type { AppMode } from "../../auth/AuthControls";
import type { ThemeMode } from "../../theme";
import type { AppLanguage } from "../../i18n/config";
import type { Translator } from "../../i18n";
import { LanguageSwitcher } from "../LanguageSwitcher";
import { Mascot } from "../ui";

export type AppTab =
  | "home"
  | "overview"
  | "plans"
  | "advisor"
  | "wishlist"
  | "behind"
  | "settings";
export type ProxyReachability =
  | "sample"
  | "checking"
  | "connected"
  | "unreachable";

interface NavItem {
  id: AppTab;
  route: string;
  labelKey: string;
  mobileLabelKey: string;
  descriptionKey: string;
  secondary?: boolean;
}

export const NAV_ITEMS: readonly NavItem[] = [
  {
    id: "home",
    route: "/app",
    labelKey: "nav.homeFull",
    mobileLabelKey: "nav.home",
    descriptionKey: "nav.homeDesc",
  },
  {
    id: "overview",
    route: "/app/overview",
    labelKey: "nav.overview",
    mobileLabelKey: "nav.overview",
    descriptionKey: "nav.overviewDesc",
  },
  {
    id: "plans",
    route: "/app/plans",
    labelKey: "nav.plans",
    mobileLabelKey: "nav.plans",
    descriptionKey: "nav.plansDesc",
  },
  {
    id: "advisor",
    route: "/app/advisor",
    labelKey: "nav.advisor",
    mobileLabelKey: "nav.advisor",
    descriptionKey: "nav.advisorDesc",
  },
  {
    id: "wishlist",
    route: "/app/wishlist",
    labelKey: "nav.wishlist",
    mobileLabelKey: "nav.wishlist",
    descriptionKey: "nav.wishlistDesc",
  },
  {
    id: "behind",
    route: "/app/behind",
    labelKey: "nav.behindFull",
    mobileLabelKey: "nav.behind",
    descriptionKey: "nav.behindDesc",
    secondary: true,
  },
  {
    id: "settings",
    route: "/app/settings",
    labelKey: "nav.settings",
    mobileLabelKey: "nav.settings",
    descriptionKey: "nav.settingsDesc",
  },
];

export function tabFromPathname(pathname: string): AppTab {
  const clean = pathname.replace(/\/+$/, "") || "/";
  if (clean === "/" || clean === "/app") {
    return "home";
  }
  const found = NAV_ITEMS.find((item) => item.route === clean);
  return found ? found.id : "home";
}

export function routeForTab(tab: AppTab): string {
  return NAV_ITEMS.find((item) => item.id === tab)?.route ?? "/app";
}

function NavIcon({ tab }: { tab: AppTab }) {
  switch (tab) {
    case "home":
      return (
        <svg viewBox="0 0 20 20" className="h-5 w-5 shrink-0" fill="none" aria-hidden="true">
          <path
            d="M3.5 9.5 10 4l6.5 5.5v6a1.5 1.5 0 0 1-1.5 1.5H5a1.5 1.5 0 0 1-1.5-1.5v-6Z"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
          <path d="M8 17v-4.5h4V17" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
        </svg>
      );
    case "overview":
      return (
        <svg viewBox="0 0 20 20" className="h-5 w-5 shrink-0" fill="none" aria-hidden="true">
          <rect x="2.5" y="3" width="6.5" height="6" rx="1.5" stroke="currentColor" strokeWidth="1.6" />
          <rect x="11" y="3" width="6.5" height="6" rx="1.5" stroke="currentColor" strokeWidth="1.6" />
          <rect x="2.5" y="11" width="6.5" height="6" rx="1.5" stroke="currentColor" strokeWidth="1.6" />
          <rect x="11" y="11" width="6.5" height="6" rx="1.5" stroke="currentColor" strokeWidth="1.6" />
        </svg>
      );
    case "plans":
      return (
        <svg viewBox="0 0 20 20" className="h-5 w-5 shrink-0" fill="none" aria-hidden="true">
          <rect x="3" y="3" width="14" height="14" rx="2.5" stroke="currentColor" strokeWidth="1.6" />
          <path d="M6.5 7.5h7M6.5 10.5h7M6.5 13.5h4.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
      );
    case "advisor":
      return (
        <svg viewBox="0 0 20 20" className="h-5 w-5 shrink-0" fill="none" aria-hidden="true">
          <path
            d="M4 5.5A2.5 2.5 0 0 1 6.5 3h7A2.5 2.5 0 0 1 16 5.5v5.5a2.5 2.5 0 0 1-2.5 2.5H9l-3.5 3v-3A2.5 2.5 0 0 1 4 11V5.5Z"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
          <circle cx="8" cy="8.2" r="0.9" fill="currentColor" />
          <circle cx="12" cy="8.2" r="0.9" fill="currentColor" />
        </svg>
      );
    case "wishlist":
      return (
        <svg viewBox="0 0 20 20" className="h-5 w-5 shrink-0" fill="none" aria-hidden="true">
          <path
            d="M4.5 5.5h11M4.5 10h8M4.5 14.5h6M14.5 11.5l1.5 1.5 2.5-3"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );
    case "behind":
      return (
        <svg viewBox="0 0 20 20" className="h-5 w-5 shrink-0" fill="none" aria-hidden="true">
          <circle cx="10" cy="10" r="7" stroke="currentColor" strokeWidth="1.6" />
          <path
            d="M10 6.2v4.1l2.8 1.7"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );
    case "settings":
      return (
        <svg viewBox="0 0 20 20" className="h-5 w-5 shrink-0" fill="none" aria-hidden="true">
          <circle cx="10" cy="10" r="2.7" stroke="currentColor" strokeWidth="1.6" />
          <path
            d="M10 3v1.8M10 15.2V17M3 10h1.8M15.2 10H17M5.05 5.05l1.28 1.28M13.67 13.67l1.28 1.28M14.95 5.05l-1.28 1.28M6.33 13.67l-1.28 1.28"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
        </svg>
      );
  }
}

function ThemeIcon({ theme }: { theme: ThemeMode }) {
  if (theme === "dark") {
    return (
      <svg viewBox="0 0 20 20" className="h-5 w-5" fill="none" aria-hidden="true">
        <circle cx="10" cy="10" r="3.6" stroke="currentColor" strokeWidth="1.7" />
        <path
          d="M10 2.5v1.8M10 15.7v1.8M2.5 10h1.8M15.7 10h1.8M4.7 4.7l1.3 1.3M14 14l1.3 1.3M15.3 4.7 14 6M6 14l-1.3 1.3"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinecap="round"
        />
      </svg>
    );
  }

  return (
    <svg viewBox="0 0 20 20" className="h-5 w-5" fill="none" aria-hidden="true">
      <path
        d="M15.6 12.7A6.5 6.5 0 0 1 7.3 4.4a6.5 6.5 0 1 0 8.3 8.3Z"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function HeaderStatusPill({
  mode,
  proxyStatus,
  t,
}: {
  mode: AppMode;
  proxyStatus: ProxyReachability;
  t: Translator;
}) {
  if (mode === "sample") {
    return (
      <span
        className="inline-flex items-center gap-1.5 rounded-full border border-[var(--sm-accent-border)] bg-[var(--sm-accent-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--sm-accent-soft-ink)] sm:px-2.5 sm:py-1"
        title={t("header.sampleTitle")}
      >
        <span className="h-2 w-2 shrink-0 rounded-full bg-[var(--sm-accent)]" />
        <span className="sm:hidden">{t("header.sampleBadge")}</span>
        <span className="hidden sm:inline">{t("header.sampleDesktop")}</span>
      </span>
    );
  }

  const shortLabel =
    proxyStatus === "connected"
      ? t("header.liveOkShort")
      : proxyStatus === "checking"
        ? t("header.liveCheckingShort")
        : t("header.liveOffShort");

  const label =
    proxyStatus === "connected"
      ? t("header.liveOkLong")
      : proxyStatus === "checking"
        ? t("header.liveCheckingLong")
        : t("header.liveOffLong");

  const tone =
    proxyStatus === "connected"
      ? "border-[var(--sm-green-border)] bg-[var(--sm-green-bg)] text-[var(--sm-green-ink)]"
      : proxyStatus === "checking"
        ? "border-[var(--sm-border)] bg-[var(--sm-surface-soft)] text-[var(--sm-ink-muted)]"
        : "border-[var(--sm-red-border)] bg-[var(--sm-red-bg)] text-[var(--sm-red-ink)]";

  const dot =
    proxyStatus === "connected"
      ? "bg-[var(--sm-green-ink)]"
      : proxyStatus === "checking"
        ? "bg-[var(--sm-ink-subtle)]"
        : "bg-[var(--sm-red-ink)]";

  return (
    <span
      title={label}
      className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-semibold sm:px-2.5 sm:py-1 ${tone}`}
    >
      <span className={`h-2 w-2 shrink-0 rounded-full ${dot}`} />
      <span className="sm:hidden">{shortLabel}</span>
      <span className="hidden sm:inline">{label}</span>
    </span>
  );
}

interface AppShellProps {
  activeTab: AppTab;
  onTabChange: (tab: AppTab) => void;
  theme: ThemeMode;
  onToggleTheme: () => void;
  mode: AppMode;
  proxyStatus: ProxyReachability;
  headerAuth: ReactNode;
  sidebarFooter?: ReactNode;
  badges?: Partial<Record<AppTab, string>>;
  language: AppLanguage;
  onLanguageChange: (lang: AppLanguage) => void;
  t: Translator;
  children: ReactNode;
}

/**
 * Adaptive SafeMonth shell:
 * - Sticky top header across mobile and desktop
 * - Left sidebar on >=768px (`md:flex`)
 * - Fixed 64px bottom tab bar on <768px (`md:hidden`)
 */
export function AppShell({
  activeTab,
  onTabChange,
  theme,
  onToggleTheme,
  mode,
  proxyStatus,
  headerAuth,
  sidebarFooter,
  badges,
  language,
  onLanguageChange,
  t,
  children,
}: AppShellProps) {
  const primaryNav = NAV_ITEMS.filter((item) => !item.secondary);
  const themeTooltip =
    theme === "dark" ? t("header.switchToDay") : t("header.switchToNight");

  return (
    <div className="min-h-screen overflow-x-hidden bg-[var(--bg-app)] text-[var(--text-primary)]">
      <header className="sticky top-0 z-30 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 backdrop-blur">
        <div className="mx-auto flex min-h-16 w-full max-w-7xl flex-wrap items-center justify-between gap-2 px-3 py-2 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-2.5">
            <Mascot mood="happy" size={38} />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-lg font-extrabold tracking-tight text-[var(--text-primary)] sm:text-xl">
                  {t("common.appName")}
                </h1>
                <HeaderStatusPill
                  mode={mode}
                  proxyStatus={proxyStatus}
                  t={t}
                />
              </div>
              <p className="hidden text-xs text-[var(--text-secondary)] sm:block">
                {t("header.tagline")}
              </p>
            </div>
          </div>

          <div className="flex max-w-full flex-wrap items-center gap-1.5 sm:gap-2">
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
              <ThemeIcon theme={theme} />
              <span className="hidden lg:inline">
                {theme === "dark" ? t("header.dayLabel") : t("header.nightLabel")}
              </span>
            </button>

            {headerAuth}
          </div>
        </div>
      </header>

      <div className="mx-auto flex w-full max-w-7xl gap-6 px-4 py-5 sm:px-6 md:py-7 lg:px-8">
        <aside
          aria-label={t("nav.primaryAria")}
          className="hidden w-56 shrink-0 flex-col justify-between gap-4 md:flex lg:w-60"
        >
          <div className="sticky top-22 space-y-4">
            <nav className="space-y-1.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5 shadow-[var(--sm-shadow-card)]">
              {primaryNav.map((item) => {
                const isActive = activeTab === item.id;
                const badge = badges?.[item.id];
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-current={isActive ? "page" : undefined}
                    onClick={() => onTabChange(item.id)}
                    className={`sm-press flex min-h-[44px] w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] ${
                      isActive
                        ? "bg-[var(--sm-accent)] text-[var(--sm-accent-ink)] shadow-xs"
                        : "text-[var(--text-primary)] hover:bg-[var(--sm-surface-soft)]"
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-2.5">
                      <NavIcon tab={item.id} />
                      <span className="truncate">{t(item.labelKey)}</span>
                    </span>
                    {badge && (
                      <span
                        className={`sm-num shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold ${
                          isActive
                            ? "bg-[var(--sm-accent-ink)]/15 text-[var(--sm-accent-ink)]"
                            : "bg-[var(--sm-surface-soft)] text-[var(--text-secondary)]"
                        }`}
                      >
                        {badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>

            {sidebarFooter}
          </div>
        </aside>

        <main className="min-w-0 flex-1 pb-24 md:pb-8">{children}</main>
      </div>

      <nav
        aria-label={t("nav.mobileAria")}
        className="fixed inset-x-0 bottom-0 z-30 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
      >
        <div className="grid h-16 grid-cols-6 items-center px-1">
          {primaryNav.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={isActive ? "page" : undefined}
                onClick={() => onTabChange(item.id)}
                className={`flex min-h-[44px] min-w-0 flex-col items-center justify-center gap-0.5 rounded-xl px-0.5 text-[10px] font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] sm:text-[11px] ${
                  isActive
                    ? "text-[var(--accent-primary)]"
                    : "text-[var(--text-secondary)]"
                }`}
              >
                <NavIcon tab={item.id} />
                <span className="w-full truncate text-center">
                  {t(item.mobileLabelKey)}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
