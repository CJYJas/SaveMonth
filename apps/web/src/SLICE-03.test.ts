import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { buildSchedule } from "@safemonth/core";
import { ScheduleView } from "./components/ScheduleView";
import { formatSenToRM } from "./format";
import { parsePlanForm, parseSetupForm } from "./manualForm";

describe("SLICE-03 manual flow", () => {
  it("SLICE-03 / ENGINE-03: Fixture F entered as hand-typed strings produces ENGINE-03 statuses and rendered 12-month view", () => {
    const setupRes = parseSetupForm({
      income: "RM4,000.00",
      fixedCosts: "2500",
      buffer: "300",
      startMonth: "2026-12",
    });
    expect(setupRes.ok).toBe(true);
    if (!setupRes.ok) return;

    const planARes = parsePlanForm(
      {
        name: "Sample phone plan",
        monthlyAmount: "RM600",
        remainingInstalments: "4",
        firstDueMonth: "15 Dis 2026",
      },
      "A",
    );
    const planBRes = parsePlanForm(
      {
        name: "Sample appliance plan",
        monthlyAmount: "RM 700.00",
        remainingInstalments: "2",
        firstDueMonth: "2027-01",
      },
      "B",
    );
    expect(planARes.ok).toBe(true);
    expect(planBRes.ok).toBe(true);
    if (!planARes.ok || !planBRes.ok) return;

    const schedule = buildSchedule(setupRes.value, [
      planARes.value,
      planBRes.value,
    ]);

    expect(schedule.months.map((m) => [m.month, m.status])).toEqual([
      ["2026-12", "green"],
      ["2027-01", "amber"],
      ["2027-02", "amber"],
      ["2027-03", "green"],
      ["2027-04", "green"],
      ["2027-05", "green"],
      ["2027-06", "green"],
      ["2027-07", "green"],
      ["2027-08", "green"],
      ["2027-09", "green"],
      ["2027-10", "green"],
      ["2027-11", "green"],
    ]);

    const html = renderToStaticMarkup(createElement(ScheduleView, { schedule }));
    expect(html).toContain("2026-12");
    expect(html).toContain("RM 900.00");
    expect(html).toContain("2027-01");
    expect(html).toContain("RM 200.00");
    expect(html).toContain("amber");
    expect(html).toContain("green");
    expect(html).toContain("RM 3,800.00");
  });

  it("SLICE-03: rejects ambiguous money, non-integer instalments, and flags ambiguous slash dates", () => {
    const badSetup = parseSetupForm({
      income: "1.200,00",
      fixedCosts: "RM-10",
      buffer: "",
      startMonth: "31/04/2026",
    });
    expect(badSetup.ok).toBe(false);
    if (badSetup.ok) return;
    expect(badSetup.errors.income).toBeTruthy();
    expect(badSetup.errors.fixedCosts).toBeTruthy();
    expect(badSetup.errors.buffer).toBeTruthy();
    expect(badSetup.errors.startMonth).toBeTruthy();

    const slashDatePlan = parsePlanForm(
      {
        name: "Phone",
        monthlyAmount: "RM100",
        remainingInstalments: "3.5",
        firstDueMonth: "03/04/2026",
      },
      "X",
    );
    expect(slashDatePlan.ok).toBe(false);
    if (slashDatePlan.ok) return;
    expect(slashDatePlan.errors.remainingInstalments).toBeTruthy();
    expect(slashDatePlan.assumptions.firstDueMonth).toEqual([
      "slash-date-assumed-dd-mm",
    ]);
  });

  it("SLICE-03: formats integer sen to RM strings without floats", () => {
    expect(formatSenToRM(0)).toBe("RM 0.00");
    expect(formatSenToRM(5)).toBe("RM 0.05");
    expect(formatSenToRM(90000)).toBe("RM 900.00");
    expect(formatSenToRM(380000)).toBe("RM 3,800.00");
    expect(formatSenToRM(-210000)).toBe("-RM 2,100.00");
  });
});
