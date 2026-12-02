import fs from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { buildSchedule, type YearMonth } from "@safemonth/core";
import samplePlans from "../../../data/sample-plans.json";
import { FeeCheckerCard } from "./components/FeesAndDrafterPanel";
import { ProvenanceChain } from "./components/ProvenanceBadge";
import { NAV_ITEMS, tabFromPathname } from "./components/layout/AppShell";
import { DashboardView } from "./components/views/DashboardView";
import { HomeView } from "./components/views/HomeView";
import { PlansView } from "./components/views/PlansView";
import { computeScheduleDiff } from "./scheduleDiff";

describe("SLICE-17 Add & check, verdict-first diff, Overview cleanup, and polish", () => {
  it("DIFF-01: schedule diff helper groups consecutive changed months into ranges", () => {
    const baseline = buildSchedule(samplePlans.setup, samplePlans.plans);
    const simulated = buildSchedule(samplePlans.setup, samplePlans.plans, {
      name: "Laptop",
      amountSen: 300000,
      month: "2027-01",
      method: "instalment",
      n: 3,
      totalInterestSen: 0,
    });

    const diff = computeScheduleDiff(baseline, simulated);
    expect(diff.ranges.length).toBeGreaterThanOrEqual(1);
    expect(diff.ranges[0]?.startMonth).toBe("2027-01");
    expect(diff.ranges[0]?.endMonth).toBe("2027-03");
    expect(diff.headline.length).toBeGreaterThan(10);
  });

  it("HOME-01: Home (Add and check) is default /app view with inline budget strip, Preview badge, collapsed trace, and Missed a payment entry", () => {
    const baseline = buildSchedule(samplePlans.setup, samplePlans.plans);
    const html = renderToStaticMarkup(
      createElement(HomeView, {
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

  it("POLISH-01: empty budget state renders guidance, ProvenanceChain honors server-only metadata, and reduced motion rules exist", () => {
    const emptyHomeHtml = renderToStaticMarkup(
      createElement(HomeView, {
        setup: null,
        plans: [],
        schedule: null,
        mode: "sample",
        routing: null,
        onApplySetup: () => {},
        onPlanSaved: () => {},
        onOpenBehind: () => {},
        onNavigateOverview: () => {},
      }),
    );
    expect(emptyHomeHtml).toContain("Not set");
    expect(emptyHomeHtml).toContain("Set Budget");
    expect(emptyHomeHtml).toContain("See month by month");

    const liveChainHtml = renderToStaticMarkup(
      createElement(ProvenanceChain, {
        mode: "live",
        asrProvenance: {
          role: "transcribe",
          provider: "ilmu",
          model: "ilmu-asr-v4.2",
          escalated: false,
          fellBack: false,
          inputTokens: 0,
          outputTokens: 0,
        },
        parserProvenance: {
          role: "reader",
          provider: "ilmu",
          model: "ilmu-vision-v1.3",
          escalated: false,
          fellBack: false,
          inputTokens: 10,
          outputTokens: 10,
        },
        advisorProvenance: {
          role: "agent",
          provider: "ilmu",
          model: "ilmu-glm-5.3-flash",
          escalated: false,
          fellBack: false,
          inputTokens: 10,
          outputTokens: 10,
        },
        engineChecked: true,
      }),
    );
    expect(liveChainHtml).toContain("Heard by ASR");
    expect(liveChainHtml).toContain("Read by Vision");
    expect(liveChainHtml).toContain("Reasoned by GLM");
    expect(liveChainHtml).toContain("Checked by the engine");

    const sampleChainHtml = renderToStaticMarkup(
      createElement(ProvenanceChain, {
        mode: "sample",
        engineChecked: true,
      }),
    );
    expect(sampleChainHtml).toContain("Sample mode (mock)");
    expect(sampleChainHtml).not.toContain("Heard by ASR");
    expect(sampleChainHtml).not.toContain("Read by Vision");

    const css = fs.readFileSync(
      path.resolve(import.meta.dirname, "index.css"),
      "utf8",
    );
    expect(css).toContain("prefers-reduced-motion: reduce");
    expect(css).toContain(".sm-skeleton");
  });

  it("FEES-UI-01: FeeCheckerCard starts empty with placeholder, Try sample T&C pill, and disables submit until text is entered", () => {
    const html = renderToStaticMarkup(
      createElement(FeeCheckerCard, {
        routing: null,
        mode: "sample",
        planName: "Sample phone plan",
      }),
    );

    expect(html).toContain(
      'placeholder="e.g. A late payment fee of RM10 applies if payment is received after the due date."',
    );
    expect(html).toContain(">Try sample T&amp;C</button>");
    expect(html).toMatch(/disabled=""[^>]*>Flag Fees in Terms<\/button>/);
    expect(html).not.toMatch(/>A late payment fee of RM10 applies/);
  });
});
