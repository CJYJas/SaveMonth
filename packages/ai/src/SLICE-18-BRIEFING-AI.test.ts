import { describe, expect, it } from "vitest";
import type { Plan, Setup } from "@safemonth/core";
import * as aiExports from "./index";
import { createMockProvider } from "./providers/mock";
import type { RoleRouting } from "./provider";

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

function makeDrafterRouting(mock: ReturnType<typeof createMockProvider>): RoleRouting {
  return {
    reader: { primary: mock },
    agent: { primary: mock },
    constraints: { primary: mock },
    fees: { primary: mock },
    drafter: { primary: mock },
  };
}

describe("Stage 1 optional grounded briefing note", () => {
  it("BRIEF-AI-01: grounds model 2-sentence explanation against core schedule and falls back on ungrounded figure", async () => {
    const fn = (aiExports as Record<string, unknown>).draftBriefingNote as (req: {
      setup: Setup;
      plans: readonly Plan[];
      routing: RoleRouting;
    }) => Promise<{ text: string; usedFallbackTemplate: boolean; provenance?: { provider: string } }>;

    const groundedMock = createMockProvider({
      responses: [
        {
          text: "Your plans stack highest in 2027-01 with RM 1,300.00 due, leaving RM 200.00 net. You finish instalments from 2027-04.",
        },
      ],
    });

    const grounded = await fn({
      setup: FIXTURE_F_SETUP,
      plans: FIXTURE_F_PLANS,
      routing: makeDrafterRouting(groundedMock),
    });
    expect(grounded.usedFallbackTemplate).toBe(false);
    expect(grounded.text).toContain("2027-01");
    expect(grounded.provenance?.provider).toBe("mock");

    // Ungrounded RM figure triggers fallback cleanly
    const badMock = createMockProvider({
      responses: [
        { text: "You owe RM 9,999.00 in 2027-01." },
        { text: "You owe RM 8,888.00 in 2027-01." },
      ],
    });
    const fallback = await fn({
      setup: FIXTURE_F_SETUP,
      plans: FIXTURE_F_PLANS,
      routing: makeDrafterRouting(badMock),
    });
    expect(fallback.usedFallbackTemplate).toBe(true);
    expect(fallback.text).not.toContain("RM 9,999.00");
  });
});
