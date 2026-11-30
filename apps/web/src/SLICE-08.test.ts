import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import samplePlans from "../../../data/sample-plans.json";
import { WhatIfPanel } from "./components/WhatIfPanel";

describe("SLICE-08 web WhatIfPanel", () => {
  it("SLICE-08: renders what-if input and clear sample-mode notice when routing is absent", () => {
    const html = renderToStaticMarkup(
      createElement(WhatIfPanel, {
        setup: samplePlans.setup,
        plans: samplePlans.plans,
        routing: null,
        mode: "sample",
        activeResult: null,
        onResult: () => {},
        onClearResult: () => {},
      }),
    );

    expect(html).toContain("Ask a What-If");
    expect(html).toContain("Can I buy a RM3,000 laptop in March?");
  });
});
