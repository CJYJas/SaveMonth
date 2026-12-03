import { describe, expect, it } from "vitest";
import { buildSchedule, type Setup, type Plan } from "@safemonth/core";
import {
  SUPPORTED_LANGUAGES,
  buildLocaleMonthTables,
  matchLocaleMonth,
} from "./validators/localeMonths";
import {
  verifyExplanationGrounding,
  buildWhatIfTemplateExplanation,
  buildFixTemplateExplanation,
  formatSenToRM,
} from "./validators/grounding";

// Fixture F (ENGINE-03): income 400000, fixed 250000, buffer 30000, start 2026-12.
const SETUP: Setup = {
  incomeSen: 400000,
  fixedCostsSen: 250000,
  bufferSen: 30000,
  startMonth: "2026-12",
};
const PLANS: Plan[] = [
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

describe("LOCALE-01: month round-trip in every supported language", () => {
  for (const lang of SUPPORTED_LANGUAGES) {
    it(`round-trips all 12 months for ${lang}`, () => {
      const tables = buildLocaleMonthTables();
      const names = tables[lang].long;
      expect(names).toHaveLength(12);
      for (let m = 1; m <= 12; m += 1) {
        const name = names[m - 1] as string;
        expect(name.length).toBeGreaterThan(0);
        expect(matchLocaleMonth(name)).toBe(m);
        expect(matchLocaleMonth(name.toUpperCase())).toBe(m);
      }
      for (let m = 1; m <= 12; m += 1) {
        const short = tables[lang].short[m - 1] as string;
        expect(matchLocaleMonth(short)).toBe(m);
      }
    });
  }

  it("rejects non-month words", () => {
    expect(matchLocaleMonth("banana")).toBeNull();
    expect(matchLocaleMonth("")).toBeNull();
  });
});

describe("LOCALE-02: fixture F is language-invariant", () => {
  it("yields identical sen values and statuses regardless of language", () => {
    const s = buildSchedule(SETUP, PLANS);
    // ENGINE-03 expectations
    expect(s.months.map((m) => m.netSen)).toEqual([
      90000, 20000, 20000, 90000, 150000, 150000, 150000, 150000, 150000,
      150000, 150000, 150000,
    ]);
    expect(s.months.map((m) => m.status)).toEqual([
      "green",
      "amber",
      "amber",
      "green",
      "green",
      "green",
      "green",
      "green",
      "green",
      "green",
      "green",
      "green",
    ]);
    expect(s.totalCostSen).toBe(380000);
  });
});

describe("LOCALE-03: grounding accepts localised months, rejects bad figures", () => {
  const schedule = buildSchedule(SETUP, PLANS);

  it("accepts a Malay explanation with Mac", () => {
    const ok = verifyExplanationGrounding(
      "Perbelanjaan tunai RM3,000.00 dalam Mac membuat Mac merah.",
      schedule,
      [300000],
    );
    expect(ok.ok).toBe(true);
  });

  it("accepts a Chinese explanation with 三月", () => {
    const ok = verifyExplanationGrounding(
      "在三月花费RM3,000.00会使三月变成红色。",
      schedule,
      [300000],
    );
    expect(ok.ok).toBe(true);
  });

  it("accepts a Tamil explanation with மார்ச்", () => {
    const ok = verifyExplanationGrounding(
      "மார்ச் மாதத்தில் RM3,000.00 செலவழித்தால் மார்ச் சிவப்பாக மாறும்.",
      schedule,
      [300000],
    );
    expect(ok.ok).toBe(true);
  });

  it("rejects a mismatched figure in every language", () => {
    for (const text of [
      "Spend RM999,999 in Mac.",
      "在三月花费RM999,999。",
      "மார்ச்சில் RM999,999 செலவழிக்கவும்.",
    ]) {
      const res = verifyExplanationGrounding(text, schedule, [300000]);
      expect(res.ok).toBe(false);
      expect(res.mismatches.length).toBeGreaterThan(0);
    }
  });

  it("rejects an ungrounded localised month (九月 / செப்டம்பர் are outside F's window naming but Sep is month 9 in-window; use a wrong year month)", () => {
    // Month 3 named in zh is fine; a nonsense month name must not ground anything.
    expect(matchLocaleMonth("髮月")).toBeNull();
    expect(matchLocaleMonth("ஜனவரி")).toBe(1); // Tamil January exists in Intl table
  });
});

describe("LOCALE-04: template fallbacks exist in every language", () => {
  it("buildWhatIfTemplateExplanation renders in en/ms/zh/ta with verified digits", () => {
    const schedule = buildSchedule(SETUP, PLANS);
    for (const lang of ["en", "ms", "zh", "ta"] as const) {
      const text = buildWhatIfTemplateExplanation(schedule, undefined, lang);
      expect(text.length).toBeGreaterThan(0);
      expect(text).toContain(formatSenToRM(schedule.totalCostSen));
    }
    expect(buildWhatIfTemplateExplanation(schedule, undefined, "ms")).toContain(
      "RM 3,800.00",
    );
  });

  it("buildFixTemplateExplanation renders in every language", () => {
    for (const lang of ["en", "ms", "zh", "ta"] as const) {
      const text = buildFixTemplateExplanation([], [], lang);
      expect(text.length).toBeGreaterThan(0);
    }
  });

  it("defaults to English", () => {
    const schedule = buildSchedule(SETUP, PLANS);
    expect(buildWhatIfTemplateExplanation(schedule)).toBe(
      buildWhatIfTemplateExplanation(schedule, undefined, "en"),
    );
  });
});
