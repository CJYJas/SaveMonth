import { describe, expect, it } from "vitest";
import type { Setup } from "@safemonth/core";
import {
  answerIntentQuestion,
  intentToPlanDraft,
  intentToPurchase,
  nextIntentQuestion,
  parseIntent,
  parseSpokenNumberWords,
} from "./index";
import { createMockProvider } from "./providers/mock";
import type { RoleRouting } from "./provider";

const FIXTURE_SETUP: Setup = {
  startMonth: "2026-12",
  incomeSen: 400000,
  fixedCostsSen: 250000,
  bufferSen: 50000,
};

function makeIntentRouting(mock: ReturnType<typeof createMockProvider>): RoleRouting {
  return {
    reader: { primary: mock },
    agent: { primary: mock },
    constraints: { primary: mock },
    fees: { primary: mock },
    drafter: { primary: mock },
  };
}

describe("SLICE-17 Step 2 spec cases: parseIntent & chip questions", () => {
  it("INTENT-01: parses English purchase with instalments, drops missing month to flagged next-month & 0% interest defaults", async () => {
    const text = "I want to buy a 4000 ringgit laptop with monthly instalments for 1 year";
    const mock = createMockProvider({
      responses: [
        {
          text: JSON.stringify({
            kind: "purchase",
            fields: {
              name: { value: "Laptop", sourceText: "laptop" },
              amount: { value: "4000", sourceText: "4000 ringgit" },
              method: { value: "instalment", sourceText: "monthly instalments" },
              n: { value: "1 year", sourceText: "1 year" },
              month: { value: null, sourceText: "" },
              totalInterest: { value: null, sourceText: "" },
              monthlyAmount: { value: null, sourceText: "" },
              remainingInstalments: { value: null, sourceText: "" },
              firstDueMonth: { value: null, sourceText: "" },
            },
          }),
        },
      ],
    });

    const parsed = await parseIntent({
      input: text,
      setup: FIXTURE_SETUP,
      routing: makeIntentRouting(mock),
    });

    expect(parsed.kind).toBe("purchase");
    expect(parsed.fields.name.value).toBe("Laptop");
    expect(parsed.fields.amountSen.value).toBe(400000);
    expect(parsed.fields.method.value).toBe("instalment");
    expect(parsed.fields.n.value).toBe(12);
    expect(parsed.missing).toContain("month");
    expect(parsed.fields.month.value).toBe("2027-01"); // next month after 2026-12
    expect(parsed.fields.month.flagged).toBe(true);
    expect(parsed.fields.totalInterestSen.value).toBe(0);
    expect(parsed.fields.totalInterestSen.flagged).toBe(true);
    expect(parsed.provenance?.provider).toBe("mock");
  });

  it("INTENT-02: parses Bahasa Melayu / Manglish purchase RM2,500 over 6 bulan", async () => {
    const text = "Saya nak beli phone RM2,500 bayar 6 bulan";
    const mock = createMockProvider({
      responses: [
        {
          text: JSON.stringify({
            kind: "purchase",
            fields: {
              name: { value: "Phone", sourceText: "phone" },
              amount: { value: "RM2,500", sourceText: "RM2,500" },
              method: { value: "instalment", sourceText: "bayar 6 bulan" },
              n: { value: "6", sourceText: "6 bulan" },
              month: { value: null, sourceText: "" },
              totalInterest: { value: null, sourceText: "" },
              monthlyAmount: { value: null, sourceText: "" },
              remainingInstalments: { value: null, sourceText: "" },
              firstDueMonth: { value: null, sourceText: "" },
            },
          }),
        },
      ],
    });

    const parsed = await parseIntent({
      input: text,
      setup: FIXTURE_SETUP,
      routing: makeIntentRouting(mock),
    });

    expect(parsed.kind).toBe("purchase");
    expect(parsed.fields.amountSen.value).toBe(250000);
    expect(parsed.fields.method.value).toBe("instalment");
    expect(parsed.fields.n.value).toBe(6);
  });

  it("INTENT-03: parses existing plan sentence into plan intent with firstDueMonth 2026-12", async () => {
    const text = "My phone plan is 600 a month for 4 more months starting December";
    const mock = createMockProvider({
      responses: [
        {
          text: JSON.stringify({
            kind: "plan",
            fields: {
              name: { value: "Phone plan", sourceText: "phone plan" },
              amount: { value: null, sourceText: "" },
              method: { value: null, sourceText: "" },
              n: { value: null, sourceText: "" },
              month: { value: null, sourceText: "" },
              totalInterest: { value: null, sourceText: "" },
              monthlyAmount: { value: "600", sourceText: "600" },
              remainingInstalments: { value: "4", sourceText: "4 more months" },
              firstDueMonth: { value: "2026-12", sourceText: "December" },
            },
          }),
        },
      ],
    });

    const parsed = await parseIntent({
      input: text,
      setup: FIXTURE_SETUP,
      routing: makeIntentRouting(mock),
    });

    expect(parsed.kind).toBe("plan");
    expect(parsed.fields.monthlyAmountSen.value).toBe(60000);
    expect(parsed.fields.remainingInstalments.value).toBe(4);
    expect(parsed.fields.firstDueMonth.value).toBe("2026-12");
  });

  it("INTENT-04: partial purchase 'I want a laptop' never invents amount and asks amount via tappable chips", async () => {
    const text = "I want a laptop";
    const mock = createMockProvider({
      responses: [
        {
          text: JSON.stringify({
            kind: "purchase",
            fields: {
              name: { value: "Laptop", sourceText: "laptop" },
              amount: { value: null, sourceText: "" },
              method: { value: null, sourceText: "" },
              n: { value: null, sourceText: "" },
              month: { value: null, sourceText: "" },
              totalInterest: { value: null, sourceText: "" },
              monthlyAmount: { value: null, sourceText: "" },
              remainingInstalments: { value: null, sourceText: "" },
              firstDueMonth: { value: null, sourceText: "" },
            },
          }),
        },
      ],
    });

    const parsed = await parseIntent({
      input: text,
      setup: FIXTURE_SETUP,
      routing: makeIntentRouting(mock),
    });

    expect(parsed.kind).toBe("purchase");
    expect(parsed.fields.name.value).toBe("Laptop");
    expect(parsed.fields.amountSen.value).toBeNull();
    expect(parsed.missing).toContain("amountSen");

    const q = nextIntentQuestion(
      parsed,
      FIXTURE_SETUP,
      [],
    );
    expect(q).not.toBeNull();
    expect(q?.field).toBe("amountSen");
    expect(q?.chips.length).toBeGreaterThan(0);

    // Interactive chip resolution produces a previewable Purchase
    const step1 = answerIntentQuestion(parsed, "amountSen", "RM 2,500", FIXTURE_SETUP);
    const q2 = nextIntentQuestion(step1, FIXTURE_SETUP, []);
    expect(q2?.field).toBe("method");
    const step2 = answerIntentQuestion(step1, "method", "6 months", FIXTURE_SETUP);
    expect(intentToPurchase(step2)).toEqual({
      name: "Laptop",
      amountSen: 250000,
      month: "2027-01",
      method: "instalment",
      n: 6,
      totalInterestSen: 0,
    });
  });

  it("INTENT-05: gibberish and parse failures return unclear with no invented fields; sourceText mismatch drops field to missing", async () => {
    const gibberish = "asdf qwerty xyz";
    const mockGibberish = createMockProvider({
      responses: [
        {
          text: JSON.stringify({
            kind: "unclear",
            fields: {
              name: { value: "Free gift", sourceText: "Free gift" },
              amount: { value: "999", sourceText: "999" },
              method: { value: null, sourceText: "" },
              n: { value: null, sourceText: "" },
              month: { value: null, sourceText: "" },
              totalInterest: { value: null, sourceText: "" },
              monthlyAmount: { value: null, sourceText: "" },
              remainingInstalments: { value: null, sourceText: "" },
              firstDueMonth: { value: null, sourceText: "" },
            },
          }),
        },
      ],
    });

    const parsedGibberish = await parseIntent({
      input: gibberish,
      setup: FIXTURE_SETUP,
      routing: makeIntentRouting(mockGibberish),
    });

    expect(parsedGibberish.kind).toBe("unclear");
    expect(parsedGibberish.fields.name.value).toBeNull();
    expect(parsedGibberish.fields.amountSen.value).toBeNull();

    // Direct sourceText mismatch: value claims RM5000 while sourceText says RM2,500 -> dropped to missing
    const mismatchText = "Saya nak beli phone RM2,500 bayar 6 bulan";
    const mockMismatch = createMockProvider({
      responses: [
        {
          text: JSON.stringify({
            kind: "purchase",
            fields: {
              name: { value: "Phone", sourceText: "phone" },
              amount: { value: "5000", sourceText: "RM2,500" },
              method: { value: "instalment", sourceText: "bayar 6 bulan" },
              n: { value: "6", sourceText: "6 bulan" },
              month: { value: "2027-03", sourceText: "December" },
              totalInterest: { value: null, sourceText: "" },
              monthlyAmount: { value: null, sourceText: "" },
              remainingInstalments: { value: null, sourceText: "" },
              firstDueMonth: { value: null, sourceText: "" },
            },
          }),
        },
      ],
    });

    const parsedMismatch = await parseIntent({
      input: mismatchText,
      setup: FIXTURE_SETUP,
      routing: makeIntentRouting(mockMismatch),
    });

    expect(parsedMismatch.fields.amountSen.value).toBeNull();
    expect(parsedMismatch.missing).toContain("amountSen");
    expect(parsedMismatch.missing).toContain("month");

    // Malformed JSON / cascade failure never fails outright
    const mockBroken = createMockProvider({
      responses: [{ text: "not json" }, { text: "{broken" }],
    });
    const safeFallback = await parseIntent({
      input: "Laptop 3000",
      setup: FIXTURE_SETUP,
      routing: makeIntentRouting(mockBroken),
    });
    expect(safeFallback.kind).toBe("unclear");
    expect(safeFallback.fields.amountSen.value).toBeNull();

    // Missing plan field remains flagged in intentToPlanDraft so confirm card blocks auto-save
    const planDraft = intentToPlanDraft(safeFallback);
    expect(planDraft.flaggedFields).toContain("monthlyAmount");
  });

  it("INTENT-06: retains spoken Malay/English number words from ASR transcripts without dropping amount or term", async () => {
    expect(parseSpokenNumberWords("dua ribu ringgit")).toBe(2000);
    expect(parseSpokenNumberWords("seribu lima ratus")).toBe(1500);
    expect(parseSpokenNumberWords("dua ratus lima puluh")).toBe(250);
    expect(parseSpokenNumberWords("dua belas bulan")).toBe(12);
    expect(parseSpokenNumberWords("setahun")).toBe(1);
    expect(parseSpokenNumberWords("dua tahun")).toBe(2);
    expect(parseSpokenNumberWords("twenty four months")).toBe(24);
    expect(parseSpokenNumberWords("I want a laptop")).toBeNull();

    const text =
      "nak beli laptop dua ribu ringgit boleh i buat installment dua belas bulan";
    const mock = createMockProvider({
      responses: [
        {
          text: JSON.stringify({
            kind: "purchase",
            fields: {
              name: { value: "laptop", sourceText: "laptop" },
              amount: { value: "2000", sourceText: "dua ribu ringgit" },
              method: { value: "instalment", sourceText: "installment" },
              n: { value: "12", sourceText: "dua belas bulan" },
              month: { value: null, sourceText: "" },
              totalInterest: { value: null, sourceText: "" },
              monthlyAmount: { value: null, sourceText: "" },
              remainingInstalments: { value: null, sourceText: "" },
              firstDueMonth: { value: null, sourceText: "" },
            },
          }),
        },
      ],
    });

    const parsed = await parseIntent({
      input: text,
      setup: FIXTURE_SETUP,
      routing: makeIntentRouting(mock),
    });

    expect(parsed.kind).toBe("purchase");
    expect(parsed.fields.name.value).toBe("laptop");
    expect(parsed.fields.amountSen.value).toBe(200000);
    expect(parsed.missing).not.toContain("amountSen");
    expect(parsed.fields.n.value).toBe(12);
  });
});
