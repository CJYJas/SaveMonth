import { describe, expect, it } from "vitest";
import feeKb from "../../../data/fee-knowledge-base.json";
import samplePlans from "../../../data/sample-plans.json";
import type { Plan, Setup } from "@safemonth/core";
import { draftHardshipLetter } from "./drafter";
import { analyzeFees, verifyFeeItems } from "./fees";
import type { RoleRouting } from "./provider";
import { createMockProvider } from "./providers/mock";

const FIXTURE_SETUP: Setup = samplePlans.setup;
const FIXTURE_PLANS: Plan[] = samplePlans.plans;

function makeRouting(mock: ReturnType<typeof createMockProvider>): RoleRouting {
  return {
    reader: { primary: mock, fallback: mock },
    agent: { primary: mock, fallback: mock },
    constraints: { primary: mock, fallback: mock },
    fees: { primary: mock, fallback: mock },
    drafter: { primary: mock, fallback: mock },
  };
}

describe("SLICE-14 Role 4 fee analyst & verifiers", () => {
  it("SLICE-14: accepts valid quote with whitespace normalisation and rejects fabricated quote, mismatched figure, or missing condition", () => {
    const source =
      "A late payment   fee of RM10\napplies if payment is received after the due date. Early settlement fee is 2.5% of balance.";

    const verified = verifyFeeItems(
      source,
      [
        {
          name: "late_payment",
          amountSen: 1000,
          condition: "payment received after due date",
          quote: "A late payment fee of RM10 applies if payment is received after the due date.",
        },
        {
          name: "early_settlement",
          percent: 2.5,
          condition: "none stated",
          quote: "Early settlement fee is 2.5% of balance.",
        },
        // Fabricated quote (not in source)
        {
          name: "fabricated_fee",
          amountSen: 5000,
          condition: "none stated",
          quote: "An admin fee of RM50 applies monthly.",
        },
        // Mismatched figure (quote says RM10, model claims 2500 sen)
        {
          name: "wrong_figure",
          amountSen: 2500,
          condition: "after due date",
          quote: "A late payment fee of RM10 applies if payment is received after the due date.",
        },
        // Missing condition (blank)
        {
          name: "missing_condition",
          amountSen: 1000,
          condition: "   ",
          quote: "A late payment fee of RM10 applies if payment is received after the due date.",
        },
      ],
      feeKb.entries,
    );

    expect(verified.verifiedFees).toHaveLength(2);
    expect(verified.verifiedFees[0]?.matchedKbEntry?.issuer).toContain(
      "EXAMPLE ISSUER",
    );
    expect(verified.rejectedFees).toHaveLength(3);
  });

  it("SLICE-14: analyzeFees rejects fabricated clauses from mock model", async () => {
    const mock = createMockProvider({
      responses: [
        {
          text: JSON.stringify({
            fees: [
              {
                name: "late_payment",
                amountSen: 1000,
                condition: "payment received after due date",
                quote:
                  "A late payment fee of RM10 applies if payment is received after the due date.",
              },
              {
                name: "invented_penalty",
                amountSen: 9900,
                condition: "always",
                quote: "A RM99 penalty applies automatically.",
              },
            ],
          }),
        },
      ],
    });

    const out = await analyzeFees({
      termsText:
        "A late payment fee of RM10 applies if payment is received after the due date.",
      routing: makeRouting(mock),
      knowledgeBase: feeKb.entries,
    });

    expect(out.verifiedFees).toHaveLength(1);
    expect(out.rejectedFees).toHaveLength(1);
    expect(out.rejectedFees[0]?.name).toBe("invented_penalty");
  });
});

describe("SLICE-14 Role 5 drafter", () => {
  it("SLICE-14: grounds hardship letter figures against schedule and falls back to template if model hallucinates twice", async () => {
    const goodMock = createMockProvider({
      responses: [
        {
          text: "Dear Issuer, in 2027-01 my net cash flow drops to RM200.00 due to RM600.00 and RM700.00 instalments. I request a restructuring plan.",
        },
      ],
    });

    const okDraft = await draftHardshipLetter({
      setup: FIXTURE_SETUP,
      plans: FIXTURE_PLANS,
      routing: makeRouting(goodMock),
    });
    expect(okDraft.usedFallbackTemplate).toBe(false);
    expect(okDraft.draftText).toContain("RM200.00");

    // Twice fabricated -> template fallback
    const badMock = createMockProvider({
      responses: [
        { text: "My balance in 2027-01 is -RM8,888.00." },
        { text: "Actually in 2029-12 I owe RM7,777.00." },
      ],
    });
    const fallbackDraft = await draftHardshipLetter({
      setup: FIXTURE_SETUP,
      plans: FIXTURE_PLANS,
      routing: makeRouting(badMock),
    });
    expect(fallbackDraft.usedFallbackTemplate).toBe(true);
    expect(fallbackDraft.rejectedAttempts).toBe(2);
    expect(fallbackDraft.draftText).toContain("RM 3,800.00");
  });
});
