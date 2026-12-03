/**
 * Output-language plumbing (AI_SPEC "Multilingual AI output").
 * The language instruction is always a SUFFIX on the last user message; the
 * system prompt and tool definitions stay English and unchanged (stable prefix).
 */
export type OutputLanguage = "en" | "ms" | "zh" | "ta";

export const OUTPUT_LANGUAGE_NAMES: Record<OutputLanguage, string> = {
  en: "English",
  ms: "Bahasa Melayu",
  zh: "Mandarin Chinese (simplified)",
  ta: "Tamil",
};

/** "Respond in <language>." — appended at the END of the last user message. */
export function buildOutputLanguageSuffix(lang: OutputLanguage): string {
  return `Respond in ${OUTPUT_LANGUAGE_NAMES[lang]}.`;
}

function hasTamilScript(text: string): boolean {
  return /[\u0B80-\u0BFF]/.test(text);
}

function hasCJKScript(text: string): boolean {
  return /[\u4E00-\u9FFF\u3400-\u4DBF]/.test(text);
}

const MALAY_MARKERS = [
  "saya",
  "nak",
  "saya nak",
  "bulan",
  "bulan depan",
  "tinggal",
  "lagi",
  "beli",
  "bayar",
  "gaji",
  "hutang",
  "dengan",
  "untuk",
  "perbulanan",
  "sebulan",
  "ringgit",
];

function malayScore(lower: string): number {
  let score = 0;
  for (const marker of MALAY_MARKERS) {
    if (lower.includes(marker)) score += 1;
  }
  return score;
}

/** Simple script/word check; no library, deterministic, defaults to English. */
export function detectLanguageFromText(text: string): OutputLanguage {
  if (!text) return "en";
  if (hasTamilScript(text)) return "ta";
  if (hasCJKScript(text)) return "zh";
  const lower = text.toLowerCase();
  if (malayScore(lower) >= 2) return "ms";
  return "en";
}

/**
 * `auto`: prefer the language field from the intent result, else the script
 * check, else English. A fixed setting always wins.
 */
export function resolveOutputLanguage(
  setting: OutputLanguage | "auto",
  intentLanguage: string | null | undefined,
  text: string,
): OutputLanguage {
  if (setting !== "auto") return setting;
  if (intentLanguage && isOutputLanguage(intentLanguage)) {
    return intentLanguage;
  }
  return detectLanguageFromText(text);
}

export function isOutputLanguage(value: unknown): value is OutputLanguage {
  return (
    value === "en" || value === "ms" || value === "zh" || value === "ta"
  );
}
