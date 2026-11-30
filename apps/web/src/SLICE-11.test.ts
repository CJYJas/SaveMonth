import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import samplePlans from "../../../data/sample-plans.json";
import { buildSchedule, runMonteCarlo } from "@safemonth/core";
import { ScheduleView } from "./components/ScheduleView";

describe("SLICE-11 ScheduleView P(green)", () => {
  it("SLICE-11: displays P(green) per month on the 12-month view", () => {
    const schedule = buildSchedule(samplePlans.setup, samplePlans.plans);
    const mc = runMonteCarlo(samplePlans.setup, samplePlans.plans, undefined, {
      expenseSdPct: 0,
      incomeSdPct: 0,
      seed: 202612,
    });
    const probabilities = Object.fromEntries(
      mc.months.map((m) => [m.month, m.pGreen]),
    );

    const html = renderToStaticMarkup(
      createElement(ScheduleView, {
        schedule,
        probabilities,
      }),
    );

    expect(html).toContain("P(green)");
    expect(html).toContain("100%");
    expect(html).toContain("0%");
  });
});
