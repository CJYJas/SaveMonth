import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { solveBehindProposals } from "@safemonth/core";
import samplePlans from "../../../data/sample-plans.json";
import { NAV_ITEMS, tabFromPathname } from "./components/layout/AppShell";
import {
  AKPK_COUNSELLING_NOTICE,
  BEHIND_ROUTE,
  BehindView,
} from "./components/views/BehindView";

const EXPECTED_AKPK_TEXT =
  "Need more time than these options give? AKPK, set up by Bank Negara Malaysia, offers free credit counselling. Call 1800 88 2575 or visit www.akpk.org.my.";

describe("Mode B (I'm behind) web UI & /app/behind route", () => {
  it("MODEB-UI-01: exposes /app/behind route in navigation and renders proposals-not-agreements notice, tight months, and zero PII inputs", () => {
    expect(BEHIND_ROUTE).toBe("/app/behind");
    expect(NAV_ITEMS.some((item) => item.route === "/app/behind")).toBe(true);
    expect(tabFromPathname("/app/behind")).toBe("behind");
    expect(AKPK_COUNSELLING_NOTICE).toBe(EXPECTED_AKPK_TEXT);

    const result = solveBehindProposals(
      samplePlans.setup,
      samplePlans.plans,
      100000,
    );

    const html = renderToStaticMarkup(
      createElement(BehindView, {
        setup: samplePlans.setup,
        plans: samplePlans.plans,
        routing: null,
        mode: "sample",
        initialOverdueInput: "RM 1,000.00",
        initialResult: result,
        initialDraftText:
          "Dear Issuer,\nI am requesting catch-up spread.\n[Your name]\n[Account number]",
      }),
    );

    expect(html).toContain("Overdue amount");
    expect(html).toContain("issuer decides");
    expect(html).toContain("proposals, not agreed arrangements");
    expect(html).toContain("2027-01");
    expect(html).toContain("2027-02");
    expect(html).toContain("never sends");
    expect(html).not.toContain(EXPECTED_AKPK_TEXT);
    expect(html).not.toMatch(/NRIC|IC number|MyKad|Phone number|Email address/i);
  });

  it("MODEB-UI-02: renders calm empty state with exact static AKPK line when no catch-up plan fits without a red month", () => {
    const emptyResult = solveBehindProposals(
      samplePlans.setup,
      samplePlans.plans,
      500000,
    );

    const html = renderToStaticMarkup(
      createElement(BehindView, {
        setup: samplePlans.setup,
        plans: samplePlans.plans,
        routing: null,
        mode: "sample",
        initialOverdueInput: "RM 5,000.00",
        initialResult: emptyResult,
      }),
    );

    expect(html).toContain(EXPECTED_AKPK_TEXT);
    expect(html).toContain("without a red month");
  });

  it("MODEB-UI-03: Sample mode runs Mode B catch-up draft precomputed path with zero network requests", async () => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = (async () => {
      throw new Error("Sample mode must not perform network requests");
    }) as typeof fetch;

    try {
      const { draftBehindLetter } = await import("@safemonth/ai");
      const { createSampleRouting } = await import("./sample/sampleFlow");
      const behind = solveBehindProposals(
        samplePlans.setup,
        samplePlans.plans,
        100000,
      );
      const routing = createSampleRouting("behind");
      const drafted = await draftBehindLetter({
        setup: samplePlans.setup,
        plans: samplePlans.plans,
        overdueAmountSen: 100000,
        proposal: behind.proposals[0]!,
        routing,
      });

      expect(drafted.provenance?.provider).toBe("mock");
      expect(drafted.draftText).toContain("RM 1,000.00");
      expect(drafted.draftText).toContain("[Your name]");
      expect(drafted.draftText).toContain("[Account number]");
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});
