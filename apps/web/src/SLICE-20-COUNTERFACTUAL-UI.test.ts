import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  buildSchedule,
  type Plan,
  type Purchase,
  type Setup,
} from "@safemonth/core";
import { createTranslator, I18nProvider } from "./i18n";
import { ScheduleView } from "./components/ScheduleView";
import { VerdictResultPanel } from "./components/VerdictResultPanel";

const FIXTURE_F_SETUP: Setup = {
  incomeSen: 400000,
  fixedCostsSen: 250000,
  bufferSen: 30000,
  startMonth: "2026-12",
};

const FIXTURE_F_PLANS: readonly Plan[] = [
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

describe("Stage B Counterfactual UI (Room row & Verdict counterfactual lines)", () => {
  it("renders a Room row with text equivalent on ScheduleView month tiles across en/ms/zh/ta", () => {
    const schedule = buildSchedule(FIXTURE_F_SETUP, FIXTURE_F_PLANS);

    const enHtml = renderToStaticMarkup(
      createElement(
        I18nProvider,
        { value: createTranslator("en") },
        createElement(ScheduleView, {
          schedule,
          bufferSen: FIXTURE_F_SETUP.bufferSen,
        }),
      ),
    );
    expect(enHtml).toContain("Room");
    expect(enHtml).toContain("Fits up to RM 600.00 extra cash");
    expect(enHtml).toContain("No extra room · RM 100.00 below buffer");

    for (const [lang, label] of [
      ["ms", "Ruang"],
      ["zh", "余量"],
      ["ta", "இடம்"],
    ] as const) {
      const langHtml = renderToStaticMarkup(
        createElement(
          I18nProvider,
          { value: createTranslator(lang) },
          createElement(ScheduleView, {
            schedule,
            bufferSen: FIXTURE_F_SETUP.bufferSen,
          }),
        ),
      );
      expect(langHtml).toContain(label);
      expect(langHtml).toContain("RM 600.00");
      expect(langHtml).toContain("RM 100.00");
    }
  });

  it("renders grounded counterfactual headroom and spending-reduction lines on VerdictResultPanel for non-green purchase results in all 4 languages", () => {
    const purchase: Purchase = {
      name: "Laptop",
      amountSen: 300000,
      month: "2027-03",
      method: "cash",
    };
    const baselineSchedule = buildSchedule(FIXTURE_F_SETUP, FIXTURE_F_PLANS);
    const simulatedSchedule = buildSchedule(
      FIXTURE_F_SETUP,
      FIXTURE_F_PLANS,
      purchase,
    );

    const enHtml = renderToStaticMarkup(
      createElement(
        I18nProvider,
        { value: createTranslator("en") },
        createElement(VerdictResultPanel, {
          baselineSchedule,
          simulatedSchedule,
          bufferSen: FIXTURE_F_SETUP.bufferSen,
          purchase,
          mode: "sample",
        }),
      ),
    );
    expect(enHtml.replaceAll("&amp;", "&")).toContain("Room & counterfactuals");
    expect(enHtml).toContain("The most that fits in March is RM 600.00.");
    expect(enHtml).toContain("RM 2,400.00 less spending in March makes it green.");
    expect(enHtml).toContain("RM 100.00 less spending in January makes it green.");
    expect(enHtml).not.toMatch(/defer|reschedule existing/i);

    for (const lang of ["ms", "zh", "ta"] as const) {
      const tr = createTranslator(lang);
      const html = renderToStaticMarkup(
        createElement(
          I18nProvider,
          { value: tr },
          createElement(VerdictResultPanel, {
            baselineSchedule,
            simulatedSchedule,
            bufferSen: FIXTURE_F_SETUP.bufferSen,
            purchase,
            mode: "sample",
          }),
        ),
      ).replaceAll("&amp;", "&");
      expect(html).toContain(tr("verdict.counterfactualHeading"));
      expect(html).toContain("RM 600.00");
      expect(html).toContain("RM 2,400.00");
      expect(html).toContain("RM 100.00");
    }
  });

  it("omits counterfactual shortfall block when all simulated months are green", () => {
    const cleanSetup: Setup = {
      incomeSen: 500000,
      fixedCostsSen: 200000,
      bufferSen: 30000,
      startMonth: "2026-12",
    };
    const purchase: Purchase = {
      name: "Headphones",
      amountSen: 50000,
      month: "2027-01",
      method: "cash",
    };
    const baselineSchedule = buildSchedule(cleanSetup, []);
    const simulatedSchedule = buildSchedule(cleanSetup, [], purchase);

    const html = renderToStaticMarkup(
      createElement(
        I18nProvider,
        { value: createTranslator("en") },
        createElement(VerdictResultPanel, {
          baselineSchedule,
          simulatedSchedule,
          bufferSen: cleanSetup.bufferSen,
          purchase,
          mode: "sample",
        }),
      ),
    );
    expect(html.replaceAll("&amp;", "&")).not.toContain(
      "Room & counterfactuals",
    );
  });
});
