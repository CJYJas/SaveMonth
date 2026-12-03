import type { ServerResponse } from "node:http";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { build as viteBuild } from "vite";
import { describe, expect, it } from "vitest";
import { buildSchedule, type YearMonth } from "@safemonth/core";
import samplePlans from "../../../data/sample-plans.json";
import { createLlmDevMiddleware } from "../viteLlmMiddleware.ts";
import { AuthControls, isDevBypassEnabled } from "./auth/AuthControls";
import { AppShell } from "./components/layout/AppShell";
import { AdvisorView } from "./components/views/AdvisorView";
import { DashboardView } from "./components/views/DashboardView";
import { PlansView } from "./components/views/PlansView";
import { SettingsView } from "./components/views/SettingsView";
import { ToolsView } from "./components/views/ToolsView";
import { createTranslator } from "./i18n";
import { resolveInitialTheme, setThemePreference } from "./theme";

describe("SLICE-16 responsive multi-view shell, theme & Vite dev bypass", () => {
  it("resolves theme from localStorage or prefers-color-scheme and persists toggles", () => {
    const map = new Map<string, string>();
    const store = {
      getItem: (k: string) => map.get(k) ?? null,
      setItem: (k: string, v: string) => {
        map.set(k, v);
      },
    };

    expect(
      resolveInitialTheme({ storage: store, prefersDark: () => true }),
    ).toBe("dark");
    expect(
      resolveInitialTheme({ storage: store, prefersDark: () => false }),
    ).toBe("light");

    setThemePreference("dark", store);
    expect(
      resolveInitialTheme({ storage: store, prefersDark: () => false }),
    ).toBe("dark");

    setThemePreference("light", store);
    expect(
      resolveInitialTheme({ storage: store, prefersDark: () => true }),
    ).toBe("light");
  });

  it("Vite LLM dev middleware serves GET ?health=1 without bypassing POST auth in handleLlm", async () => {
    let seenMethod = "";
    const middleware = createLlmDevMiddleware({
      isDevBypassActive: () => true,
      loadHandleLlm: async () => async (req) => {
        seenMethod = req.method;
        return { status: 405, body: { error: "method_not_allowed" } };
      },
    });

    async function* emptyBody() {
      // No request body
    }

    const healthRes = {
      statusCode: 0,
      setHeader() {
        return this as unknown as ServerResponse;
      },
      end(chunk?: unknown) {
        body = String(chunk ?? "");
        return this as unknown as ServerResponse;
      },
    };
    let body = "";
    await middleware(
      Object.assign(emptyBody(), {
        url: "/?health=1",
        method: "GET",
        headers: {},
      }),
      healthRes as unknown as ServerResponse,
      () => {},
    );
    expect(seenMethod).toBe("");
    expect(healthRes.statusCode).toBe(200);
    const parsed = JSON.parse(body) as { ok: boolean; devBypassAuth: boolean };
    expect(parsed.ok).toBe(true);
    expect(parsed.devBypassAuth).toBe(true);

    let postStatus = 0;
    const postRes = {
      set statusCode(val: number) {
        postStatus = val;
      },
      setHeader() {
        return this as unknown as ServerResponse;
      },
      end() {
        return this as unknown as ServerResponse;
      },
    };
    await middleware(
      Object.assign(emptyBody(), {
        url: "/",
        method: "GET",
        headers: {},
      }),
      postRes as unknown as ServerResponse,
      () => {},
    );
    expect(seenMethod).toBe("GET");
    expect(postStatus).toBe(405);
  });

  it("AuthControls enables Live mode when devBypassAuth is true and keeps Sample mode available", () => {
    const bypassHtml = renderToStaticMarkup(
      createElement(AuthControls, {
        publishableKey: undefined,
        devBypassAuth: true,
        mode: "live",
        onModeChange: () => {},
      }),
    );
    expect(bypassHtml).toContain("Local dev auth bypass");
    expect(bypassHtml).toContain("without login");
    expect(bypassHtml).not.toContain('disabled=""');

    const noBypassHtml = renderToStaticMarkup(
      createElement(AuthControls, {
        publishableKey: undefined,
        devBypassAuth: false,
        mode: "sample",
        onModeChange: () => {},
      }),
    );
    expect(noBypassHtml).toContain("Live AI sign-in is not configured");
    expect(noBypassHtml).toContain("disabled");
  });

  it("production build ignores VITE_DEV_BYPASS_AUTH=true and omits dev-bypass from compiled bundle", async () => {
    expect(
      isDevBypassEnabled({
        DEV: false,
        PROD: true,
        MODE: "production",
        VITE_DEV_BYPASS_AUTH: "true",
      }),
    ).toBe(false);
    expect(
      isDevBypassEnabled({
        DEV: true,
        PROD: false,
        MODE: "development",
        VITE_DEV_BYPASS_AUTH: "true",
      }),
    ).toBe(true);

    const prevFlag = process.env.VITE_DEV_BYPASS_AUTH;
    const prevNodeEnv = process.env.NODE_ENV;
    process.env.VITE_DEV_BYPASS_AUTH = "true";
    process.env.NODE_ENV = "production";
    try {
      const webRoot = path.resolve(import.meta.dirname, "..");
      const output = await viteBuild({
        configFile: path.resolve(webRoot, "vite.config.ts"),
        root: webRoot,
        mode: "production",
        logLevel: "silent",
        build: {
          write: false,
        },
      });

      const bundles = Array.isArray(output) ? output : [output];
      const chunks = bundles.flatMap((b) =>
        "output" in b
          ? b.output.filter((item) => item.type === "chunk").map((c) => c.code)
          : [],
      );
      expect(chunks.length).toBeGreaterThan(0);
      const joined = chunks.join("\n");
      expect(joined).not.toContain("dev-bypass");
      expect(joined).not.toContain("Local dev auth bypass");
    } finally {
      if (prevFlag === undefined) delete process.env.VITE_DEV_BYPASS_AUTH;
      else process.env.VITE_DEV_BYPASS_AUTH = prevFlag;
      if (prevNodeEnv === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = prevNodeEnv;
    }
  });

  it("renders adaptive AppShell and all 5 focused views cleanly", () => {
    const schedule = buildSchedule(samplePlans.setup, samplePlans.plans, {
      name: "Laptop",
      amountSen: 300000,
      month: "2027-03",
      method: "cash",
    });

    const dashHtml = renderToStaticMarkup(
      createElement(AppShell, {
        activeTab: "overview",
        onTabChange: () => {},
        theme: "dark",
        onToggleTheme: () => {},
        mode: "live",
        proxyStatus: "connected",
        headerAuth: createElement("span", null, "Live"),
        language: "en",
        onLanguageChange: () => {},
        t: createTranslator("en"),
        children: createElement(DashboardView, {
          schedule,
          probabilities: null,
          simulating: false,
          recoveredMonths: new Set<YearMonth>(),
          hasPreviewActive: false,
          mode: "live",
          onResetPreview: () => {},
          onFixItMonth: () => {},
          onOpenSettings: () => {},
          onOpenPlans: () => {},
          onLoadSampleFixture: () => {},
        }),
      }),
    );
    expect(dashHtml).toContain("Live · /api/llm ready");
    expect(dashHtml).toContain("Safe Months");
    expect(dashHtml).toContain("Total Commitments");
    expect(dashHtml).toContain("Next Shortfall");
    expect(dashHtml).toContain("Fix it");
    expect(dashHtml).toContain("Overview");
    expect(dashHtml).toContain("Ask AI");

    const plansHtml = renderToStaticMarkup(
      createElement(PlansView, {
        setup: samplePlans.setup,
        plans: samplePlans.plans,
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
    );
    expect(plansHtml).toContain("Import Plan from Screenshot or Text");
    expect(plansHtml).toContain("2. Instalment &amp; BNPL Plans");
    expect(plansHtml).toContain("Scan or Paste");
    expect(plansHtml).toContain("Active Plans (2)");

    const advisorHtml = renderToStaticMarkup(
      createElement(AdvisorView, {
        setup: samplePlans.setup,
        plans: samplePlans.plans,
        routing: null,
        mode: "sample",
        activeResult: null,
        activeSchedule: schedule,
        fixResult: null,
        pendingAutoFix: false,
        targetFixMonth: "2027-03",
        hasPreviewApplied: false,
        onAutoFixConsumed: () => {},
        onResult: () => {},
        onFixResult: () => {},
        onApplyFix: () => {},
        onClearResult: () => {},
        onPreviewOption: () => {},
        onOpenOverview: () => {},
      }),
    );
    expect(advisorHtml).toContain("Ask a What-If");
    expect(advisorHtml).toContain("Constrained Option Search");
    expect(advisorHtml).toContain("Shortfall month selected: 2027-03");

    const toolsHtml = renderToStaticMarkup(
      createElement(ToolsView, {
        setup: samplePlans.setup,
        plans: samplePlans.plans,
        routing: null,
        mode: "sample",
      }),
    );
    expect(toolsHtml).toContain("Terms Fee Flags");
    expect(toolsHtml).toContain("Hardship / Restructuring Request Drafter");

    const settingsHtml = renderToStaticMarkup(
      createElement(SettingsView, {
        publishableKey: undefined,
        devBypassAuth: false,
        mode: "sample",
        proxyStatus: "sample",
        language: "en",
        onLanguageChange: () => {},
        letterLanguage: "en",
        onLetterLanguageChange: () => {},
        t: createTranslator("en"),
        setup: samplePlans.setup,
        onApplySetup: () => {},
        showEvalSlide: true,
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
    );
    expect(settingsHtml).toContain("1. Monthly Setup");
    expect(settingsHtml).toContain("AI Proxy &amp; Access Status");
    expect(settingsHtml).toContain("Device Storage");
    expect(settingsHtml).toContain('role="dialog"');
    expect(settingsHtml).toContain("Close Eval Slide");
    expect(dashHtml).toContain("Live · OK");
  });
});
