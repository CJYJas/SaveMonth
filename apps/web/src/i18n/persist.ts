import type { AppLanguage } from "./config";
import { DEFAULT_LANGUAGE, isAppLanguage } from "./config";

const STORAGE_KEY = "safemonth.language";

/**
 * Resolve the initial language: stored value first (IndexedDB-backed via the
 * web local store; localStorage here is only the synchronous cache), then
 * navigator.language, then English. Never calls the network.
 */
export function resolveInitialLanguage(
  stored: string | null,
  navigatorLanguage?: string,
): AppLanguage {
  if (stored && isAppLanguage(stored)) return stored;
  if (navigatorLanguage) return languageForNavigator(navigatorLanguage);
  return DEFAULT_LANGUAGE;
}

/** navigator.language → language id. Only "ms*" gets a non-English default. */
export function languageForNavigator(tag: string | undefined): AppLanguage {
  if (tag && tag.toLowerCase().startsWith("ms")) return "ms";
  return DEFAULT_LANGUAGE;
}

export function readStoredLanguageSync(): string | null {
  try {
    return window.localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

export function writeStoredLanguageSync(lang: AppLanguage) {
  try {
    window.localStorage.setItem(STORAGE_KEY, lang);
  } catch {
    // Storage unavailable (private mode etc.); in-memory only.
  }
}

export function applyDocumentLanguage(lang: AppLanguage) {
  if (typeof document === "undefined") return;
  const htmlLang =
    lang === "auto" ? DEFAULT_LANGUAGE : lang;
  document.documentElement.lang = htmlLang;
}
