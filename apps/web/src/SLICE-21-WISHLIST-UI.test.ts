import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  buildSchedule,
  optimiseWishlist,
  type WishlistPlanResult,
} from "@safemonth/core";
import { parseWishlist } from "@safemonth/ai";
import {
  AppShell,
  routeForTab,
  tabFromPathname,
} from "./components/layout/AppShell";
import {
  buildWishlistPlainTextSummary,
  itemToDraftCard,
  WishlistView,
} from "./components/views/WishlistView";
import { createTranslator } from "./i18n";
import {
  createSampleWishlistRouting,
  SAMPLE_FIXTURE_PLANS,
  SAMPLE_FIXTURE_SETUP,
  SAMPLE_WISHLIST_ITEMS,
  SAMPLE_WISHLIST_PRECOMPUTED,
  SAMPLE_WISHLIST_PROMPT,
} from "./sample/sampleFlow";

describe("SLICE-21 Wishlist Planner UI & /app/wishlist routing", () => {
  it("WISHUI-01: routes /app/wishlist cleanly and renders Wishlist nav item in AppShell", () => {
    expect(tabFromPathname("/app/wishlist")).toBe("wishlist");
    expect(routeForTab("wishlist")).toBe("/app/wishlist");

    const t = createTranslator("en");
    const html = renderToStaticMarkup(
      createElement(AppShell, {
        activeTab: "wishlist",
        onTabChange: () => {},
        mode: "sample",
        proxyStatus: "sample",
        theme: "light",
        onToggleTheme: () => {},
        headerAuth: createElement("span", null, "Sample"),
        language: "en",
        onLanguageChange: () => {},
        t,
        children: createElement("div", null, "Wishlist slot"),
      }),
    );

    expect(html).toContain("Wishlist");
    expect(html).toContain('aria-current="page"');
  });

  it("WISHUI-02: manual wishlist editor renders editable fields & global safety rules without AI or login", () => {
    const t = createTranslator("en");
    const html = renderToStaticMarkup(
      createElement(WishlistView, {
        setup: SAMPLE_FIXTURE_SETUP,
        plans: SAMPLE_FIXTURE_PLANS,
        routing: null,
        mode: "sample",
        language: "en",
        initialItems: [SAMPLE_WISHLIST_ITEMS[0]!],
        t,
      }),
    );

    expect(html).toContain("Wishlist Planner");
    expect(html).toContain("Nothing is saved to your active plans");
    expect(html).toContain("+ Add item");
    expect(html).toContain("Remove");
    expect(html).toContain('value="Laptop"');
    expect(html).toContain('value="3000.00"');
    expect(html).toContain("Must buy (required)");
    expect(html).toContain("Earliest month");
    expect(html).toContain("Latest month");
    expect(html).toContain("Payment methods");
    expect(html).toContain("Instalment terms");
    expect(html).toContain("Keep every affected month at least tight");
    expect(html).toContain("Keep every affected month green");
    expect(html).toContain("Parse Constraints");
    expect(html).toContain("Plan Wishlist");
  });

  it("WISHUI-03: sample precomputed result shows placed timeline, closest-miss skipped reason, Preview badge, Sample mock chip, and Copy summary text", () => {
    const t = createTranslator("en");
    const baselinePlansBefore = JSON.stringify(SAMPLE_FIXTURE_PLANS);

    const html = renderToStaticMarkup(
      createElement(WishlistView, {
        setup: SAMPLE_FIXTURE_SETUP,
        plans: SAMPLE_FIXTURE_PLANS,
        routing: null,
        mode: "sample",
        language: "en",
        initialItems: SAMPLE_WISHLIST_ITEMS,
        initialResult: SAMPLE_WISHLIST_PRECOMPUTED,
        initialParserProvenance: {
          provider: "mock",
          model: "sample-mock",
          role: "reader",
          escalated: false,
          fellBack: false,
          inputTokens: 0,
          outputTokens: 0,
        },
        t,
      }),
    );

    expect(html).toContain("Preview, nothing saved");
    expect(html).toContain("Sample mode (mock)");
    expect(html).not.toContain("Understood by ILMU");
    expect(html).toContain(
      `Planned by search (${SAMPLE_WISHLIST_PRECOMPUTED.nodes} options examined)`,
    );
    expect(html).toContain("Checked by the engine");
    expect(html).toContain("Planned timeline");
    expect(html).toContain("Laptop");
    expect(html).toContain("Phone");
    expect(html).toContain("Trip");
    expect(html).toContain("Skipped items");
    expect(html).toContain("Camera");
    expect(html).toContain("RM 266.66 short in December 2026");
    expect(html).toContain("Copy summary");

    const nameById = new Map(SAMPLE_WISHLIST_ITEMS.map((i) => [i.id, i.name]));
    const summary = buildWishlistPlainTextSummary(
      SAMPLE_WISHLIST_PRECOMPUTED,
      nameById,
      t,
    );
    expect(summary).toContain("SafeMonth Wishlist Summary (Preview, nothing saved)");
    expect(summary).toContain("Laptop");
    expect(summary).toContain("Camera");
    expect(summary).toContain("RM 266.66 short in December 2026");

    // Verify wishlist planning never mutates active plans.
    expect(JSON.stringify(SAMPLE_FIXTURE_PLANS)).toBe(baselinePlansBefore);
    const baselineSchedule = buildSchedule(SAMPLE_FIXTURE_SETUP, SAMPLE_FIXTURE_PLANS);
    expect(baselineSchedule.months[0]?.netSen).toBe(90000);
  });

  it("WISHUI-04: truncated search displays 'Best found within the search limit.' and never claims optimal", () => {
    const t = createTranslator("en");
    const truncatedResult: WishlistPlanResult = {
      ...SAMPLE_WISHLIST_PRECOMPUTED,
      truncated: true,
    };

    const html = renderToStaticMarkup(
      createElement(WishlistView, {
        setup: SAMPLE_FIXTURE_SETUP,
        plans: SAMPLE_FIXTURE_PLANS,
        routing: null,
        mode: "sample",
        language: "en",
        initialItems: SAMPLE_WISHLIST_ITEMS,
        initialResult: truncatedResult,
        t,
      }),
    );

    expect(html).toContain("Best found within the search limit.");
    expect(html.toLowerCase()).not.toContain("optimal");
  });

  it("WISHUI-05: live server provenance renders 'Understood by ILMU', 'Planned by search', and 'Checked by the engine'", () => {
    const t = createTranslator("en");
    const html = renderToStaticMarkup(
      createElement(WishlistView, {
        setup: SAMPLE_FIXTURE_SETUP,
        plans: SAMPLE_FIXTURE_PLANS,
        routing: null,
        mode: "live",
        language: "en",
        initialItems: SAMPLE_WISHLIST_ITEMS,
        initialResult: SAMPLE_WISHLIST_PRECOMPUTED,
        initialParserProvenance: {
          provider: "ilmu",
          model: "ilmu-glm-5.3-flash",
          role: "reader",
          escalated: false,
          fellBack: false,
          inputTokens: 120,
          outputTokens: 45,
        },
        t,
      }),
    );

    expect(html).toContain("Understood by ILMU");
    expect(html).not.toContain("Sample mode (mock)");
    expect(html).toContain(
      `Planned by search (${SAMPLE_WISHLIST_PRECOMPUTED.nodes} options examined)`,
    );
    expect(html).toContain("Checked by the engine");
  });

  it("WISHUI-06: infeasible core result renders calm infeasible verdict without invented scheduled items", () => {
    const t = createTranslator("en");
    const impossible = optimiseWishlist(
      SAMPLE_FIXTURE_SETUP,
      SAMPLE_FIXTURE_PLANS,
      [
        {
          id: "wish-big",
          name: "Car Deposit",
          amountSen: 5000000,
          required: true,
          fixedMonth: "2027-01",
          allowedMethods: ["cash"],
        },
      ],
      { safetyLevel: "stay_green" },
    );
    expect(impossible.status).toBe("infeasible");
    if (impossible.status === "error") {
      throw new Error("Unexpected optimiser error for infeasible test");
    }

    const html = renderToStaticMarkup(
      createElement(WishlistView, {
        setup: SAMPLE_FIXTURE_SETUP,
        plans: SAMPLE_FIXTURE_PLANS,
        routing: null,
        mode: "sample",
        language: "en",
        initialItems: [
          {
            id: "wish-big",
            name: "Car Deposit",
            amountSen: 5000000,
            required: true,
            fixedMonth: "2027-01",
            allowedMethods: ["cash"],
          },
        ],
        initialResult: impossible,
        t,
      }),
    );

    expect(html).toContain("Could not fit all required items safely.");
    expect(html).toContain("No items could be scheduled under the current rules.");
  });

  it("WISHUI-07: offline sample routing parses SAMPLE_WISHLIST_PROMPT & language switching preserves numeric figures across EN/MS/ZH/TA", async () => {
    const routing = createSampleWishlistRouting(SAMPLE_WISHLIST_PROMPT);
    const parsed = await parseWishlist({
      routing,
      input: SAMPLE_WISHLIST_PROMPT,
      setup: SAMPLE_FIXTURE_SETUP,
    });
    expect(parsed.items.length).toBe(4);
    expect(itemToDraftCard(SAMPLE_WISHLIST_ITEMS[0]!, 0).amountText).toBe("3000.00");

    for (const lang of ["en", "ms", "zh", "ta"] as const) {
      const tLang = createTranslator(lang);
      const html = renderToStaticMarkup(
        createElement(WishlistView, {
          setup: SAMPLE_FIXTURE_SETUP,
          plans: SAMPLE_FIXTURE_PLANS,
          routing: null,
          mode: "sample",
          language: lang,
          initialItems: SAMPLE_WISHLIST_ITEMS,
          initialResult: SAMPLE_WISHLIST_PRECOMPUTED,
          t: tLang,
        }),
      );

      // Translated headings appear while exact RM figures stay invariant.
      expect(html).toContain(tLang("wishlist.title"));
      expect(html).toContain(tLang("wishlist.timelineHeading"));
      expect(html).toContain("RM 500.00");
      expect(html).toContain("RM 166.66");
      expect(html).toContain("RM 266.66");
      expect(html).toContain("RM 10,300.00");
    }
  });
});
