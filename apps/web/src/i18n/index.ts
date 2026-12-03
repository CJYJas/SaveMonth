import { createContext, useContext } from "react";
import type { AppLanguage, LanguageId } from "./config";
import { DEFAULT_LANGUAGE } from "./config";
import { en, type StringsTable } from "./en";
import { ms } from "./ms";
import { zh } from "./zh";
import { ta } from "./ta";

const TABLES: Record<LanguageId, StringsTable> = { en, ms, zh, ta };

export type StringKey = string; // dotted path into StringsTable, typed via t()

type StringValue = string | ((...args: never[]) => string);

function lookup(table: StringsTable, dotted: string): StringValue | undefined {
  let cursor: unknown = table;
  for (const part of dotted.split(".")) {
    if (
      typeof cursor !== "object" ||
      cursor === null ||
      !(part in (cursor as Record<string, unknown>))
    ) {
      return undefined;
    }
    cursor = (cursor as Record<string, unknown>)[part];
  }
  if (typeof cursor === "string" || typeof cursor === "function") {
    return cursor as StringValue;
  }
  return undefined;
}

/** Dev-only warning when a key is missing from a non-English table. */
function warnMissing(lang: LanguageId, key: string) {
  if (import.meta.env?.DEV) {
    console.warn(`[i18n] missing key "${key}" in "${lang}", using English`);
  }
}

export interface TranslatorOptions {
  /** Force a language (e.g. the letter-language choice). */
  forceLanguage?: LanguageId;
  /** Test hook: pretend these keys are missing from the target table. */
  override?: Record<string, string | undefined>;
}

export type Translator = (key: string, params?: unknown[]) => string;

function makeTranslator(lang: LanguageId, options?: TranslatorOptions): Translator {
  return (key, params) => {
    const target = options?.forceLanguage ?? lang;
    const table = TABLES[target] ?? en;
    let value = lookup(table, key);
    if (options?.override && key in options.override) {
      value = options.override[key];
    }
    // Sensitive-section English fallback while unreviewed.
    if (key.startsWith("sensitive.") && !table.meta.sensitiveReviewed) {
      value = lookup(en, key);
    }
    if (value === undefined) {
      if (target !== "en") warnMissing(target, key);
      value = lookup(en, key);
    }
    if (value === undefined) return key;
    if (typeof value === "function") {
      return (value as (...args: unknown[]) => string)(...(params ?? []));
    }
    return value;
  };
}

const translators = new Map<LanguageId, Translator>();

/** t() for the given UI language; missing keys fall back to English. */
export function createTranslator(
  language: AppLanguage,
  options?: TranslatorOptions,
): Translator {
  const lang: LanguageId = language === "auto" ? "en" : language;
  if (!options) {
    const cached = translators.get(lang);
    if (cached) return cached;
    const t = makeTranslator(lang);
    translators.set(lang, t);
    return t;
  }
  return makeTranslator(lang, options);
}

/** Diff helper for tests: dotted keys present in `en` but missing in `other`. */
export function missingKeys(
  reference: StringsTable,
  other: StringsTable,
): string[] {
  const missing: string[] = [];
  function walk(ref: unknown, oth: unknown, path: string) {
    if (typeof ref === "string" || typeof ref === "function") {
      if (oth === undefined || oth === null) missing.push(path);
      return;
    }
    if (typeof ref !== "object" || ref === null) return;
    for (const key of Object.keys(ref as Record<string, unknown>)) {
      const nextRef = (ref as Record<string, unknown>)[key];
      const nextOth = (oth as Record<string, unknown> | undefined)?.[key];
      walk(nextRef, nextOth, path ? `${path}.${key}` : key);
    }
  }
  walk(reference, other, "");
  return missing;
}

/** Dotted keys of the sensitive (legal/safety) section. */
export function sensitiveKeys(table: StringsTable = en): string[] {
  return Object.keys(table.sensitive);
}

const DEFAULT_EN_TRANSLATOR = createTranslator("en");
const I18nContext = createContext<Translator>(DEFAULT_EN_TRANSLATOR);

export const I18nProvider = I18nContext.Provider;

/** Read active `t()` from React context, or use an explicit `override` / English fallback. */
export function useT(override?: Translator): Translator {
  const ctx = useContext(I18nContext);
  return override ?? ctx;
}

export { DEFAULT_LANGUAGE };
export type { AppLanguage, LanguageId, StringsTable };
