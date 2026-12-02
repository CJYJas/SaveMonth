export type ThemeMode = "light" | "dark";

export const THEME_STORAGE_KEY = "safemonth-theme";

interface StorageReadLike {
  getItem(key: string): string | null;
}

interface StorageWriteLike extends StorageReadLike {
  setItem(key: string, value: string): void;
}

/** Read persisted theme preference from localStorage safely. */
export function readStoredTheme(
  storage?: StorageReadLike | null,
): ThemeMode | null {
  try {
    const store =
      storage !== undefined
        ? storage
        : typeof window !== "undefined"
          ? window.localStorage
          : null;
    const raw = store?.getItem(THEME_STORAGE_KEY);
    return raw === "light" || raw === "dark" ? raw : null;
  } catch {
    return null;
  }
}

/** Resolve initial theme from localStorage or system prefers-color-scheme. */
export function resolveInitialTheme(options?: {
  storage?: StorageReadLike | null;
  prefersDark?: () => boolean;
}): ThemeMode {
  const stored = readStoredTheme(options?.storage);
  if (stored) return stored;

  if (options?.prefersDark) {
    return options.prefersDark() ? "dark" : "light";
  }

  if (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-color-scheme: dark)").matches
  ) {
    return "dark";
  }
  return "light";
}

/** Apply theme attribute onto documentElement so CSS variables update smoothly. */
export function applyTheme(theme: ThemeMode): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  root.dataset.theme = theme;
  root.style.colorScheme = theme;
}

/** Persist theme choice to localStorage and apply it to DOM. */
export function setThemePreference(
  theme: ThemeMode,
  storage?: StorageWriteLike | null,
): void {
  applyTheme(theme);
  try {
    const store =
      storage !== undefined
        ? storage
        : typeof window !== "undefined"
          ? window.localStorage
          : null;
    store?.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // Ignore storage failures (e.g. private browsing restrictions).
  }
}
