import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { buildBriefing, type Plan } from "@safemonth/core";
import { draftBriefingNote, type Provider, type RoleRouting } from "@safemonth/ai";
import samplePlans from "../../../data/sample-plans.json";
import { BriefingCard } from "./components/BriefingCard";
import {
  buildBriefingNoteKey,
  requestBriefingNoteOnce,
} from "./components/views/HomeView";

describe("SLICE-18 Stage 1 BriefingCard UI", () => {
  it("BRIEF-UI-01: renders single status-specific CTA, integer-sen percentage formatting, and Aisyah's plans sample label", () => {
    const tightBriefing = buildBriefing(samplePlans.setup, samplePlans.plans);
    const tightHtml = renderToStaticMarkup(
      createElement(BriefingCard, {
        briefing: tightBriefing,
        mode: "sample",
        onAction: () => {},
        onDismiss: () => {},
      }),
    );
    expect(tightHtml).toContain("Aisyah");
    expect(tightHtml).toContain("Sample");
    expect(tightHtml).toContain("32.5%");
    expect(tightHtml).toContain(">See what stacks up</button>");
    expect(tightHtml).not.toContain(">Check a fix</button>");

    const shortfallPlans = [
      ...samplePlans.plans,
      {
        id: "C",
        name: "Plan C",
        monthlyAmountSen: 30000,
        remainingInstalments: 1,
        firstDueMonth: "2027-01",
      },
    ];
    const shortfallHtml = renderToStaticMarkup(
      createElement(BriefingCard, {
        briefing: buildBriefing(samplePlans.setup, shortfallPlans),
        mode: "live",
        onAction: () => {},
        onDismiss: () => {},
      }),
    );
    expect(shortfallHtml).toContain(">Check a fix</button>");
    expect(shortfallHtml).not.toContain("Aisyah");

    const clearPlans = [
      {
        id: "ok",
        name: "Small plan",
        monthlyAmountSen: 20000,
        remainingInstalments: 3,
        firstDueMonth: "2026-12",
      },
    ];
    const clearHtml = renderToStaticMarkup(
      createElement(BriefingCard, {
        briefing: buildBriefing(samplePlans.setup, clearPlans),
        mode: "live",
        onAction: () => {},
        onDismiss: () => {},
      }),
    );
    expect(clearHtml).toContain(">Check a purchase</button>");

    const emptyHtml = renderToStaticMarkup(
      createElement(BriefingCard, {
        briefing: buildBriefing(samplePlans.setup, []),
        mode: "sample",
        onAction: () => {},
        onDismiss: () => {},
      }),
    );
    expect(emptyHtml).toContain(">Add your first plan</button>");
  });

  it("calls draftBriefingNote at most once per unique briefing state even when provider rejects or returns 429", async () => {
    let draftNoteCalls = 0;
    const makeFailingRouting = (): RoleRouting => {
      const rateLimitedProvider: Provider = {
        name: "ilmu",
        capabilities: {
          image: false,
          jsonMode: false,
          toolCalling: false,
          temperature: true,
        },
        async complete() {
          throw new Error("proxy_http_429");
        },
      };
      return {
        reader: { primary: rateLimitedProvider },
        agent: { primary: rateLimitedProvider },
        constraints: { primary: rateLimitedProvider },
        fees: { primary: rateLimitedProvider },
        drafter: { primary: rateLimitedProvider },
      };
    };

    const spiedDraftBriefingNote: typeof draftBriefingNote = async (req) => {
      draftNoteCalls += 1;
      return draftBriefingNote(req);
    };

    const briefing1 = buildBriefing(samplePlans.setup, samplePlans.plans);
    const sig1 = JSON.stringify({
      setup: samplePlans.setup,
      plans: samplePlans.plans.map((p) => [
        p.id,
        p.monthlyAmountSen,
        p.remainingInstalments,
        p.firstDueMonth,
      ]),
    });
    const key1 = buildBriefingNoteKey({
      mode: "live",
      setup: samplePlans.setup,
      briefing: briefing1,
      plansSignature: sig1,
      hasLiveAuth: true,
    });
    expect(key1).not.toBeNull();

    const lastAttemptedKeyRef = { current: null as string | null };
    const notes: Array<unknown> = [];

    // Repeated re-renders with new inline routing objects must only invoke draftBriefingNote once
    for (let i = 0; i < 5; i += 1) {
      requestBriefingNoteOnce({
        briefingNoteKey: key1,
        lastAttemptedKeyRef,
        setup: samplePlans.setup,
        plans: samplePlans.plans,
        briefing: briefing1,
        mode: "live",
        routing: makeFailingRouting(),
        onNoteResolved: (n) => notes.push(n),
        draftNoteFn: spiedDraftBriefingNote,
      });
    }

    await new Promise((r) => setTimeout(r, 20));
    expect(draftNoteCalls).toBe(1);

    // Even after 429 rejection finishes, same key never retries
    const retriedSameKey = requestBriefingNoteOnce({
      briefingNoteKey: key1,
      lastAttemptedKeyRef,
      setup: samplePlans.setup,
      plans: samplePlans.plans,
      briefing: briefing1,
      mode: "live",
      routing: makeFailingRouting(),
      onNoteResolved: (n) => notes.push(n),
      draftNoteFn: spiedDraftBriefingNote,
    });
    expect(retriedSameKey).toBe(false);
    expect(draftNoteCalls).toBe(1);

    // Rejecting promise directly also keeps the key locked without retrying
    requestBriefingNoteOnce({
      briefingNoteKey: key1,
      lastAttemptedKeyRef,
      setup: samplePlans.setup,
      plans: samplePlans.plans,
      briefing: briefing1,
      mode: "live",
      routing: makeFailingRouting(),
      onNoteResolved: (n) => notes.push(n),
      draftNoteFn: async () => {
        draftNoteCalls += 1;
        throw new Error("proxy_http_429");
      },
    });
    expect(draftNoteCalls).toBe(1);

    // Changing plans updates briefingNoteKey -> allows one fresh call for new state
    const nextPlans: Plan[] = [
      ...samplePlans.plans,
      {
        id: "C",
        name: "Plan C",
        monthlyAmountSen: 30000,
        remainingInstalments: 1,
        firstDueMonth: "2027-01",
      },
    ];
    const briefing2 = buildBriefing(samplePlans.setup, nextPlans);
    const sig2 = JSON.stringify({
      setup: samplePlans.setup,
      plans: nextPlans.map((p) => [
        p.id,
        p.monthlyAmountSen,
        p.remainingInstalments,
        p.firstDueMonth,
      ]),
    });
    const key2 = buildBriefingNoteKey({
      mode: "live",
      setup: samplePlans.setup,
      briefing: briefing2,
      plansSignature: sig2,
      hasLiveAuth: true,
    });
    expect(key2).not.toBe(key1);

    requestBriefingNoteOnce({
      briefingNoteKey: key2,
      lastAttemptedKeyRef,
      setup: samplePlans.setup,
      plans: nextPlans,
      briefing: briefing2,
      mode: "live",
      routing: makeFailingRouting(),
      onNoteResolved: (n) => notes.push(n),
      draftNoteFn: spiedDraftBriefingNote,
    });
    await new Promise((r) => setTimeout(r, 20));
    expect(draftNoteCalls).toBe(2);
  });
});
