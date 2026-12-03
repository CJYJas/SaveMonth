import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { buildBriefing, buildSchedule, type Plan, type Setup } from "@safemonth/core";
import {
  canConfirmAllBatchPlans,
  confirmBatchStartMonth,
  parseIntents,
  plansToPreviewPlans,
  type CompletionProvenance,
  type RoleRouting,
} from "@safemonth/ai";
import { createLocalStorage, type KeyValueStore } from "./storage/localStore";
import { BatchPlanCards } from "./components/BatchPlanCards";
import { MultiScreenshotCards } from "./components/MultiScreenshotCards";
import { VerdictResultPanel } from "./components/VerdictResultPanel";

function createMemoryStore(): KeyValueStore {
  const raw = new Map<string, unknown>();
  return {
    async get(key) {
      return raw.get(key);
    },
    async set(key, value) {
      raw.set(key, structuredClone(value));
    },
    async clear() {
      raw.clear();
    },
  };
}

const SETUP: Setup = {
  incomeSen: 400000,
  fixedCostsSen: 250000,
  bufferSen: 30000,
  startMonth: "2026-12",
};

const SERVER_ASR_PROV: CompletionProvenance = {
  role: "transcribe",
  provider: "ilmu",
  model: "ilmu-asr-v4.2",
  escalated: false,
  fellBack: false,
  inputTokens: 0,
  outputTokens: 0,
  audioSeconds: 6,
};

const SERVER_GLM_PROV: CompletionProvenance = {
  role: "reader",
  provider: "ilmu",
  model: "ilmu-glm-5.3-flash",
  escalated: false,
  fellBack: false,
  inputTokens: 120,
  outputTokens: 65,
};

const SERVER_VISION_PROV: CompletionProvenance = {
  role: "reader",
  provider: "ilmu",
  model: "ilmu-vision-v1.3",
  escalated: false,
  fellBack: false,
  inputTokens: 450,
  outputTokens: 90,
};

describe("Stage 4 The Opening Flow", () => {
  it("OPENING-01: empty store -> batch voice -> confirm -> reload persists plans and updates briefing", async () => {
    const backend = createMemoryStore();
    const session1 = createLocalStorage(backend);

    // 1. Empty store opens with empty briefing
    const initialLoad = await session1.load();
    expect(initialLoad).toEqual({ status: "empty" });
    const emptyBriefing = buildBriefing(SETUP, []);
    expect(emptyBriefing.status).toBe("empty");
    expect(emptyBriefing.peakStack).toBeNull();

    // 2. Spoken batch voice input arrives with server provenance
    const text =
      "SPayLater RM90 left 3 months, Atome RM150 left 5 months, Grab RM80 left 2 months";
    const provider = {
      name: "ilmu",
      capabilities: {
        image: false,
        jsonMode: true,
        toolCalling: false,
        temperature: true,
      },
      async complete() {
        return {
          text: JSON.stringify({
            items: [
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
            ],
          }),
          provenance: SERVER_GLM_PROV,
        };
      },
    };
    const routing: RoleRouting = {
      reader: { primary: provider },
      agent: { primary: provider },
      constraints: { primary: provider },
      fees: { primary: provider },
      drafter: { primary: provider },
    };

    const batchRes = await parseIntents({
      input: text,
      setup: SETUP,
      routing,
    });
    expect(batchRes.plans).toHaveLength(3);
    expect(batchRes.provenance?.model).toBe("ilmu-glm-5.3-flash");

    // 3. Before user confirms, storage is STILL empty and Confirm all is disabled
    expect(await session1.load()).toEqual({ status: "empty" });
    expect(canConfirmAllBatchPlans(batchRes.plans)).toBe(false);

    // Preview schedule shows expected Dec 32000 sen without mutating storage
    const previewPlans = plansToPreviewPlans(batchRes.plans);
    expect(buildSchedule(SETUP, previewPlans).months[0]?.plansOutflowSen).toBe(
      32000,
    );

    // 4. User confirms batch start month chip -> Confirm all unlocks -> saves to store
    const resolved = confirmBatchStartMonth(batchRes.plans, SETUP.startMonth);
    expect(canConfirmAllBatchPlans(resolved)).toBe(true);
    const savedPlans: Plan[] = plansToPreviewPlans(resolved, "plan");
    await session1.save({ setup: SETUP, plans: savedPlans });

    // 5. Fresh session (reload) restores all 3 plans & updates proactive briefing immediately
    const session2 = createLocalStorage(backend);
    const reloaded = await session2.load();
    expect(reloaded.status).toBe("ready");
    if (reloaded.status !== "ready" || !reloaded.data.setup) return;
    expect(reloaded.data.plans).toHaveLength(3);

    const updatedBriefing = buildBriefing(
      reloaded.data.setup,
      reloaded.data.plans,
    );
    expect(updatedBriefing.status).toBe("clear");
    expect(updatedBriefing.peakStack).toEqual({
      month: "2026-12",
      planIds: ["plan-1", "plan-2", "plan-3"],
      plansOutflowSen: 32000,
      incomeShareTenthsPct: 80,
    });
    expect(updatedBriefing.instalmentFreeFrom).toBe("2027-05");
  });

  it("OPENING-02: displays Sample mode (mock) in Sample mode and real Heard/Read/Checked provenance stages in Live mode across flow components", () => {
    const baseline = buildSchedule(SETUP, []);
    const sampleVerdictHtml = renderToStaticMarkup(
      createElement(VerdictResultPanel, {
        baselineSchedule: baseline,
        simulatedSchedule: baseline,
        mode: "sample",
        isPreview: true,
      }),
    );
    expect(sampleVerdictHtml).toContain("Sample mode (mock)");
    expect(sampleVerdictHtml).toContain("Checked by the engine");
    expect(sampleVerdictHtml).not.toContain("Heard by ASR");

    const liveVerdictHtml = renderToStaticMarkup(
      createElement(VerdictResultPanel, {
        baselineSchedule: baseline,
        simulatedSchedule: baseline,
        mode: "live",
        asrProvenance: SERVER_ASR_PROV,
        parserProvenance: SERVER_GLM_PROV,
        isPreview: true,
      }),
    );
    expect(liveVerdictHtml).toContain("Heard by ASR");
    expect(liveVerdictHtml).toContain("Read by GLM");
    expect(liveVerdictHtml).toContain("Checked by the engine");
    expect(liveVerdictHtml).not.toContain("Sample mode (mock)");

    const liveBatchHtml = renderToStaticMarkup(
      createElement(BatchPlanCards, {
        setup: SETUP,
        existingPlans: [],
        batchPlans: [
          {
            kind: "plan",
            fields: {
              name: { value: "SPayLater", sourceText: "SPayLater" },
              amountSen: { value: null, sourceText: "" },
              method: { value: null, sourceText: "" },
              n: { value: null, sourceText: "" },
              month: { value: null, sourceText: "" },
              totalInterestSen: { value: null, sourceText: "" },
              monthlyAmountSen: { value: 9000, sourceText: "RM90" },
              remainingInstalments: { value: 3, sourceText: "3" },
              firstDueMonth: { value: "2026-12", sourceText: "2026-12" },
            },
            missing: [],
            assumptions: [],
          },
        ],
        mode: "live",
        asrProvenance: SERVER_ASR_PROV,
        parserProvenance: SERVER_GLM_PROV,
        onConfirmBatchStartMonth: () => {},
        onConfirmOne: () => {},
        onConfirmAll: () => {},
        onRemoveCard: () => {},
      }),
    );
    expect(liveBatchHtml).toContain("Heard by ASR");
    expect(liveBatchHtml).toContain("Read by GLM");
    expect(liveBatchHtml).toContain("Checked by the engine");

    const sampleShotsHtml = renderToStaticMarkup(
      createElement(MultiScreenshotCards, {
        setup: SETUP,
        existingPlans: [],
        items: [
          {
            id: "s1",
            label: "spay.png",
            imageUrl: "data:image/png;base64,AAA",
            status: "done",
            provenance: SERVER_VISION_PROV,
            draft: {
              values: {
                name: "SPayLater",
                monthlyAmountSen: 9000,
                remainingInstalments: 3,
                firstDueMonth: "2026-12",
                totalAmountSen: null,
                totalInstalments: null,
                outstandingAmountSen: null,
              },
              sourceTexts: {},
              confidence: {
                name: 1,
                monthlyAmount: 1,
                remainingInstalments: 1,
                firstDueMonth: 1,
                totalAmount: 0,
                totalInstalments: 0,
                outstandingAmount: 0,
              },
              flaggedFields: [],
              assumptions: {},
              arithmeticErrors: [],
            },
          },
        ],
        mode: "sample",
        onAnswerQuestion: () => {},
        onConfirmOne: () => {},
        onConfirmAll: () => {},
        onRemoveItem: () => {},
        onClearAll: () => {},
      }),
    );
    expect(sampleShotsHtml).toContain("Sample mode (mock)");
    expect(sampleShotsHtml).toContain("Checked by the engine");
  });
});
