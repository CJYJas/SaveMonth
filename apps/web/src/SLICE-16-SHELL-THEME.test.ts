import type { ServerResponse } from "node:http";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { buildSchedule, type YearMonth } from "@safemonth/core";
import samplePlans from "../../../data/sample-plans.json";
import { createLlmDevMiddleware } from "../viteLlmMiddleware.ts";
import { AuthControls } from "./auth/AuthControls";
import { AppShell } from "./components/layout/AppShell";
import { AdvisorView } from "./components/views/AdvisorView";
import { DashboardView } from "./components/views/DashboardView";
import { PlansView } from "./components/views/PlansView";
import { SettingsView } from "./components/views/SettingsView";
import { ToolsView } from "./components/views/ToolsView";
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

  it("AuthControls enables Live mode when devBypassAuth is true and renders header status", () => {
    const html = renderToStaticMarkup(
      createElement(AuthControls, {
        publishableKey: undefined,
        devBypassAuth: true,
        mode: "live",
        onModeChange: () => {},
      }),
    );
    expect(html).toContain("Local dev auth bypass");
    expect(html).not.toContain("Live AI sign-in is not configured");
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
        setup: samplePlans.setup,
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
    );
    expect(settingsHtml).toContain("1. Monthly Setup");
    expect(settingsHtml).toContain("AI Proxy &amp; Access Status");
    expect(settingsHtml).toContain("Device Storage");
  });
});
