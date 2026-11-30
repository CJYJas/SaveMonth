import { describe, expect, it } from "vitest";
import samplePlans from "../../../data/sample-plans.json";
import type { Plan, Setup } from "@safemonth/core";
import * as aiBrowserIndex from "./index";
import { completeWithRouting, type RoleRouting } from "./provider";
import { createMockProvider } from "./providers/mock";
import { answerReaderQuestion, extractPlan } from "./reader";
import {
  createIlmuStubProvider,
  createOpenRouterProvider,
} from "./server";

const FIXTURE_SETUP: Setup = samplePlans.setup;
const FIXTURE_PLANS: Plan[] = samplePlans.plans;

function makeSampleJson(fields: {
  name?: string | null;
  monthlyAmount?: string | null;
  remainingInstalments?: string | null;
  firstDueMonth?: string | null;
  totalAmount?: string | null;
  totalInstalments?: string | null;
  outstandingAmount?: string | null;
}): string {
  const plan: Record<string, { value: string | null; sourceText: string }> = {
    name: {
      value: fields.name === undefined ? "Phone plan" : fields.name,
      sourceText: fields.name ?? "",
    },
    monthlyAmount: {
      value:
        fields.monthlyAmount === undefined ? "RM500" : fields.monthlyAmount,
      sourceText: fields.monthlyAmount ?? "",
    },
    remainingInstalments: {
      value:
        fields.remainingInstalments === undefined
          ? "6"
          : fields.remainingInstalments,
      sourceText: fields.remainingInstalments ?? "",
    },
    firstDueMonth: {
      value:
        fields.firstDueMonth === undefined ? "2026-12" : fields.firstDueMonth,
      sourceText: fields.firstDueMonth ?? "",
    },
  };
  if (fields.totalAmount !== undefined) {
    plan.totalAmount = {
      value: fields.totalAmount,
      sourceText: fields.totalAmount ?? "",
    };
  }
  if (fields.totalInstalments !== undefined) {
    plan.totalInstalments = {
      value: fields.totalInstalments,
      sourceText: fields.totalInstalments ?? "",
    };
  }
  if (fields.outstandingAmount !== undefined) {
    plan.outstandingAmount = {
      value: fields.outstandingAmount,
      sourceText: fields.outstandingAmount ?? "",
    };
  }
  return JSON.stringify({ plans: [plan] });
}

function makeRouting(
  primary: ReturnType<typeof createMockProvider>,
  fallback = primary,
): RoleRouting {
  return {
    reader: { primary, fallback },
    agent: { primary, fallback },
    constraints: { primary, fallback },
    fees: { primary, fallback },
    drafter: { primary, fallback },
  };
}

describe("SLICE-06 provider & routing", () => {
  it("SLICE-06: server adapters are separated from root export; ILMU stub throws not_configured", async () => {
    expect("createOpenRouterProvider" in aiBrowserIndex).toBe(false);
    expect("createIlmuStubProvider" in aiBrowserIndex).toBe(false);

    const ilmu = createIlmuStubProvider();
    expect(ilmu.capabilities).toEqual({
      image: false,
      jsonMode: false,
      toolCalling: false,
      temperature: false,
    });
    await expect(
      ilmu.complete({
        role: "reader",
        system: "test",
        messages: [{ role: "user", content: "hello" }],
      }),
    ).rejects.toThrow("not_configured");
  });

  it("SLICE-06: OpenRouter adapter uses passed config and parses response without reading process.env", async () => {
    let capturedUrl = "";
    let capturedAuth = "";
    let capturedBody: Record<string, unknown> = {};

    const provider = createOpenRouterProvider({
      apiKey: "passed-key",
      model: "passed-model",
      capabilities: {
        image: true,
        jsonMode: true,
        toolCalling: true,
        temperature: true,
      },
      fetchImpl: async (url, init) => {
        capturedUrl = String(url);
        const headers = init?.headers as Record<string, string>;
        capturedAuth = headers.Authorization ?? "";
        capturedBody = JSON.parse(String(init?.body)) as Record<
          string,
          unknown
        >;
        return new Response(
          JSON.stringify({
            choices: [{ message: { content: '{"plans":[]}' } }],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      },
    });

    const out = await provider.complete({
      role: "reader",
      system: "Read plans",
      messages: [
        {
          role: "user",
          content: [
            { type: "text", text: "Extract" },
            { type: "image_url", imageUrl: "data:image/png;base64,AAA" },
          ],
        },
      ],
      temperature: 0.7,
    });

    expect(capturedUrl).toContain("openrouter.ai");
    expect(capturedAuth).toBe("Bearer passed-key");
    expect(capturedBody.model).toBe("passed-model");
    expect(out.text).toBe('{"plans":[]}');
  });

  it("SLICE-06: completeWithRouting retries primary once then falls back, and bypasses incapable primary", async () => {
    let primaryCalls = 0;
    const flakyPrimary = createMockProvider({
      name: "primary",
      handler: async () => {
        primaryCalls += 1;
        throw new Error("timeout");
      },
    });
    const fallback = createMockProvider({
      name: "fallback",
      handler: async () => ({ text: "from-fallback" }),
    });

    const res = await completeWithRouting(
      {
        role: "reader",
        system: "sys",
        messages: [{ role: "user", content: "hi" }],
      },
      makeRouting(flakyPrimary, fallback),
    );
    expect(primaryCalls).toBe(2);
    expect(res.provider.name).toBe("fallback");
    expect(res.response.text).toBe("from-fallback");

    // Capability routing: ILMU stub lacks image capability -> routes straight to fallback
    const ilmu = createIlmuStubProvider();
    const resImg = await completeWithRouting(
      {
        role: "reader",
        system: "sys",
        messages: [
          {
            role: "user",
            content: [{ type: "image_url", imageUrl: "data:image/png;base64,AA" }],
          },
        ],
      },
      {
        ...makeRouting(flakyPrimary, fallback),
        reader: { primary: ilmu, fallback },
      },
    );
    expect(resImg.provider.name).toBe("fallback");
  });
});

describe("SLICE-06 reader", () => {
  it("SLICE-06: unanimous 3-sample extraction returns confirm card (never auto-accepts)", async () => {
    const sample = makeSampleJson({
      name: "Phone plan",
      monthlyAmount: "RM500",
      remainingInstalments: "6",
      firstDueMonth: "2026-12",
      totalInstalments: "6",
      totalAmount: "RM3,000",
    });
    const mock = createMockProvider({
      responses: [{ text: sample }, { text: sample }, { text: sample }],
    });

    const result = await extractPlan({
      input: "Phone plan RM500 x 6 from Dec 2026",
      setup: FIXTURE_SETUP,
      existingPlans: FIXTURE_PLANS,
      routing: makeRouting(mock),
    });

    expect(result.status).toBe("confirm");
    if (result.status !== "confirm") return;
    expect(result.draft.flaggedFields).toEqual([]);
    expect(result.draft.confidence.monthlyAmount).toBe(1);
    expect(result.draft.values.monthlyAmountSen).toBe(50000);
  });

  it("SLICE-06: scripted disagreement asks exactly one VOI question on highest-impact field", async () => {
    // monthlyAmount disagrees (RM500 vs RM600) AND name disagrees ("Phone A" vs "Phone B")
    // monthlyAmount has huge Σ|Δnet| via buildSchedule; name has 0 impact -> must ask monthlyAmount only.
    const s1 = makeSampleJson({ name: "Phone A", monthlyAmount: "RM500" });
    const s2 = makeSampleJson({ name: "Phone B", monthlyAmount: "RM600" });
    const s3 = makeSampleJson({ name: "Phone A", monthlyAmount: "RM500" });

    const mock = createMockProvider({
      responses: [{ text: s1 }, { text: s2 }, { text: s3 }],
    });

    const step1 = await extractPlan({
      input: "screenshot text",
      setup: FIXTURE_SETUP,
      existingPlans: FIXTURE_PLANS,
      routing: makeRouting(mock),
    });

    expect(step1.status).toBe("question");
    if (step1.status !== "question") return;
    expect(step1.question.field).toBe("monthlyAmount");

    const step2 = answerReaderQuestion(step1.session, "RM600");
    expect(step2.status).toBe("confirm");
    if (step2.status !== "confirm") return;
    expect(step2.draft.values.monthlyAmountSen).toBe(60000);
  });

  it("SLICE-06: two arithmetic failures open the manual form", async () => {
    // 500 * 6 = 3000 != 3600 (mismatch > 6 sen tolerance)
    const badMath = makeSampleJson({
      name: "Phone",
      monthlyAmount: "RM500",
      remainingInstalments: "6",
      firstDueMonth: "2026-12",
      totalInstalments: "6",
      totalAmount: "RM3,600",
    });

    const mock = createMockProvider({
      responses: [{ text: badMath }, { text: badMath }, { text: badMath }],
    });

    const step1 = await extractPlan({
      input: "bad math screenshot",
      setup: FIXTURE_SETUP,
      existingPlans: FIXTURE_PLANS,
      routing: makeRouting(mock),
    });
    expect(step1.status).toBe("question");
    if (step1.status !== "question") return;
    expect(step1.question.field).toBe("monthlyAmount");

    // Answer still produces mismatch (500 * 6 != 3600) -> 2nd question
    const step2 = answerReaderQuestion(step1.session, "RM500");
    expect(step2.status).toBe("question");
    if (step2.status !== "question") return;

    // Second answer still leaves arithmetic failing -> manual form
    const step3 = answerReaderQuestion(step2.session, "RM3,600");
    expect(step3.status).toBe("manual_form");
  });

  it("SLICE-06: arithmetic checks (a), (b), (c) pass within ±instalments sen and flag on mismatch", async () => {
    // 33333 * 3 = 99999 vs totalAmount 100000 -> diff 1 <= 3 sen (PASS)
    // 33333 * 2 = 66666 vs outstanding 66668 -> diff 2 <= 2 sen (PASS)
    // remaining 2 <= totalInstalments 3 (PASS)
    const passing = makeSampleJson({
      monthlyAmount: "RM333.33",
      remainingInstalments: "2",
      totalInstalments: "3",
      totalAmount: "RM1,000.00",
      outstandingAmount: "RM666.68",
    });
    const mockPass = createMockProvider({
      responses: [{ text: passing }, { text: passing }, { text: passing }],
    });
    const okRes = await extractPlan({
      input: "rounding ok",
      setup: FIXTURE_SETUP,
      existingPlans: FIXTURE_PLANS,
      routing: makeRouting(mockPass),
    });
    expect(okRes.status).toBe("confirm");

    // Check (c): remainingInstalments (5) > totalInstalments (3) flags both
    const badCounts = makeSampleJson({
      monthlyAmount: "RM100",
      remainingInstalments: "5",
      totalInstalments: "3",
    });
    const mockBadCount = createMockProvider({
      responses: [
        { text: badCounts },
        { text: badCounts },
        { text: badCounts },
      ],
    });
    const badRes = await extractPlan({
      input: "bad counts",
      setup: FIXTURE_SETUP,
      existingPlans: FIXTURE_PLANS,
      routing: makeRouting(mockBadCount),
    });
    expect(badRes.status).toBe("question");
    if (badRes.status !== "question") return;
    expect(badRes.session.draft.flaggedFields).toContain("remainingInstalments");
    expect(badRes.session.draft.flaggedFields).toContain("totalInstalments");
  });

  it("SLICE-06: >2 missing required fields opens manual form; 1 missing asked before VOI disagreement", async () => {
    const threeMissing = makeSampleJson({
      name: null,
      monthlyAmount: null,
      remainingInstalments: null,
      firstDueMonth: "2026-12",
    });
    const mock3 = createMockProvider({
      responses: [
        { text: threeMissing },
        { text: threeMissing },
        { text: threeMissing },
      ],
    });
    const res3 = await extractPlan({
      input: "blurry",
      setup: FIXTURE_SETUP,
      existingPlans: FIXTURE_PLANS,
      routing: makeRouting(mock3),
    });
    expect(res3.status).toBe("manual_form");

    // 1 missing required field (name = null) AND monthlyAmount disagrees -> must ask name first
    const s1 = makeSampleJson({ name: null, monthlyAmount: "RM500" });
    const s2 = makeSampleJson({ name: null, monthlyAmount: "RM600" });
    const s3 = makeSampleJson({ name: null, monthlyAmount: "RM500" });
    const mock1 = createMockProvider({
      responses: [{ text: s1 }, { text: s2 }, { text: s3 }],
    });
    const res1 = await extractPlan({
      input: "missing name",
      setup: FIXTURE_SETUP,
      existingPlans: FIXTURE_PLANS,
      routing: makeRouting(mock1),
    });
    expect(res1.status).toBe("question");
    if (res1.status !== "question") return;
    expect(res1.question.field).toBe("name");

    // Answering missing name uses 1st question; 2nd question is VOI disagreement on monthlyAmount
    const res2 = answerReaderQuestion(res1.session, "Laptop BNPL");
    expect(res2.status).toBe("question");
    if (res2.status !== "question") return;
    expect(res2.question.field).toBe("monthlyAmount");
  });

  it("SLICE-06: all 3 parse failures open manual form; temperature=false marks confidence uncalibrated", async () => {
    const mockBadJson = createMockProvider({
      responses: [{ text: "not json" }, { text: "{}" }, { text: "bad" }],
    });
    const failRes = await extractPlan({
      input: "garbage",
      setup: FIXTURE_SETUP,
      existingPlans: FIXTURE_PLANS,
      routing: makeRouting(mockBadJson),
    });
    expect(failRes.status).toBe("manual_form");

    const sample = makeSampleJson({});
    const mockNoTemp = createMockProvider({
      capabilities: {
        image: true,
        jsonMode: true,
        toolCalling: true,
        temperature: false,
      },
      responses: [{ text: sample }, { text: sample }, { text: sample }],
    });
    const uncalRes = await extractPlan({
      input: "uncalibrated",
      setup: FIXTURE_SETUP,
      existingPlans: FIXTURE_PLANS,
      routing: makeRouting(mockNoTemp),
    });
    expect(uncalRes.status).toBe("confirm");
    if (uncalRes.status !== "confirm") return;
    expect(uncalRes.draft.confidence.monthlyAmount).toBe("uncalibrated");
  });

  it("SLICE-06: null sample lowers agreement without becoming candidate; VOI evaluates candidate firstDueMonth", async () => {
    const s1 = makeSampleJson({ firstDueMonth: "2026-12" });
    const s2 = makeSampleJson({ firstDueMonth: "2027-04" });
    const s3 = makeSampleJson({ firstDueMonth: null });
    const mock = createMockProvider({
      responses: [{ text: s1 }, { text: s2 }, { text: s3 }],
    });

    const step1 = await extractPlan({
      input: "due date disagreement",
      setup: FIXTURE_SETUP,
      existingPlans: FIXTURE_PLANS,
      routing: makeRouting(mock),
    });
    expect(step1.status).toBe("question");
    if (step1.status !== "question") return;
    expect(step1.question.field).toBe("firstDueMonth");
    expect(step1.question.candidates).toEqual(["2026-12", "2027-04"]);
    expect(step1.session.draft.confidence.firstDueMonth).toBeCloseTo(1 / 3);
  });
});
