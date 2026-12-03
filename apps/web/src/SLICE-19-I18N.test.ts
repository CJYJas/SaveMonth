import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  buildBriefing,
  buildSchedule,
  type Plan,
  type Setup,
  type YearMonth,
} from "@safemonth/core";
import type { ParsedIntent, PlanDraft } from "@safemonth/ai";
import {
  createTranslator,
  I18nProvider,
  missingKeys,
  sensitiveKeys,
} from "./i18n";
import {
  LANGUAGES_CONFIG,
  type AppLanguage,
  type LanguageRoleCapabilities,
} from "./i18n/config";
import { en } from "./i18n/en";
import { ms } from "./i18n/ms";
import { zh } from "./i18n/zh";
import { ta } from "./i18n/ta";
import {
  resolveInitialLanguage,
  languageForNavigator,
} from "./i18n/persist";
import {
  SAMPLE_VERDICT_EXPLANATIONS,
  SAMPLE_LETTER_OPENINGS,
} from "./sample/sampleLanguages";
import { AppShell } from "./components/layout/AppShell";
import { BatchPlanCards } from "./components/BatchPlanCards";
import { BriefingCard } from "./components/BriefingCard";
import { ConfirmPlanCard } from "./components/ConfirmPlanCard";
import { PlanImportPanel } from "./components/PlanImportPanel";
import { BehindView } from "./components/views/BehindView";
import { DashboardView } from "./components/views/DashboardView";
import { HomeView } from "./components/views/HomeView";
import { PlansView } from "./components/views/PlansView";
import { SettingsView } from "./components/views/SettingsView";

const SETUP: Setup = {
  incomeSen: 400000,
  fixedCostsSen: 250000,
  bufferSen: 30000,
  startMonth: "2026-12",
};
const PLANS: Plan[] = [
  {
    id: "A",
    name: "Plan A",
    monthlyAmountSen: 60000,
    remainingInstalments: 4,
    firstDueMonth: "2026-12",
  },
  {
    id: "B",
    name: "Plan B",
    monthlyAmountSen: 70000,
    remainingInstalments: 2,
    firstDueMonth: "2027-01",
  },
];

describe("I18N-01: languages config", () => {
  it("exactly en, ms, zh, ta as selectable languages plus auto", () => {
    const ids = LANGUAGES_CONFIG.map((l) => l.id).sort();
    expect(ids).toEqual(["auto", "en", "ms", "ta", "zh"]);
  });

  it("marks zh and ta as beta and en/ms as full", () => {
    const byId = Object.fromEntries(LANGUAGES_CONFIG.map((l) => [l.id, l]));
    expect(byId["en"]?.beta).toBe(false);
    expect(byId["ms"]?.beta).toBe(false);
    expect(byId["zh"]?.beta).toBe(true);
    expect(byId["ta"]?.beta).toBe(true);
  });

  it("defaults all per-role capability flags to false", () => {
    for (const lang of LANGUAGES_CONFIG) {
      if (lang.id === "auto") continue;
      const caps = lang.capabilities as LanguageRoleCapabilities;
      for (const role of [
        "reader",
        "agent",
        "constraints",
        "fees",
        "drafter",
        "transcribe",
        "wishlist",
      ] as const) {
        expect(caps[role], `${lang.id}.${role}`).toBe(false);
      }
    }
  });
});

describe("I18N-02: strings coverage and typed keys", () => {
  const enKeys = Object.keys(en).sort();

  it("en covers non-empty sections", () => {
    expect(enKeys.length).toBeGreaterThan(5);
    expect(enKeys).toContain("common");
    expect(enKeys).toContain("sensitive");
  });

  it("every other language defines the same top-level sections", () => {
    for (const [name, table] of [
      ["ms", ms],
      ["zh", zh],
      ["ta", ta],
    ] as const) {
      expect(Object.keys(table).sort(), name).toEqual(enKeys);
    }
  });

  it("missingKeys finds nothing for ms/zh/ta against en", () => {
    expect(missingKeys(en, ms)).toEqual([]);
    expect(missingKeys(en, zh)).toEqual([]);
    expect(missingKeys(en, ta)).toEqual([]);
  });

  it("sensitive section keys exist and are enumerable", () => {
    const keys = sensitiveKeys(en);
    expect(keys.length).toBeGreaterThan(0);
    for (const key of keys) {
      expect(typeof (en.sensitive as Record<string, unknown>)[key]).toBe(
        "string",
      );
    }
  });
});

describe("I18N-03: t() behaviour", () => {
  it("translates with params in every language", () => {
    const tMs = createTranslator("ms");
    const tZh = createTranslator("zh");
    const tTa = createTranslator("ta");
    const tEn = createTranslator("en");
    for (const t of [tMs, tZh, tTa, tEn]) {
      const text = t("common.previewBadge" as never);
      expect(typeof text).toBe("string");
      expect(text.length).toBeGreaterThan(0);
    }
    expect(tEn("common.previewBadge" as never)).toBe("Preview, nothing saved");
  });

  it("falls back to English for a missing key in a non-English table", () => {
    const t = createTranslator("ms", {
      override: { "common.previewBadge": undefined },
    });
    expect(t("common.previewBadge" as never)).toBe("Preview, nothing saved");
  });

  it("sensitive strings fall back to English while language sensitive is unreviewed", () => {
    // ms ships reviewed in this slice; zh and ta ship sensitive unreviewed.
    expect(zh.meta.sensitiveReviewed).toBe(false);
    expect(ta.meta.sensitiveReviewed).toBe(false);
    expect(ms.meta.sensitiveReviewed).toBe(true);
    const tZh = createTranslator("zh");
    const tTa = createTranslator("ta");
    const tEn = createTranslator("en");
    for (const key of sensitiveKeys(en)) {
      const dotted = `sensitive.${key}`;
      expect(tZh(dotted as never)).toBe(tEn(dotted as never));
      expect(tTa(dotted as never)).toBe(tEn(dotted as never));
    }
    // But ms sensitive is translated (differs from en for at least one key)
    const tMs = createTranslator("ms");
    const differs = sensitiveKeys(en).some(
      (key) =>
        tMs(`sensitive.${key}` as never) !== tEn(`sensitive.${key}` as never),
    );
    expect(differs).toBe(true);
  });
});

describe("I18N-04: default language resolution", () => {
  it("defaults to en", () => {
    expect(resolveInitialLanguage(null)).toBe("en");
    expect(resolveInitialLanguage("bogus")).toBe("en");
  });
  it("navigator starting with ms defaults to Bahasa Melayu", () => {
    expect(languageForNavigator("ms-MY")).toBe("ms");
    expect(languageForNavigator("ms")).toBe("ms");
    expect(languageForNavigator("en-GB")).toBe("en");
  });
  it("accepts only known language ids", () => {
    const valid: AppLanguage[] = ["en", "ms", "zh", "ta"];
    for (const id of valid) {
      expect(resolveInitialLanguage(id)).toBe(id);
    }
  });
});

describe("I18N-05: numbers identical across languages (fixture F)", () => {
  it("the same RM figure string is used in every language", () => {
    const schedule = buildSchedule(SETUP, PLANS);
    // Money is always digits RM1,200.00-style in every language; sample verdict
    // explanations must contain the same verified figures.
    for (const lang of ["en", "ms", "zh", "ta"] as const) {
      const text = SAMPLE_VERDICT_EXPLANATIONS[lang];
      expect(text).toContain("RM");
      expect(text).toContain("3,800.00"); // totalCostSen 380000
      expect(text).toContain("200.00"); // Jan/Feb net 20000
      expect(typeof SAMPLE_LETTER_OPENINGS[lang]).toBe("string");
      expect(SAMPLE_LETTER_OPENINGS[lang].length).toBeGreaterThan(0);
    }
    expect(schedule.months[0]?.netSen).toBe(90000);
  });
});

describe("I18N-06: Stage A1 full UI translation, sensitive notice gating & 360px safety", () => {
  it("renders translated AppShell, HomeView, DashboardView, PlansView, BehindView, and SettingsView across en/ms/zh/ta", () => {
    const schedule = buildSchedule(SETUP, PLANS);
    const tables = { en, ms, zh, ta } as const;

    for (const lang of ["en", "ms", "zh", "ta"] as const) {
      const tr = createTranslator(lang);
      const strings = tables[lang];

      const shellHtml = renderToStaticMarkup(
        createElement(
          I18nProvider,
          { value: tr },
          createElement(AppShell, {
            activeTab: "home",
            onTabChange: () => {},
            theme: "light",
            onToggleTheme: () => {},
            mode: "sample",
            proxyStatus: "sample",
            language: lang,
            onLanguageChange: () => {},
            t: tr,
            headerAuth: createElement("span", null, "Sample"),
            children: createElement(HomeView, {
              setup: SETUP,
              plans: PLANS,
              schedule,
              mode: "sample",
              routing: null,
              onApplySetup: () => {},
              onPlanSaved: () => {},
              onOpenBehind: () => {},
              onNavigateOverview: () => {},
            }),
          }),
        ),
      );
      const normalizedShellHtml = shellHtml.replaceAll("&amp;", "&");
      expect(normalizedShellHtml).toContain(strings.header.tagline);
      expect(normalizedShellHtml).toContain(strings.nav.homeFull);
      expect(normalizedShellHtml).toContain(strings.home.missedPaymentLink);
      expect(normalizedShellHtml).toContain(strings.briefing.ariaLabel);

      const dashHtml = renderToStaticMarkup(
        createElement(
          I18nProvider,
          { value: tr },
          createElement(DashboardView, {
            schedule: null,
            probabilities: null,
            simulating: false,
            recoveredMonths: new Set<YearMonth>(),
            hasPreviewActive: false,
            mode: "sample",
            onResetPreview: () => {},
            onFixItMonth: () => {},
            onOpenSettings: () => {},
            onOpenPlans: () => {},
            onLoadSampleFixture: () => {},
          }),
        ),
      );
      expect(dashHtml.replaceAll("&amp;", "&")).toContain(
        strings.dashboard.jomTitle,
      );

      const plansHtml = renderToStaticMarkup(
        createElement(
          I18nProvider,
          { value: tr },
          createElement(PlansView, {
            setup: SETUP,
            plans: PLANS,
            routing: null,
            mode: "sample",
            fallbackEnabled: false,
            nextPlanId: "plan-3",
            manualNotice: null,
            onPlanConfirmed: () => {},
            onOpenManualForm: () => {},
            onAddPlan: () => {},
            onRemovePlan: () => {},
          }),
        ),
      );
      expect(plansHtml.replaceAll("&amp;", "&")).toContain(
        strings.plansView.scanOrPaste,
      );
      expect(plansHtml.replaceAll("&amp;", "&")).toContain(
        strings.planForm.title,
      );

      const settingsHtml = renderToStaticMarkup(
        createElement(
          I18nProvider,
          { value: tr },
          createElement(SettingsView, {
            publishableKey: undefined,
            devBypassAuth: false,
            mode: "sample",
            proxyStatus: "sample",
            language: lang,
            onLanguageChange: () => {},
            letterLanguage: "en",
            onLetterLanguageChange: () => {},
            t: tr,
            setup: SETUP,
            onApplySetup: () => {},
            showEvalSlide: false,
            onToggleEvalSlide: () => {},
            onLoadSampleSetup: () => {},
            onLoadSampleFixture: () => {},
            storageStatus: "ready",
            isEncrypted: false,
            storageError: null,
            onUnlock: async () => {},
            onEnableEncryption: async () => {},
            onDisableEncryption: async () => {},
            onClearData: async () => {},
          }),
        ),
      );
      expect(settingsHtml.replaceAll("&amp;", "&")).toContain(
        strings.settings.proxyHeading,
      );
      expect(settingsHtml.replaceAll("&amp;", "&")).toContain(
        strings.settings.demoHeading,
      );
    }
  });

  it("routes all 4 sensitive.* keys through t() with English fallback in zh/ta and BM in ms", () => {
    const sampleDraft: PlanDraft = {
      values: {
        name: "Phone BNPL",
        monthlyAmountSen: 50000,
        totalInstalments: 6,
        remainingInstalments: 6,
        totalAmountSen: 300000,
        outstandingAmountSen: null,
        firstDueMonth: "2026-12",
        provider: "Atome",
      },
      sourceTexts: {
        name: "Phone BNPL",
        monthlyAmount: "RM500",
        remainingInstalments: "6",
        firstDueMonth: "2026-12",
      },
      confidence: {
        name: 1,
        monthlyAmount: 1,
        remainingInstalments: 1,
        firstDueMonth: 1,
        totalAmount: 1,
        totalInstalments: 1,
        outstandingAmount: 0,
      },
      flaggedFields: [],
      assumptions: {},
      arithmeticErrors: [],
    };

    const sampleBatchPlan: ParsedIntent = {
      kind: "plan",
      fields: {
        name: { value: "Phone BNPL", sourceText: "Phone BNPL" },
        amountSen: { value: null, sourceText: "" },
        method: { value: null, sourceText: "" },
        n: { value: null, sourceText: "" },
        month: { value: null, sourceText: "" },
        totalInterestSen: { value: null, sourceText: "" },
        monthlyAmountSen: { value: 50000, sourceText: "RM500" },
        remainingInstalments: { value: 6, sourceText: "6" },
        firstDueMonth: { value: "2026-12", sourceText: "2026-12" },
      },
      missing: [],
      assumptions: [],
    };

    const emptyBehindResult = {
      overdueAmountSen: 500000,
      allowedStartMonths: ["2026-12", "2027-01", "2027-02"] as YearMonth[],
      baselineRedMonths: [] as YearMonth[],
      proposals: [],
    };

    for (const lang of ["en", "ms", "zh", "ta"] as const) {
      const tr = createTranslator(lang);
      const expected = lang === "ms" ? ms.sensitive : en.sensitive;

      const importHtml = renderToStaticMarkup(
        createElement(
          I18nProvider,
          { value: tr },
          createElement(PlanImportPanel, {
            setup: SETUP,
            existingPlans: PLANS,
            routing: null,
            mode: "sample",
            nextPlanId: "plan-3",
            onPlanConfirmed: () => {},
            onOpenManualForm: () => {},
          }),
        ),
      );
      expect(importHtml).toContain(expected.privacyLine);

      const behindHtml = renderToStaticMarkup(
        createElement(
          I18nProvider,
          { value: tr },
          createElement(BehindView, {
            setup: SETUP,
            plans: PLANS,
            routing: null,
            mode: "sample",
            initialResult: emptyBehindResult,
          }),
        ),
      );
      expect(behindHtml).toContain(expected.proposalsNotAgreed);
      expect(behindHtml).toContain(expected.akpkLine);

      const confirmHtml = renderToStaticMarkup(
        createElement(
          I18nProvider,
          { value: tr },
          createElement(ConfirmPlanCard, {
            draft: sampleDraft,
            originalText: "Atome RM500 x 6",
            originalImageUrl: null,
            nextId: "plan-3",
            onConfirm: () => {},
            onCancelToManual: () => {},
          }),
        ),
      );
      expect(confirmHtml).toContain(expected.confirmCardWarning);

      const batchHtml = renderToStaticMarkup(
        createElement(
          I18nProvider,
          { value: tr },
          createElement(BatchPlanCards, {
            setup: SETUP,
            existingPlans: PLANS,
            batchPlans: [sampleBatchPlan],
            truncatedCount: 0,
            mode: "sample",
            onConfirmBatchStartMonth: () => {},
            onUpdateCardStartMonth: () => {},
            onConfirmOne: () => {},
            onConfirmAll: () => {},
            onRemoveCard: () => {},
            onDismissBatch: () => {},
          }),
        ),
      );
      expect(batchHtml).toContain(expected.confirmCardWarning);
    }
  });

  it("keeps 360px wrapping & overflow safety guards on long Tamil strings", () => {
    const trTa = createTranslator("ta");
    const briefing = buildBriefing(SETUP, PLANS);
    const html = renderToStaticMarkup(
      createElement(
        I18nProvider,
        { value: trTa },
        createElement(AppShell, {
          activeTab: "home",
          onTabChange: () => {},
          theme: "light",
          onToggleTheme: () => {},
          mode: "sample",
          proxyStatus: "sample",
          language: "ta",
          onLanguageChange: () => {},
          t: trTa,
          headerAuth: createElement("span", null, "Sample"),
          children: createElement(BriefingCard, {
            briefing,
            mode: "sample",
            narrativeText: null,
            onAction: () => {},
            onDismiss: () => {},
          }),
        }),
      ),
    );
    expect(html).toContain("overflow-x-hidden");
    expect(html).toContain("whitespace-normal");
    expect(html).toContain("min-w-0");
    expect(html).toContain(ta.header.tagline);
  });
});
