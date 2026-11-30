import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import samplePlans from "../../../data/sample-plans.json";
import { FeesAndDrafterPanel } from "./components/FeesAndDrafterPanel";

describe("SLICE-14 web FeesAndDrafterPanel", () => {
  it("SLICE-14: displays full clause with condition, UI verification disclaimer, and editable letter notice", () => {
    const html = renderToStaticMarkup(
      createElement(FeesAndDrafterPanel, {
        setup: samplePlans.setup,
        plans: samplePlans.plans,
        routing: null,
        mode: "sample",
        initialFeeResult: {
          verifiedFees: [
            {
              name: "late_payment",
              amountSen: 1000,
              condition: "payment received after due date",
              quote:
                "A late payment fee of RM10 applies if payment is received after the due date.",
            },
          ],
          rejectedFees: [],
        },
        initialDraftText: "Editable restructuring draft",
      }),
    );

    expect(html).toContain(
      "A late payment fee of RM10 applies if payment is received after the due date.",
    );
    expect(html).toContain("payment received after due date");
    expect(html).toContain(
      "Checks prove the text exists, not that the model understood it",
    );
    expect(html).toContain("Editable restructuring draft");
    expect(html).toContain("never sends");
  });
});
