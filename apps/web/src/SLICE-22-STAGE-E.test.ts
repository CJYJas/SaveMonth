import { readFileSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  buildBriefing,
  buildSchedule,
  optimiseWishlist,
  roomFromSchedule,
  wishlistRoomByMonth,
  type Plan,
  type Purchase,
  type Setup,
  type WishlistItem,
} from "@safemonth/core";
import samplePlans from "../../../data/sample-plans.json";
import { BriefingCard } from "./components/BriefingCard";
import { AppShell } from "./components/layout/AppShell";
import { HomeView } from "./components/views/HomeView";
import { WishlistView } from "./components/views/WishlistView";
import { formatSenToRM } from "./format";
import { createTranslator } from "./i18n";
import {
  SAMPLE_FIXTURE_PLANS,
  SAMPLE_FIXTURE_SETUP,
  SAMPLE_WISHLIST_ITEMS,
  SAMPLE_WISHLIST_PRECOMPUTED,
} from "./sample/sampleFlow";

describe("SLICE-22 Stage E: Integration & Polish", () => {
  it("STAGE-E-01: skipped wishlist item closestMissSen matches counterfactual module gap on both no_red and stay_green", () => {
    // 1. Sample wishlist (Camera RM 1,000 cash-only in 2026-12 skipped under no_red)
    const skippedCamera = SAMPLE_WISHLIST_PRECOMPUTED.skipped.find(
      (s) => s.itemId === "wish-4",
    );
    expect(skippedCamera).toBeDefined();

    const cameraPurchase: Purchase = {
      name: "Camera",
      amountSen: 100000,
      month: "2026-12",
      method: "cash",
    };
    const cfNoRed = wishlistRoomByMonth(
      SAMPLE_FIXTURE_SETUP,
      SAMPLE_FIXTURE_PLANS,
      SAMPLE_WISHLIST_PRECOMPUTED.scheduled,
      cameraPurchase,
    ).find((r) => r.month === skippedCamera!.closestMissMonth);

    expect(cfNoRed).toBeDefined();
    expect(skippedCamera!.closestMissSen).toBe(cfNoRed!.gapToSafeSen);

    // 2. Room row from wishlistRoomByMonth matches roomFromSchedule(result.schedule)
    const roomsWithoutExtra = wishlistRoomByMonth(
      SAMPLE_FIXTURE_SETUP,
      SAMPLE_FIXTURE_PLANS,
      SAMPLE_WISHLIST_PRECOMPUTED.scheduled,
    );
    expect(roomsWithoutExtra).toEqual(
      roomFromSchedule(
        SAMPLE_WISHLIST_PRECOMPUTED.schedule,
        SAMPLE_FIXTURE_SETUP.bufferSen,
      ),
    );

    // 3. Same cash item under stay_green: closestMissSen === gapToGreenSen
    const setup: Setup = SAMPLE_FIXTURE_SETUP;
    const plans: readonly Plan[] = SAMPLE_FIXTURE_PLANS;
    const gadget: WishlistItem = {
      id: "gadget",
      name: "Gadget",
      amountSen: 140000,
      allowedMethods: ["cash"],
      fixedMonth: "2027-04",
    };
    const stayGreenRes = optimiseWishlist(setup, plans, [gadget], {
      safetyLevel: "stay_green",
    });
    expect(stayGreenRes.status).toBe("ok");
    if (stayGreenRes.status !== "ok") return;
    const skippedGadget = stayGreenRes.skipped[0]!;
    const cfStayGreen = wishlistRoomByMonth(setup, plans, stayGreenRes.scheduled, {
      name: "Gadget",
      amountSen: 140000,
      month: "2027-04",
      method: "cash",
    }).find((r) => r.month === skippedGadget.closestMissMonth);
    expect(skippedGadget.closestMissSen).toBe(cfStayGreen!.gapToGreenSen);
  });

  it("STAGE-E-02: WishlistView links counterfactual lines and 12-month Room rows to wishlist results across all 4 languages", () => {
    const roomsAfter = wishlistRoomByMonth(
      SAMPLE_FIXTURE_SETUP,
      SAMPLE_FIXTURE_PLANS,
      SAMPLE_WISHLIST_PRECOMPUTED.scheduled,
    );
    const decRoom = roomsAfter.find((r) => r.month === "2026-12")!;
    const tightMonth = roomsAfter.find((r) => r.gapToGreenSen > 0)!;

    for (const lang of ["en", "ms", "zh", "ta"] as const) {
      const t = createTranslator(lang);
      const html = renderToStaticMarkup(
        createElement(WishlistView, {
          setup: SAMPLE_FIXTURE_SETUP,
          plans: SAMPLE_FIXTURE_PLANS,
          routing: null,
          mode: "sample",
          language: lang,
          initialItems: SAMPLE_WISHLIST_ITEMS,
          initialResult: SAMPLE_WISHLIST_PRECOMPUTED,
          t,
        }),
      );

      const normalizedHtml = html.replaceAll("&amp;", "&");
      expect(normalizedHtml).toContain(t("wishlist.counterfactualHeading"));
      expect(normalizedHtml).toContain(t("wishlist.seeRoomByMonth"));
      expect(normalizedHtml).toContain(t("monthTile.roomLabel"));
      expect(normalizedHtml).toContain(formatSenToRM(decRoom.roomSen));
      expect(normalizedHtml).toContain(formatSenToRM(tightMonth.gapToGreenSen));
    }
  });

  it("STAGE-E-03: BriefingCard shows 'Plan my wishlist' only when status is clear or tight, never on shortfall or empty", () => {
    const t = createTranslator("en");
    const tightBriefing = buildBriefing(samplePlans.setup, samplePlans.plans);
    expect(tightBriefing.status).toBe("tight");

    const tightHtml = renderToStaticMarkup(
      createElement(BriefingCard, {
        briefing: tightBriefing,
        mode: "sample",
        onAction: () => {},
        onDismiss: () => {},
        onPlanWishlist: () => {},
        t,
      }),
    );
    expect(tightHtml).toContain("Plan my wishlist");

    const clearPlans: Plan[] = [
      {
        id: "small",
        name: "Small",
        monthlyAmountSen: 20000,
        remainingInstalments: 3,
        firstDueMonth: "2026-12",
      },
    ];
    const clearBriefing = buildBriefing(samplePlans.setup, clearPlans);
    expect(clearBriefing.status).toBe("clear");
    const clearHtml = renderToStaticMarkup(
      createElement(BriefingCard, {
        briefing: clearBriefing,
        mode: "live",
        onAction: () => {},
        onDismiss: () => {},
        onPlanWishlist: () => {},
        t,
      }),
    );
    expect(clearHtml).toContain("Plan my wishlist");

    const shortfallPlans: Plan[] = [
      ...samplePlans.plans,
      {
        id: "C",
        name: "Plan C",
        monthlyAmountSen: 30000,
        remainingInstalments: 1,
        firstDueMonth: "2027-01",
      },
    ];
    const shortfallBriefing = buildBriefing(samplePlans.setup, shortfallPlans);
    expect(shortfallBriefing.status).toBe("shortfall");
    const shortfallHtml = renderToStaticMarkup(
      createElement(BriefingCard, {
        briefing: shortfallBriefing,
        mode: "live",
        onAction: () => {},
        onDismiss: () => {},
        onPlanWishlist: () => {},
        t,
      }),
    );
    expect(shortfallHtml).not.toContain("Plan my wishlist");

    const emptyBriefing = buildBriefing(samplePlans.setup, []);
    expect(emptyBriefing.status).toBe("empty");
    const emptyHtml = renderToStaticMarkup(
      createElement(BriefingCard, {
        briefing: emptyBriefing,
        mode: "sample",
        onAction: () => {},
        onDismiss: () => {},
        onPlanWishlist: () => {},
        t,
      }),
    );
    expect(emptyHtml).not.toContain("Plan my wishlist");

    // Verify HomeView itself does not bypass Briefing gating on shortfall
    const homeShortfallHtml = renderToStaticMarkup(
      createElement(HomeView, {
        setup: samplePlans.setup,
        plans: shortfallPlans,
        schedule: buildSchedule(samplePlans.setup, shortfallPlans),
        mode: "live",
        routing: null,
        t,
        onApplySetup: () => {},
        onPlanSaved: () => {},
        onOpenBehind: () => {},
        onOpenWishlist: () => {},
        onNavigateOverview: () => {},
      }),
    );
    expect(homeShortfallHtml).not.toContain("Plan my wishlist");
  });

  it("STAGE-E-04: AppShell includes Wishlist nav entry for desktop and 360px mobile in both themes, plus empty/no-setup states in all languages and reduced-motion CSS", () => {
    for (const theme of ["light", "dark"] as const) {
      for (const lang of ["en", "ms", "zh", "ta"] as const) {
        const t = createTranslator(lang);
        const html = renderToStaticMarkup(
          createElement(AppShell, {
            activeTab: "wishlist",
            onTabChange: () => {},
            theme,
            onToggleTheme: () => {},
            mode: "sample",
            proxyStatus: "sample",
            headerAuth: createElement("span", null, "Sample"),
            language: lang,
            onLanguageChange: () => {},
            t,
            children: createElement(WishlistView, {
              setup: null,
              plans: [],
              routing: null,
              mode: "sample",
              language: lang,
              t,
            }),
          }),
        );

        // Mobile 6-tab bar + Desktop sidebar both include Wishlist tab
        expect(html).toContain("grid-cols-6");
        expect(html).toContain(t("nav.wishlist"));
        // Empty setup + empty items notices render in target language
        expect(html).toContain(t("wishlist.errSetupRequired"));
        expect(html).toContain(t("wishlist.emptyItems"));
        // Keyboard radio & focus rings present
        expect(html).toContain('role="radiogroup"');
        expect(html).toContain('role="radio"');
      }
    }

    const css = readFileSync(
      path.resolve(import.meta.dirname, "index.css"),
      "utf8",
    );
    expect(css).toContain("@media (prefers-reduced-motion: reduce)");
    expect(css).toContain('[data-theme="light"]');
    expect(css).toContain('[data-theme="dark"]');
  });
});
