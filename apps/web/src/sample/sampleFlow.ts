import {
  buildSchedule,
  optimiseWishlist,
  type Plan,
  type Purchase,
  type Setup,
  type WishlistItem,
  type WishlistPlanResult,
} from "@safemonth/core";
import { createMockProvider, type RoleRouting } from "@safemonth/ai";
import samplePlans from "../../../../data/sample-plans.json";

export const SAMPLE_FIXTURE_SETUP: Setup = samplePlans.setup;
export const SAMPLE_FIXTURE_PLANS: Plan[] = samplePlans.plans;

export const SAMPLE_PLAN_A_TEXT =
  "Sample phone plan | RM600/bulan x 4 remaining | First due 2026-12";
export const SAMPLE_PLAN_B_TEXT =
  "Sample appliance plan | RM700 x 2 months | Due 01/15/2027";
export const SAMPLE_DEMO_PURCHASE_QUESTION =
  "Can I buy a RM3,000 laptop in March?";

const ENGINE_04_PURCHASE: Purchase = {
  name: "Laptop",
  amountSen: 300000,
  month: "2027-03",
  method: "cash",
};

function makeSampleReaderJson(fields: {
  name: string;
  monthlyAmount: string;
  remainingInstalments: string;
  firstDueMonth: string;
}): string {
  return JSON.stringify({
    plans: [
      {
        name: { value: fields.name, sourceText: fields.name },
        monthlyAmount: {
          value: fields.monthlyAmount,
          sourceText: fields.monthlyAmount,
        },
        remainingInstalments: {
          value: fields.remainingInstalments,
          sourceText: fields.remainingInstalments,
        },
        firstDueMonth: {
          value: fields.firstDueMonth,
          sourceText: fields.firstDueMonth,
        },
      },
    ],
  });
}

export type SampleScenario =
  | "planA"
  | "planB"
  | "whatIf"
  | "fix"
  | "constraints"
  | "fees"
  | "drafter"
  | "behind";

/**
 * Deterministic offline RoleRouting for Sample mode (no auth, no network, no model).
 */
export function createSampleRouting(scenario: SampleScenario): RoleRouting {
  let provider = createMockProvider();

  if (scenario === "planA") {
    const s600 = makeSampleReaderJson({
      name: "Sample phone plan",
      monthlyAmount: "RM600",
      remainingInstalments: "4",
      firstDueMonth: "2026-12",
    });
    const s500 = makeSampleReaderJson({
      name: "Sample phone plan",
      monthlyAmount: "RM500",
      remainingInstalments: "4",
      firstDueMonth: "2026-12",
    });
    provider = createMockProvider({
      name: "sample-reader-planA",
      responses: [{ text: s600 }, { text: s500 }, { text: s600 }],
    });
  } else if (scenario === "planB") {
    const sB = makeSampleReaderJson({
      name: "Sample appliance plan",
      monthlyAmount: "RM700",
      remainingInstalments: "2",
      firstDueMonth: "01/15/2027",
    });
    provider = createMockProvider({
      name: "sample-reader-planB",
      responses: [{ text: sB }, { text: sB }, { text: sB }],
    });
  } else if (scenario === "whatIf") {
    provider = createMockProvider({
      name: "sample-whatif",
      responses: [
        {
          toolCalls: [
            {
              id: "sample-sim-1",
              name: "simulate_purchase",
              arguments: {
                name: "Laptop",
                amountSen: 300000,
                month: "2027-03",
                method: "cash",
              },
            },
          ],
        },
        {
          text: "No: buying the RM3,000.00 laptop with cash in 2027-03 turns March red at -RM2,100.00.",
        },
      ],
    });
  } else if (scenario === "fix") {
    provider = createMockProvider({
      name: "sample-fix",
      responses: [
        {
          toolCalls: [
            {
              id: "sample-move",
              name: "move_purchase",
              arguments: {
                purchase: ENGINE_04_PURCHASE,
                newMonth: "2027-04",
              },
            },
            {
              id: "sample-prepay",
              name: "prepay_plan",
              arguments: { planId: "B", month: "2026-12" },
            },
            {
              id: "sample-inst6",
              name: "simulate_purchase",
              arguments: {
                name: "Laptop",
                amountSen: 300000,
                month: "2027-03",
                method: "instalment",
                n: 6,
                totalInterestSen: 0,
              },
            },
          ],
        },
        {
          text: "A 6-month 0% instalment from 2027-03 keeps March green at RM400.00; moving cash to 2027-04 and prepaying Plan B in 2026-12 were rejected.",
        },
      ],
    });
  } else if (scenario === "constraints") {
    provider = createMockProvider({
      name: "sample-constraints",
      responses: [
        {
          text: JSON.stringify({
            constraints: [
              {
                type: "no_new_instalments",
                sourceText: "no new instalments",
              },
              {
                type: "protect_savings",
                sourceText: "keep savings untouched",
              },
            ],
            unparsed: [],
          }),
        },
      ],
    });
  } else if (scenario === "fees") {
    provider = createMockProvider({
      name: "sample-fees",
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
            ],
          }),
        },
      ],
    });
  } else if (scenario === "drafter") {
    provider = createMockProvider({
      name: "sample-drafter",
      responses: [
        {
          text: "Dear Issuer, my 12-month schedule shows tight cash flow in 2027-01 and 2027-02 at RM200.00 net due to RM600.00 and RM700.00 monthly instalments. I kindly request a restructuring option.",
        },
      ],
    });
  } else if (scenario === "behind") {
    provider = createMockProvider({
      name: "sample-behind-drafter",
      responses: [
        {
          text: "Dear Sample Issuer,\n\nI am writing regarding an overdue balance of RM 1,000.00 on account [Account number]. As a proposed catch-up request for your review and decision (not an agreed arrangement), I would like to request 6 monthly instalments starting 2026-12 (RM 166.66/month initially, while noting tight cash flow in 2027-01 and 2027-02).\n\nSincerely,\n[Your name]\nAccount: [Account number]",
        },
      ],
    });
  }

  return {
    reader: { primary: provider, fallback: provider },
    agent: { primary: provider, fallback: provider },
    constraints: { primary: provider, fallback: provider },
    fees: { primary: provider, fallback: provider },
    drafter: { primary: provider, fallback: provider },
  };
}

/**
 * Deterministic offline intent-parsing routing for Sample mode (zero network requests).
 */
export function createSampleIntentRouting(
  input: string,
  hasImage = false,
): RoleRouting {
  const lower = input.toLowerCase();

  let jsonPayload: Record<string, unknown>;
  if (lower.includes("4000") && lower.includes("laptop")) {
    jsonPayload = {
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
    };
  } else if (lower.includes("2,500") || lower.includes("2500")) {
    jsonPayload = {
      kind: "purchase",
      fields: {
        name: { value: "Phone", sourceText: lower.includes("phone") ? "phone" : "" },
        amount: {
          value: lower.includes("rm2,500") ? "RM2,500" : "2500",
          sourceText: lower.includes("rm2,500") ? "RM2,500" : "2500",
        },
        method: { value: "instalment", sourceText: lower.includes("6 bulan") ? "6 bulan" : "" },
        n: {
          value: lower.includes("6 bulan") ? "6 bulan" : "6",
          sourceText: lower.includes("6 bulan") ? "6 bulan" : "6",
        },
        month: { value: null, sourceText: "" },
        totalInterest: { value: null, sourceText: "" },
        monthlyAmount: { value: null, sourceText: "" },
        remainingInstalments: { value: null, sourceText: "" },
        firstDueMonth: { value: null, sourceText: "" },
      },
    };
  } else if (lower.includes("3,000") || lower.includes("3000")) {
    jsonPayload = {
      kind: "purchase",
      fields: {
        name: { value: "Laptop", sourceText: lower.includes("laptop") ? "laptop" : "" },
        amount: {
          value: lower.includes("rm3,000") ? "RM3,000" : "3000",
          sourceText: lower.includes("rm3,000") ? "RM3,000" : "3000",
        },
        method: { value: "cash", sourceText: lower.includes("buy") ? "buy" : "cash" },
        n: { value: null, sourceText: "" },
        month: {
          value: lower.includes("march") ? "March" : null,
          sourceText: lower.includes("march") ? "March" : "",
        },
        totalInterest: { value: null, sourceText: "" },
        monthlyAmount: { value: null, sourceText: "" },
        remainingInstalments: { value: null, sourceText: "" },
        firstDueMonth: { value: null, sourceText: "" },
      },
    };
  } else if (lower.includes("600") && lower.includes("4")) {
    jsonPayload = {
      kind: "plan",
      fields: {
        name: { value: "Phone plan", sourceText: "phone plan" },
        amount: { value: null, sourceText: "" },
        method: { value: null, sourceText: "" },
        n: { value: null, sourceText: "" },
        month: { value: null, sourceText: "" },
        totalInterest: { value: null, sourceText: "" },
        monthlyAmount: { value: "600", sourceText: "600" },
        remainingInstalments: {
          value: "4",
          sourceText: lower.includes("4 more months") ? "4 more months" : "4",
        },
        firstDueMonth: {
          value: lower.includes("december") ? "December" : null,
          sourceText: lower.includes("december") ? "December" : "",
        },
      },
    };
  } else if (lower.includes("laptop") && !/\d/.test(lower)) {
    jsonPayload = {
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
    };
  } else if (hasImage && !input.trim()) {
    jsonPayload = {
      kind: "plan",
      fields: {
        name: { value: "Sample screenshot plan", sourceText: "Sample screenshot plan" },
        amount: { value: null, sourceText: "" },
        method: { value: null, sourceText: "" },
        n: { value: null, sourceText: "" },
        month: { value: null, sourceText: "" },
        totalInterest: { value: null, sourceText: "" },
        monthlyAmount: { value: "600", sourceText: "RM600" },
        remainingInstalments: { value: "4", sourceText: "4" },
        firstDueMonth: { value: "2026-12", sourceText: "2026-12" },
      },
    };
  } else {
    jsonPayload = {
      kind: "unclear",
      fields: {
        name: { value: null, sourceText: "" },
        amount: { value: null, sourceText: "" },
        method: { value: null, sourceText: "" },
        n: { value: null, sourceText: "" },
        month: { value: null, sourceText: "" },
        totalInterest: { value: null, sourceText: "" },
        monthlyAmount: { value: null, sourceText: "" },
        remainingInstalments: { value: null, sourceText: "" },
        firstDueMonth: { value: null, sourceText: "" },
      },
    };
  }

  const provider = createMockProvider({
    name: "sample-intent",
    responses: [{ text: JSON.stringify(jsonPayload) }],
  });

  return {
    reader: { primary: provider, fallback: provider },
    agent: { primary: provider, fallback: provider },
    constraints: { primary: provider, fallback: provider },
    fees: { primary: provider, fallback: provider },
    drafter: { primary: provider, fallback: provider },
  };
}

/**
 * Deterministic offline batch-intent routing for Sample mode (zero network requests).
 */
export function createSampleBatchIntentRouting(input: string): RoleRouting {
  const lower = input.toLowerCase();
  const items: Array<{ kind: "plan" | "purchase" | "unclear"; fields: Record<string, { value: string | null; sourceText: string }> }> = [];

  if (
    lower.includes("spaylater") &&
    lower.includes("atome") &&
    lower.includes("grab")
  ) {
    items.push(
      {
        kind: "plan",
        fields: {
          name: { value: "SPayLater", sourceText: "SPayLater" },
          monthlyAmount: { value: "RM90", sourceText: "RM90" },
          remainingInstalments: { value: "3", sourceText: "3 months" },
          firstDueMonth: { value: null, sourceText: "" },
        },
      },
      {
        kind: "plan",
        fields: {
          name: { value: "Atome", sourceText: "Atome" },
          monthlyAmount: { value: "RM150", sourceText: "RM150" },
          remainingInstalments: { value: "5", sourceText: "5 months" },
          firstDueMonth: { value: null, sourceText: "" },
        },
      },
      {
        kind: "plan",
        fields: {
          name: { value: "Grab", sourceText: "Grab" },
          monthlyAmount: { value: "RM80", sourceText: "RM80" },
          remainingInstalments: { value: "2", sourceText: "2 months" },
          firstDueMonth: { value: null, sourceText: "" },
        },
      },
    );
  } else if (lower.includes("spaylater") && lower.includes("atome")) {
    items.push(
      {
        kind: "plan",
        fields: {
          name: { value: "SPayLater", sourceText: "SPayLater" },
          monthlyAmount: { value: "RM90", sourceText: "RM90" },
          remainingInstalments: {
            value: "3",
            sourceText: lower.includes("tinggal 3 bulan")
              ? "3 bulan"
              : "3 months",
          },
          firstDueMonth: { value: null, sourceText: "" },
        },
      },
      {
        kind: "plan",
        fields: {
          name: { value: "Atome", sourceText: "Atome" },
          monthlyAmount: { value: "RM150", sourceText: "RM150" },
          remainingInstalments: {
            value: "5",
            sourceText: lower.includes("lagi 5 bulan") ? "5 bulan" : "5 months",
          },
          firstDueMonth: { value: null, sourceText: "" },
        },
      },
    );
  } else if (lower.includes("spaylater") && lower.includes("laptop")) {
    items.push(
      {
        kind: "plan",
        fields: {
          name: { value: "SPayLater", sourceText: "SPayLater" },
          monthlyAmount: { value: "RM90", sourceText: "RM90" },
          remainingInstalments: { value: "3", sourceText: "3 months" },
          firstDueMonth: { value: null, sourceText: "" },
        },
      },
      {
        kind: "purchase",
        fields: {
          name: { value: "Laptop", sourceText: "laptop" },
          amount: { value: "RM3,000", sourceText: "RM3,000" },
          method: { value: "cash", sourceText: "buy" },
          month: { value: "March", sourceText: "March" },
        },
      },
    );
  }

  const provider = createMockProvider({
    name: "sample-batch-intent",
    responses: [{ text: JSON.stringify({ items }) }],
  });

  return {
    reader: { primary: provider, fallback: provider },
    agent: { primary: provider, fallback: provider },
    constraints: { primary: provider, fallback: provider },
    fees: { primary: provider, fallback: provider },
    drafter: { primary: provider, fallback: provider },
  };
}

function encodeSampleSvg(title: string, amount: string, term: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120" viewBox="0 0 120 120"><rect width="120" height="120" rx="14" fill="#0f766e"/><text x="12" y="34" font-family="sans-serif" font-size="13" font-weight="bold" fill="#fff">${title}</text><text x="12" y="64" font-family="sans-serif" font-size="16" font-weight="bold" fill="#fef08a">${amount}</text><text x="12" y="88" font-family="sans-serif" font-size="12" fill="#ccfbf1">${term}</text></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

export const SAMPLE_SCREENSHOT_ITEMS = [
  {
    id: "sample-shot-spay",
    label: "spaylater.png",
    imageUrl: encodeSampleSvg("SPayLater", "RM90/mo", "3 months left"),
  },
  {
    id: "sample-shot-atome",
    label: "atome.png",
    imageUrl: encodeSampleSvg("Atome", "RM150/mo", "5 months left"),
  },
  {
    id: "sample-shot-grab",
    label: "grab.png",
    imageUrl: encodeSampleSvg("Grab PayLater", "RM80/mo", "2 months left"),
  },
] as const;

/**
 * Deterministic offline multi-screenshot routing for Sample mode (zero network requests).
 */
export function createSampleMultiScreenshotRouting(): RoleRouting {
  const provider = {
    name: "sample-multi-vision",
    capabilities: {
      image: true,
      jsonMode: true,
      toolCalling: true,
      temperature: true,
    },
    async complete(req: {
      messages: ReadonlyArray<{ content: unknown }>;
    }) {
      const content = req.messages[0]?.content;
      const imgPart = Array.isArray(content)
        ? (content as Array<{ type?: string; imageUrl?: string }>).find(
            (p) => p.type === "image_url",
          )
        : undefined;
      const url = decodeURIComponent(imgPart?.imageUrl ?? "").toLowerCase();

      let plan = {
        name: { value: "Sample plan", sourceText: "Sample plan" },
        monthlyAmount: { value: "RM600", sourceText: "RM600" },
        remainingInstalments: { value: "4", sourceText: "4" },
        firstDueMonth: { value: "2026-12", sourceText: "2026-12" },
      };

      if (url.includes("spaylater")) {
        plan = {
          name: { value: "SPayLater", sourceText: "SPayLater" },
          monthlyAmount: { value: "RM90", sourceText: "RM90" },
          remainingInstalments: { value: "3", sourceText: "3 months left" },
          firstDueMonth: { value: "2026-12", sourceText: "2026-12" },
        };
      } else if (url.includes("atome")) {
        plan = {
          name: { value: "Atome", sourceText: "Atome" },
          monthlyAmount: { value: "RM150", sourceText: "RM150" },
          remainingInstalments: { value: "5", sourceText: "5 months left" },
          firstDueMonth: { value: "2026-12", sourceText: "2026-12" },
        };
      } else if (url.includes("grab")) {
        plan = {
          name: { value: "Grab PayLater", sourceText: "Grab PayLater" },
          monthlyAmount: { value: "RM80", sourceText: "RM80" },
          remainingInstalments: { value: "2", sourceText: "2 months left" },
          firstDueMonth: { value: "2026-12", sourceText: "2026-12" },
        };
      }

      return {
        text: JSON.stringify({ plans: [plan] }),
      };
    },
  };

  return {
    reader: { primary: provider, fallback: provider },
    agent: { primary: provider, fallback: provider },
    constraints: { primary: provider, fallback: provider },
    fees: { primary: provider, fallback: provider },
    drafter: { primary: provider, fallback: provider },
  };
}

export const SAMPLE_WISHLIST_PROMPT =
  "laptop RM3,000, phone RM2,000, trip RM1,500 in June, camera RM1,000 cash in December, laptop is a must";

export const SAMPLE_WISHLIST_ITEMS: readonly WishlistItem[] = [
  {
    id: "wish-1",
    name: "Laptop",
    amountSen: 300000,
    required: true,
    priority: 1,
  },
  {
    id: "wish-2",
    name: "Phone",
    amountSen: 200000,
    priority: 2,
  },
  {
    id: "wish-3",
    name: "Trip",
    amountSen: 150000,
    fixedMonth: "2027-06",
    earliestMonth: "2027-06",
    latestMonth: "2027-06",
    priority: 3,
  },
  {
    id: "wish-4",
    name: "Camera",
    amountSen: 100000,
    fixedMonth: "2026-12",
    earliestMonth: "2026-12",
    latestMonth: "2026-12",
    allowedMethods: ["cash"],
    priority: 4,
  },
];

export const SAMPLE_WISHLIST_PRECOMPUTED: WishlistPlanResult = (() => {
  const res = optimiseWishlist(
    SAMPLE_FIXTURE_SETUP,
    SAMPLE_FIXTURE_PLANS,
    SAMPLE_WISHLIST_ITEMS,
    { safetyLevel: "no_red" },
  );
  if (res.status === "error") {
    throw new Error(`Invalid sample wishlist fixture: ${res.message}`);
  }
  return res;
})();

/**
 * Deterministic offline wishlist parser routing for Sample mode (zero network requests).
 */
export function createSampleWishlistRouting(input: string): RoleRouting {
  const lower = input.toLowerCase();
  const items: Array<Record<string, { value: string | null; sourceText: string }>> = [];
  const notUnderstood: string[] = [];

  if (lower.includes("laptop")) {
    items.push({
      name: { value: "laptop", sourceText: "laptop" },
      amount: lower.includes("rm3,000")
        ? { value: "RM3,000", sourceText: "RM3,000" }
        : { value: null, sourceText: "" },
      required: lower.includes("must")
        ? { value: "true", sourceText: "laptop is a must" }
        : { value: null, sourceText: "" },
    });
  }
  if (lower.includes("phone")) {
    items.push({
      name: { value: "phone", sourceText: "phone" },
      amount: lower.includes("rm2,000")
        ? { value: "RM2,000", sourceText: "RM2,000" }
        : { value: null, sourceText: "" },
    });
  }
  if (lower.includes("trip")) {
    items.push({
      name: { value: "trip", sourceText: "trip" },
      amount: lower.includes("rm1,500")
        ? { value: "RM1,500", sourceText: "RM1,500" }
        : { value: null, sourceText: "" },
      fixedMonth: lower.includes("in june")
        ? { value: "June", sourceText: "in June" }
        : { value: null, sourceText: "" },
    });
  }
  if (lower.includes("camera")) {
    items.push({
      name: { value: "camera", sourceText: "camera" },
      amount: lower.includes("rm1,000")
        ? { value: "RM1,000", sourceText: "RM1,000" }
        : { value: null, sourceText: "" },
      fixedMonth: lower.includes("in december")
        ? { value: "December", sourceText: "in December" }
        : { value: null, sourceText: "" },
      allowedMethods: lower.includes("cash")
        ? { value: "cash", sourceText: "cash" }
        : { value: null, sourceText: "" },
    });
  }
  if (items.length === 0 && input.trim()) {
    notUnderstood.push(input.trim());
  }

  const provider = createMockProvider({
    name: "sample-wishlist",
    responses: [{ text: JSON.stringify({ items, notUnderstood }) }],
  });

  return {
    reader: { primary: provider, fallback: provider },
    agent: { primary: provider, fallback: provider },
    constraints: { primary: provider, fallback: provider },
    fees: { primary: provider, fallback: provider },
    drafter: { primary: provider, fallback: provider },
  };
}
