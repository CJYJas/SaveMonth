import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { buildSchedule, type Schedule, type YearMonth } from "@safemonth/core";
import samplePlans from "../../../data/sample-plans.json";
import { NAV_ITEMS, tabFromPathname } from "./components/layout/AppShell";
import { DashboardView } from "./components/views/DashboardView";
import { PlansView } from "./components/views/PlansView";

describe("SLICE-17 Step 2 UI spec failing contracts", () => {
  it("DIFF-01: schedule diff helper groups consecutive changed months into ranges", async () => {
    const diffMod = (await import("./scheduleDiff" as string)) as {
      computeScheduleDiff: (baseline: Schedule, simulated: Schedule) => {
        headline: string;
        ranges: Array<{
          startMonth: string;
          endMonth: string;
          deltaNetSen: number;
          afterStatus: string;
        }>;
      };
    };

    const baseline = buildSchedule(samplePlans.setup, samplePlans.plans);
    const simulated = buildSchedule(samplePlans.setup, samplePlans.plans, {
      name: "Laptop",
      amountSen: 300000,
      month: "2027-01",
      method: "instalment",
      n: 3,
      totalInterestSen: 0,
    });

    const diff = diffMod.computeScheduleDiff(baseline, simulated);
    expect(diff.ranges.length).toBeGreaterThanOrEqual(1);
    expect(diff.ranges[0]?.startMonth).toBe("2027-01");
    expect(diff.ranges[0]?.endMonth).toBe("2027-03");
    expect(diff.headline.length).toBeGreaterThan(10);
  });

  it("HOME-01: Home (Add and check) is default /app view with inline budget strip, Preview badge, collapsed trace, and Missed a payment entry", async () => {
    const homeMod = (await import("./components/views/HomeView" as string)) as {
      HomeView: React.ComponentType<Record<string, unknown>>;
    };
    const baseline = buildSchedule(samplePlans.setup, samplePlans.plans);
    const html = renderToStaticMarkup(
      createElement(homeMod.HomeView, {
        setup: samplePlans.setup,
        plans: samplePlans.plans,
        schedule: baseline,
        mode: "sample",
        routing: null,
        onApplySetup: () => {},
        onOpenBehind: () => {},
        onPlanSaved: () => {},
        onNavigateOverview: () => {},
      }),
    );

    expect(tabFromPathname("/app")).toBe("home");
    expect(html).toContain("Add &amp; check");
    expect(html).toContain("Monthly Income");
    expect(html).toContain("Fixed Costs");
    expect(html).toContain("Buffer");
    expect(html).toContain("Preview, nothing saved");
    expect(html).toContain("See month by month");
    expect(html).toContain("How this was checked");
    expect(html).toContain("Missed a payment?");
  });

  it("OVERVIEW-01 & NAV-01: Overview never renders Safe · green alongside 0 / 12, removes per-tile Fix it buttons, removes Tools nav, and exposes per-plan fee check", () => {
    expect(NAV_ITEMS.some((item) => item.route === "/app/tools")).toBe(false);

    // Construct scenario where 0 months are green (all shortfall/tight)
    const zeroGreenSchedule = buildSchedule(
      {
        incomeSen: 100000,
        fixedCostsSen: 95000,
        bufferSen: 20000,
        startMonth: "2026-12",
      },
      samplePlans.plans,
    );

    const overviewHtml = renderToStaticMarkup(
      createElement(DashboardView, {
        schedule: zeroGreenSchedule,
        probabilities: {
          "2026-12": 0.05,
        },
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
    );

    // Status & Simulation Confidence separated cleanly; 0/12 must NOT sit beside a green Safe · green badge
    expect(overviewHtml).toContain("Simulation Confidence");
    expect(overviewHtml).not.toMatch(/Safe Months[\s\S]*Safe · green[\s\S]*0 \/ 12/);
    // No individual month tile has a Fix it button
    const fixButtonCount = (overviewHtml.match(/>Fix it<\/button>/g) ?? []).length;
    expect(fixButtonCount).toBeLessThanOrEqual(1);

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
    expect(plansHtml).toMatch(/Check this plan(?:&#x27;|')s fees/);
  });
});
