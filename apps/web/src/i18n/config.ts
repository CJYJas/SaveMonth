/**
 * Languages config (I18N-01). Adding a language later needs only a strings
 * file and an entry here. Capability flags default to false until the probe
 * (pnpm probe:ilmu) verifies the model × language role.
 */
export type LanguageId = "en" | "ms" | "zh" | "ta";

export type AppLanguage = LanguageId | "auto";

export interface LanguageRoleCapabilities {
  reader: boolean;
  agent: boolean;
  constraints: boolean;
  fees: boolean;
  drafter: boolean;
  transcribe: boolean;
  wishlist: boolean;
}

export interface LanguageEntry {
  id: LanguageId | "auto";
  label: string;
  nativeLabel: string;
  beta: boolean;
  /** Intl tag used for month names and <html lang>. */
  intlTag: string | null; // null for "auto"
  capabilities: LanguageRoleCapabilities | null; // null for "auto"
}

const NO_CAPS: LanguageRoleCapabilities = {
  reader: false,
  agent: false,
  constraints: false,
  fees: false,
  drafter: false,
  transcribe: false,
  wishlist: false,
};

export const LANGUAGES_CONFIG: readonly LanguageEntry[] = [
  {
    id: "en",
    label: "English",
    nativeLabel: "English",
    beta: false,
    intlTag: "en-MY",
    capabilities: { ...NO_CAPS },
  },
  {
    id: "ms",
    label: "Bahasa Melayu",
    nativeLabel: "Bahasa Melayu",
    beta: false,
    intlTag: "ms-MY",
    capabilities: { ...NO_CAPS },
  },
  {
    id: "zh",
    label: "Mandarin",
    nativeLabel: "中文（简体）",
    beta: true,
    intlTag: "zh-Hans-MY",
    capabilities: { ...NO_CAPS },
  },
  {
    id: "ta",
    label: "Tamil",
    nativeLabel: "தமிழ்",
    beta: true,
    intlTag: "ta-MY",
    capabilities: { ...NO_CAPS },
  },
  {
    id: "auto",
    label: "Auto",
    nativeLabel: "Auto",
    beta: false,
    intlTag: null,
    capabilities: null,
  },
];

export const DEFAULT_LANGUAGE: AppLanguage = "en";

export function isAppLanguage(value: unknown): value is AppLanguage {
  return (
    value === "en" ||
    value === "ms" ||
    value === "zh" ||
    value === "ta" ||
    value === "auto"
  );
}
