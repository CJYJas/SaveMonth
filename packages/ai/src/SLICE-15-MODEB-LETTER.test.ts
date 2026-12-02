import { describe, expect, it } from "vitest";
import { solveBehindProposals } from "@safemonth/core";
import samplePlans from "../../../data/sample-plans.json";
import { draftBehindLetter } from "./behind";
import { type RoleRouting } from "./provider";
import { createMockProvider } from "./providers/mock";

describe("Mode B (I'm behind) hardship catch-up letter & grounding", () => {
  it("MODEB-LETTER-01: rejects fabricated amounts via draftHardshipLetter grounding, uses PII placeholders, and avoids inventing late fees", async () => {
    const behind = solveBehindProposals(
      samplePlans.setup,
      samplePlans.plans,
      100000,
    );
    const proposal = behind.proposals[0]!;
    expect(proposal).toBeDefined();

    const badDraftProvider = createMockProvider({
      name: "bad-drafter",
      responses: [
        {
          text: "Dear Issuer, I will pay RM 99,999.00 on 2026-12 with a RM 50.00 late fee.",
        },
        {
          text: "Dear Issuer, please approve RM 99,999.00 with RM 50.00 late fee.",
        },
      ],
    });
    const routing: RoleRouting = {
      reader: { primary: createMockProvider() },
      agent: { primary: createMockProvider() },
      constraints: { primary: createMockProvider() },
      fees: { primary: createMockProvider() },
      drafter: { primary: badDraftProvider },
    };

    const res = await draftBehindLetter({
      setup: samplePlans.setup,
      plans: samplePlans.plans,
      overdueAmountSen: 100000,
      proposal,
      issuer: "Sample Issuer",
      routing,
    });

    expect(res.usedFallbackTemplate).toBe(true);
    expect(res.rejectedAttempts).toBeGreaterThanOrEqual(1);
    expect(res.groundingMismatches.length).toBeGreaterThan(0);
    expect(res.draftText).not.toContain("RM 99,999.00");
    expect(res.draftText).not.toContain("RM 50.00");
    expect(res.draftText).toContain("[Your name]");
    expect(res.draftText).toContain("[Account number]");
    expect(res.draftText).toContain("RM 1,000.00");
    expect(res.provenance?.role).toBe("drafter");
  });

  it("MODEB-LETTER-02: omits unstated late-instalment count and includes fees only when verified by analyzeFees", async () => {
    const behind = solveBehindProposals(
      samplePlans.setup,
      samplePlans.plans,
      100000,
    );
    const proposal = behind.proposals[0]!;

    const routing: RoleRouting = {
      reader: { primary: createMockProvider() },
      agent: { primary: createMockProvider() },
      constraints: { primary: createMockProvider() },
      fees: { primary: createMockProvider() },
      drafter: {
        primary: createMockProvider({
          name: "drafter-mock",
          responses: [
            {
              text: "Dear Sample Issuer, I am behind by RM 1,000.00 (late charge clause RM 10.00). [Your name] [Account number]",
            },
          ],
        }),
      },
    };

    const withoutVerifiedFee = await draftBehindLetter({
      setup: samplePlans.setup,
      plans: samplePlans.plans,
      overdueAmountSen: 100000,
      proposal,
      issuer: "Sample Issuer",
      routing,
    });
    expect(withoutVerifiedFee.draftText).not.toContain("instalments late");

    const routingWithFee: RoleRouting = {
      reader: { primary: createMockProvider() },
      agent: { primary: createMockProvider() },
      constraints: { primary: createMockProvider() },
      fees: { primary: createMockProvider() },
      drafter: {
        primary: createMockProvider({
          name: "drafter-mock",
          responses: [
            {
              text: "Dear Sample Issuer, I am 2 instalments behind by RM 1,000.00 (late charge clause RM 10.00). [Your name] [Account number]",
            },
          ],
        }),
      },
    };

    const withVerifiedFeeAndCount = await draftBehindLetter({
      setup: samplePlans.setup,
      plans: samplePlans.plans,
      overdueAmountSen: 100000,
      lateInstalments: 2,
      proposal,
      verifiedFees: [
        {
          name: "late_payment",
          amountSen: 1000,
          condition: "payment received after due date",
          quote:
            "A late payment fee of RM10 applies if payment is received after the due date.",
        },
      ],
      routing: routingWithFee,
    });
    expect(withVerifiedFeeAndCount.usedFallbackTemplate).toBe(false);
    expect(withVerifiedFeeAndCount.draftText).toContain("RM 10.00");
    expect(withVerifiedFeeAndCount.draftText).toContain("2 instalments behind");
  });
});
