import { LANGUAGES_CONFIG, type AppLanguage } from "../i18n/config";
import type { Translator } from "../i18n";

interface LanguageSwitcherProps {
  language: AppLanguage;
  onLanguageChange: (lang: AppLanguage) => void;
  t: Translator;
  variant?: "header" | "settings";
}

/**
 * Small language control used in the header AND Settings (I18N-04).
 * A native <select> keeps 360px layout safe (no overflow/clipping) and works
 * by keyboard. Beta languages carry a visible "Beta" label.
 */
export function LanguageSwitcher({
  language,
  onLanguageChange,
  t,
  variant = "header",
}: LanguageSwitcherProps) {
  const labelId =
    variant === "header" ? "language-switcher-header" : "language-switcher-settings";

  return (
    <div
      className={`inline-flex items-center gap-1.5 ${
        variant === "settings" ? "w-full sm:w-auto" : ""
      }`}
    >
      <label
        id={labelId}
        htmlFor={`${labelId}-select`}
        className={`text-xs font-semibold text-[var(--text-secondary)] ${
          variant === "settings" ? "text-sm" : "sr-only"
        }`}
      >
        {t("common.languageLabel")}
      </label>
      <select
        id={`${labelId}-select`}
        aria-labelledby={labelId}
        value={language}
        onChange={(e) => onLanguageChange(e.target.value as AppLanguage)}
        className="sm-press min-h-[40px] max-w-[150px] rounded-xl border border-[var(--sm-border-strong)] bg-[var(--bg-surface)] px-2 text-xs font-semibold text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] sm:max-w-none"
      >
        {LANGUAGES_CONFIG.map((entry) => (
          <option key={entry.id} value={entry.id}>
            {entry.id === "auto"
              ? t("common.autoLanguageLabel")
              : `${entry.nativeLabel}${entry.beta ? ` (${t("common.betaLabel")})` : ""}`}
          </option>
        ))}
      </select>
    </div>
  );
}
