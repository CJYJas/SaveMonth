import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { buildBriefing } from "@safemonth/core";
import samplePlans from "../../../data/sample-plans.json";
import { BriefingCard } from "./components/BriefingCard";

describe("SLICE-18 Stage 1 BriefingCard UI", () => {
  it("BRIEF-UI-01: renders single status-specific CTA, integer-sen percentage formatting, and Aisyah's plans sample label", () => {
    const tightBriefing = buildBriefing(samplePlans.setup, samplePlans.plans);
    const tightHtml = renderToStaticMarkup(
      createElement(BriefingCard, {
        briefing: tightBriefing,
        mode: "sample",
        onAction: () => {},
        onDismiss: () => {},
      }),
    );
    expect(tightHtml).toContain("Aisyah");
    expect(tightHtml).toContain("Sample");
    expect(tightHtml).toContain("32.5%");
    expect(tightHtml).toContain(">See what stacks up</button>");
    expect(tightHtml).not.toContain(">Check a fix</button>");

    const shortfallPlans = [
      ...samplePlans.plans,
      {
        id: "C",
        name: "Plan C",
        monthlyAmountSen: 30000,
        remainingInstalments: 1,
        firstDueMonth: "2027-01",
      },
    ];
    const shortfallHtml = renderToStaticMarkup(
      createElement(BriefingCard, {
        briefing: buildBriefing(samplePlans.setup, shortfallPlans),
        mode: "live",
        onAction: () => {},
        onDismiss: () => {},
      }),
    );
    expect(shortfallHtml).toContain(">Check a fix</button>");
    expect(shortfallHtml).not.toContain("Aisyah");

    const clearPlans = [
      {
        id: "ok",
        name: "Small plan",
        monthlyAmountSen: 20000,
        remainingInstalments: 3,
        firstDueMonth: "2026-12",
      },
    ];
    const clearHtml = renderToStaticMarkup(
      createElement(BriefingCard, {
        briefing: buildBriefing(samplePlans.setup, clearPlans),
        mode: "live",
        onAction: () => {},
        onDismiss: () => {},
      }),
    );
    expect(clearHtml).toContain(">Check a purchase</button>");

    const emptyHtml = renderToStaticMarkup(
      createElement(BriefingCard, {
        briefing: buildBriefing(samplePlans.setup, []),
        mode: "sample",
        onAction: () => {},
        onDismiss: () => {},
      }),
    );
    expect(emptyHtml).toContain(">Add your first plan</button>");
  });
});
