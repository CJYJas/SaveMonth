import { describe, expect, it } from "vitest";
import type { Plan, Setup } from "@safemonth/core";
import {
  answerBatchReaderQuestion,
  canConfirmAllBatchScreenshots,
  extractPlanBatch,
  flagBatchDuplicates,
  getNextBatchQuestion,
} from "./index";
import type {
  CompletionRequest,
  CompletionResponse,
  Provider,
  RoleRouting,
} from "./provider";

const FIXTURE_SETUP: Setup = {
  incomeSen: 400000,
  fixedCostsSen: 250000,
  bufferSen: 30000,
  startMonth: "2026-12",
};

function makePlanJson(fields: {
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

function makeRouting(provider: Provider): RoleRouting {
  return {
    reader: { primary: provider },
    agent: { primary: provider },
    constraints: { primary: provider },
    fees: { primary: provider },
    drafter: { primary: provider },
  };
}

describe("Stage 3 Multi-Screenshot Reader (extractPlanBatch)", () => {
  it("MULTI-01: processes 3 screenshots with bounded concurrency <= 2 and returns independent drafts with provenance", async () => {
    const activeUrls = new Map<string, number>();
    let peakConcurrent = 0;

    const byImageUrl: Record<string, string> = {
      "data:image/png;base64,AAA": makePlanJson({
        name: "SPayLater",
        monthlyAmount: "RM90",
        remainingInstalments: "3",
        firstDueMonth: "2026-12",
      }),
      "data:image/png;base64,BBB": makePlanJson({
        name: "Atome",
        monthlyAmount: "RM150",
        remainingInstalments: "5",
        firstDueMonth: "2026-12",
      }),
      "data:image/png;base64,CCC": makePlanJson({
        name: "Grab",
        monthlyAmount: "RM80",
        remainingInstalments: "2",
        firstDueMonth: "2026-12",
      }),
    };

    const provider: Provider = {
      name: "ilmu-vision-mock",
      capabilities: {
        image: true,
        jsonMode: true,
        toolCalling: true,
        temperature: true,
      },
      async complete(req: CompletionRequest): Promise<CompletionResponse> {
        const content = req.messages[0]?.content;
        const imgPart = Array.isArray(content)
          ? content.find((p) => p.type === "image_url")
          : undefined;
        const url = imgPart?.type === "image_url" ? imgPart.imageUrl : "";
        activeUrls.set(url, (activeUrls.get(url) ?? 0) + 1);
        if (activeUrls.size > peakConcurrent) {
          peakConcurrent = activeUrls.size;
        }
        await new Promise((r) => setTimeout(r, 8));
        const nextCount = (activeUrls.get(url) ?? 1) - 1;
        if (nextCount <= 0) {
          activeUrls.delete(url);
        } else {
          activeUrls.set(url, nextCount);
        }
        return {
          text: byImageUrl[url] ?? "",
          provenance: {
            role: "reader",
            provider: "ilmu",
            model: "ilmu-vision-v1.3",
            escalated: false,
            fellBack: false,
            inputTokens: 100,
            outputTokens: 40,
          },
        };
      },
    };

    const res = await extractPlanBatch({
      images: [
        { id: "img-1", label: "spay.png", imageUrl: "data:image/png;base64,AAA" },
        { id: "img-2", label: "atome.png", imageUrl: "data:image/png;base64,BBB" },
        { id: "img-3", label: "grab.png", imageUrl: "data:image/png;base64,CCC" },
      ],
      setup: FIXTURE_SETUP,
      existingPlans: [],
      routing: makeRouting(provider),
    });

    expect(peakConcurrent).toBeLessThanOrEqual(2);
    expect(res.truncatedCount).toBe(0);
    expect(res.estimatedMaxCalls).toBe(9);
    expect(res.items).toHaveLength(3);
    expect(res.items.every((item) => item.status === "done")).toBe(true);
    expect(res.items[0]?.draft?.values.monthlyAmountSen).toBe(9000);
    expect(res.items[1]?.draft?.values.monthlyAmountSen).toBe(15000);
    expect(res.items[2]?.draft?.values.monthlyAmountSen).toBe(8000);
    expect(res.items[0]?.provenance?.model).toBe("ilmu-vision-v1.3");
  });

  it("MULTI-02: isolates 429 quota failures and not-a-plan images so healthy screenshots succeed", async () => {
    const provider: Provider = {
      name: "mixed-errors",
      capabilities: {
        image: true,
        jsonMode: true,
        toolCalling: true,
        temperature: true,
      },
      async complete(req: CompletionRequest): Promise<CompletionResponse> {
        const content = req.messages[0]?.content;
        const imgPart = Array.isArray(content)
          ? content.find((p) => p.type === "image_url")
          : undefined;
        const url = imgPart?.type === "image_url" ? imgPart.imageUrl : "";
        if (url.includes("QUOTA")) {
          throw new Error("quota_exceeded");
        }
        if (url.includes("CAT")) {
          return { text: JSON.stringify({ plans: [] }) };
        }
        return {
          text: makePlanJson({
            name: "SPayLater",
            monthlyAmount: "RM90",
            remainingInstalments: "3",
            firstDueMonth: "2026-12",
          }),
        };
      },
    };

    const res = await extractPlanBatch({
      images: [
        { id: "ok", label: "ok.png", imageUrl: "data:image/png;base64,OK" },
        { id: "quota", label: "quota.png", imageUrl: "data:image/png;base64,QUOTA" },
        { id: "cat", label: "cat.png", imageUrl: "data:image/png;base64,CAT" },
      ],
      setup: FIXTURE_SETUP,
      existingPlans: [],
      routing: makeRouting(provider),
    });

    expect(res.items[0]?.status).toBe("done");
    expect(res.items[0]?.draft?.values.monthlyAmountSen).toBe(9000);
    expect(res.items[1]?.status).toBe("failed");
    expect(res.items[1]?.errorReason?.toLowerCase()).toMatch(/limit|quota|429/);
    expect(res.items[2]?.status).toBe("not_a_plan");
  });

  it("MULTI-03: caps batch at 4 screenshots and reports truncatedCount", async () => {
    const provider: Provider = {
      name: "ok-all",
      capabilities: {
        image: true,
        jsonMode: true,
        toolCalling: true,
        temperature: true,
      },
      async complete(req: CompletionRequest): Promise<CompletionResponse> {
        const content = req.messages[0]?.content;
        const imgPart = Array.isArray(content)
          ? content.find((p) => p.type === "image_url")
          : undefined;
        const url = imgPart?.type === "image_url" ? imgPart.imageUrl : "";
        const num = url.slice(-1);
        return {
          text: makePlanJson({
            name: `Plan ${num}`,
            monthlyAmount: `RM${Number(num) * 50}`,
            remainingInstalments: "3",
            firstDueMonth: "2026-12",
          }),
        };
      },
    };

    const res = await extractPlanBatch({
      images: [1, 2, 3, 4, 5].map((i) => ({
        id: `img-${i}`,
        label: `p${i}.png`,
        imageUrl: `data:image/png;base64,P${i}`,
      })),
      setup: FIXTURE_SETUP,
      existingPlans: [],
      routing: makeRouting(provider),
    });

    expect(res.items).toHaveLength(4);
    expect(res.truncatedCount).toBe(1);
    expect(res.estimatedMaxCalls).toBe(12);
  });

  it("MULTI-04: flags duplicate screenshots in batch and vs existing plans and gates Confirm all", async () => {
    const provider: Provider = {
      name: "dup-mock",
      capabilities: {
        image: true,
        jsonMode: true,
        toolCalling: true,
        temperature: true,
      },
      async complete(): Promise<CompletionResponse> {
        return {
          text: makePlanJson({
            name: "SPayLater",
            monthlyAmount: "RM90",
            remainingInstalments: "3",
            firstDueMonth: "2026-12",
          }),
        };
      },
    };

    const res = await extractPlanBatch({
      images: [
        { id: "img-1", label: "shot1.png", imageUrl: "data:image/png;base64,S1" },
        { id: "img-2", label: "shot2.png", imageUrl: "data:image/png;base64,S2" },
      ],
      setup: FIXTURE_SETUP,
      existingPlans: [],
      routing: makeRouting(provider),
    });

    expect(res.items[0]?.duplicateOf).toBeUndefined();
    expect(res.items[1]?.duplicateOf).toEqual(
      expect.objectContaining({ kind: "batch", matchedId: "img-1" }),
    );
    expect(canConfirmAllBatchScreenshots(res.items)).toBe(false);

    // Removing the duplicate unblocks Confirm all
    const remaining = flagBatchDuplicates([res.items[0]!], []);
    expect(canConfirmAllBatchScreenshots(remaining)).toBe(true);
  });

  it("MULTI-05: prioritizes highest-VOI question across screenshots and resolves cleanly", async () => {
    const counts = new Map<string, number>();
    const provider: Provider = {
      name: "voi-batch",
      capabilities: {
        image: true,
        jsonMode: true,
        toolCalling: true,
        temperature: true,
      },
      async complete(req: CompletionRequest): Promise<CompletionResponse> {
        const content = req.messages[0]?.content;
        const imgPart = Array.isArray(content)
          ? content.find((p) => p.type === "image_url")
          : undefined;
        const url = imgPart?.type === "image_url" ? imgPart.imageUrl : "";
        const n = (counts.get(url) ?? 0) + 1;
        counts.set(url, n);

        if (url.includes("LOW")) {
          // Small monthly disagreement RM40 vs RM50 for 2 months -> VOI ~ 2000 sen
          return {
            text: makePlanJson({
              name: "Low Impact",
              monthlyAmount: n === 1 ? "RM40" : "RM50",
              remainingInstalments: "2",
              firstDueMonth: "2026-12",
            }),
          };
        }

        // Large monthly disagreement RM500 vs RM900 for 6 months -> much larger VOI!
        return {
          text: makePlanJson({
            name: "High Impact",
            monthlyAmount: n === 1 ? "RM500" : "RM900",
            remainingInstalments: "6",
            firstDueMonth: "2026-12",
          }),
        };
      },
    };

    const res = await extractPlanBatch({
      images: [
        { id: "low", label: "low.png", imageUrl: "data:image/png;base64,LOW" },
        { id: "high", label: "high.png", imageUrl: "data:image/png;base64,HIGH" },
      ],
      setup: FIXTURE_SETUP,
      existingPlans: [],
      routing: makeRouting(provider),
    });

    expect(res.items.every((item) => item.status === "needs_question")).toBe(true);

    const firstTarget = getNextBatchQuestion(res.items);
    expect(firstTarget?.itemId).toBe("high");
    expect(firstTarget?.question.field).toBe("monthlyAmount");

    const afterFirstAnswer = answerBatchReaderQuestion(
      res.items,
      "high",
      "RM500",
      [],
    );
    expect(afterFirstAnswer.find((i) => i.id === "high")?.status).toBe("done");

    const secondTarget = getNextBatchQuestion(afterFirstAnswer);
    expect(secondTarget?.itemId).toBe("low");
  });
});
