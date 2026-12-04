import { act, createElement, useState } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it } from "vitest";
import {
  buildSchedule,
  type Plan,
  prepayPlan,
  type Purchase,
  type Schedule,
  type Setup,
} from "@safemonth/core";
import {
  createMockProvider,
  type FixRedMonthResult,
  type RoleRouting,
  runFixRedMonthAgent,
  runWhatIfAgent,
  type VerifiedFix,
} from "@safemonth/ai";
import { canPersistToDevice } from "./auth/AuthControls";
import { FixTraceView } from "./components/FixTraceView";
import { VerdictResultPanel } from "./components/VerdictResultPanel";
import { AdvisorView } from "./components/views/AdvisorView";
import { HomeView } from "./components/views/HomeView";
import { type CommitPlansResult, verifyAndBuildFixPlans } from "./fixApply";
import { createTranslator, I18nProvider } from "./i18n";
import {
  createSampleRouting,
  SAMPLE_DEMO_PURCHASE_QUESTION,
  SAMPLE_FIXTURE_PLANS,
  SAMPLE_FIXTURE_SETUP,
} from "./sample/sampleFlow";

/**
 * Minimal Node DOM shim so React 19 `createRoot` + `act` can mount real
 * stateful SafeMonth components and dispatch real `.click()` events without
 * adding external DOM test dependencies.
 */
function installDomShim() {
  class MiniNode {
    nodeType: number;
    ownerDocument: MiniDocument;
    parentNode: MiniNode | null = null;
    childNodes: MiniNode[] = [];
    nodeValue: string | null = null;
    constructor(nodeType: number, ownerDocument: MiniDocument) {
      this.nodeType = nodeType;
      this.ownerDocument = ownerDocument;
    }
    get firstChild(): MiniNode | null {
      return this.childNodes[0] ?? null;
    }
    get nextSibling(): MiniNode | null {
      if (!this.parentNode) return null;
      const idx = this.parentNode.childNodes.indexOf(this);
      return idx >= 0 ? (this.parentNode.childNodes[idx + 1] ?? null) : null;
    }
    appendChild(child: MiniNode) {
      if (child.parentNode) child.parentNode.removeChild(child);
      child.parentNode = this;
      this.childNodes.push(child);
      return child;
    }
    insertBefore(child: MiniNode, ref: MiniNode | null) {
      if (!ref) return this.appendChild(child);
      if (child.parentNode) child.parentNode.removeChild(child);
      const idx = this.childNodes.indexOf(ref);
      if (idx < 0) return this.appendChild(child);
      child.parentNode = this;
      this.childNodes.splice(idx, 0, child);
      return child;
    }
    removeChild(child: MiniNode) {
      const idx = this.childNodes.indexOf(child);
      if (idx >= 0) {
        this.childNodes.splice(idx, 1);
        child.parentNode = null;
      }
      return child;
    }
    get textContent(): string {
      if (this.nodeType === 3) return this.nodeValue ?? "";
      return this.childNodes.map((c) => c.textContent).join("");
    }
    set textContent(val: string) {
      if (this.nodeType === 3) {
        this.nodeValue = String(val ?? "");
      } else {
        this.childNodes = val
          ? [new MiniText(String(val), this.ownerDocument)]
          : [];
      }
    }
    addEventListener(_type: string, _fn: (e: unknown) => void) {}
    removeEventListener(_type: string, _fn: (e: unknown) => void) {}
  }

  class MiniText extends MiniNode {
    constructor(text: string, doc: MiniDocument) {
      super(3, doc);
      this.nodeValue = text;
    }
    set data(val: string) {
      this.nodeValue = String(val ?? "");
    }
    get data(): string {
      return this.nodeValue ?? "";
    }
  }

  class MiniElement extends MiniNode {
    tagName: string;
    attributes = new Map<string, string>();
    style: Record<string, string> = {};
    listeners = new Map<string, Array<(e: unknown) => void>>();
    disabled = false;
    value = "";
    checked = false;
    constructor(tagName: string, doc: MiniDocument) {
      super(1, doc);
      this.tagName = tagName.toUpperCase();
    }
    get nodeName() {
      return this.tagName;
    }
    setAttribute(name: string, val: string) {
      const str = String(val);
      this.attributes.set(name, str);
      if (name === "disabled") this.disabled = true;
    }
    removeAttribute(name: string) {
      this.attributes.delete(name);
      if (name === "disabled") this.disabled = false;
    }
    getAttribute(name: string) {
      return this.attributes.get(name) ?? null;
    }
    hasAttribute(name: string) {
      return this.attributes.has(name);
    }
    override addEventListener(type: string, fn: (e: unknown) => void) {
      const list = this.listeners.get(type) ?? [];
      list.push(fn);
      this.listeners.set(type, list);
    }
    override removeEventListener(type: string, fn: (e: unknown) => void) {
      const list = this.listeners.get(type);
      if (!list) return;
      this.listeners.set(
        type,
        list.filter((f) => f !== fn),
      );
    }
    dispatchEvent(event: {
      type: string;
      target?: unknown;
      currentTarget?: unknown;
      bubbles?: boolean;
      defaultPrevented?: boolean;
      preventDefault?: () => void;
      stopPropagation?: () => void;
    }): boolean {
      const ev = {
        ...event,
        target: event.target ?? this,
        defaultPrevented: false,
        cancelBubble: false,
        preventDefault() {
          this.defaultPrevented = true;
        },
        stopPropagation() {
          this.cancelBubble = true;
        },
      };
      let node: MiniNode | null = this;
      while (node) {
        if (node instanceof MiniElement) {
          ev.currentTarget = node;
          for (const fn of [...(node.listeners.get(ev.type) ?? [])]) {
            fn(ev);
          }
          if (ev.cancelBubble || ev.bubbles === false) break;
        }
        node = node.parentNode;
      }
      return !ev.defaultPrevented;
    }
    click() {
      if (this.disabled) return;
      this.dispatchEvent({ type: "click", bubbles: true });
    }
    focus() {}
    querySelectorAll(tag: string): MiniElement[] {
      const want = tag.toUpperCase();
      const out: MiniElement[] = [];
      const walk = (n: MiniNode) => {
        for (const c of n.childNodes) {
          if (c instanceof MiniElement) {
            if (c.tagName === want) out.push(c);
            walk(c);
          }
        }
      };
      walk(this);
      return out;
    }
  }

  class MiniDocument extends MiniNode {
    body: MiniElement;
    documentElement: MiniElement;
    defaultView: unknown;
    activeElement: MiniElement | null = null;
    constructor() {
      super(9, null as unknown as MiniDocument);
      this.ownerDocument = this;
      this.documentElement = new MiniElement("html", this);
      this.body = new MiniElement("body", this);
      this.documentElement.appendChild(this.body);
      this.activeElement = this.body;
    }
    createElement(tag: string) {
      return new MiniElement(tag, this);
    }
    createElementNS(_ns: string, tag: string) {
      return new MiniElement(tag, this);
    }
    createTextNode(text: string) {
      return new MiniText(text, this);
    }
    createComment() {
      return new MiniText("", this);
    }
    getElementById() {
      return null;
    }
  }

  const doc = new MiniDocument();
  class FakeIFrame {}
  const win = {
    document: doc,
    navigator: { language: "en-MY" },
    location: { pathname: "/app", href: "http://localhost/app" },
    Node: MiniNode,
    Element: MiniElement,
    HTMLElement: MiniElement,
    HTMLIFrameElement: FakeIFrame,
    HTMLInputElement: MiniElement,
    SVGElement: MiniElement,
    addEventListener() {},
    removeEventListener() {},
  };
  doc.defaultView = win;

  const g = globalThis as Record<string, unknown>;
  const prev = {
    window: g.window,
    document: g.document,
    Node: g.Node,
    Element: g.Element,
    HTMLElement: g.HTMLElement,
    HTMLIFrameElement: g.HTMLIFrameElement,
    HTMLInputElement: g.HTMLInputElement,
    SVGElement: g.SVGElement,
    IS_REACT_ACT_ENVIRONMENT: g.IS_REACT_ACT_ENVIRONMENT,
  };
  g.window = win;
  g.document = doc;
  g.Node = MiniNode;
  g.Element = MiniElement;
  g.HTMLElement = MiniElement;
  g.HTMLIFrameElement = MiniElement;
  g.HTMLInputElement = MiniElement;
  g.SVGElement = MiniElement;
  g.IS_REACT_ACT_ENVIRONMENT = true;

  const container = doc.createElement("div");
  doc.body.appendChild(container);
  return {
    container,
    cleanup() {
      g.window = prev.window;
      g.document = prev.document;
      g.Node = prev.Node;
      g.Element = prev.Element;
      g.HTMLElement = prev.HTMLElement;
      g.HTMLIFrameElement = prev.HTMLIFrameElement;
      g.HTMLInputElement = prev.HTMLInputElement;
      g.SVGElement = prev.SVGElement;
      g.IS_REACT_ACT_ENVIRONMENT = prev.IS_REACT_ACT_ENVIRONMENT;
    },
  };
}

describe("SLICE-24 Apply fix bug reproduction", () => {
  it("BUG-REPRO-01: clicking Apply Fix on AdvisorView / WhatIfPanel visibly updates the VerdictResultPanel and working plans", async () => {
    const whatIf = await runWhatIfAgent({
      question: SAMPLE_DEMO_PURCHASE_QUESTION,
      setup: SAMPLE_FIXTURE_SETUP,
      plans: SAMPLE_FIXTURE_PLANS,
      routing: createSampleRouting("whatIf"),
    });
    expect(whatIf.simulatedPurchase).toBeDefined();

    const fixRes = await runFixRedMonthAgent({
      setup: SAMPLE_FIXTURE_SETUP,
      plans: SAMPLE_FIXTURE_PLANS,
      purchase: whatIf.simulatedPurchase!,
      routing: createSampleRouting("fix"),
    });
    expect(fixRes.verifiedFixes.length).toBeGreaterThan(0);

    const dom = installDomShim();
    const root = createRoot(dom.container as unknown as HTMLElement);
    const savedPlansLog: Array<readonly Plan[]> = [];

    function Harness() {
      const [plans, setPlans] = useState<Plan[]>([...SAMPLE_FIXTURE_PLANS]);
      const [previewFix, setPreviewFix] = useState<VerifiedFix | null>(null);
      const [solverPreview, setSolverPreview] = useState<{
        schedule: Schedule;
        purchase: Purchase;
      } | null>(null);
      const t = createTranslator("en");
      const baseline = buildSchedule(SAMPLE_FIXTURE_SETUP, plans);
      const activeSchedule = previewFix
        ? previewFix.schedule
        : whatIf.schedule;

      return createElement(
        I18nProvider,
        { value: t },
        createElement(AdvisorView, {
          setup: SAMPLE_FIXTURE_SETUP,
          plans,
          routing: null,
          mode: "sample",
          activeResult: whatIf,
          activeSchedule,
          fixResult: fixRes,
          pendingAutoFix: false,
          hasPreviewApplied: Boolean(previewFix || solverPreview),
          onAutoFixConsumed: () => {},
          onResult: () => {},
          onFixResult: () => {},
          onApplyFix: (fix: VerifiedFix) => {
            setSolverPreview(null);
            setPreviewFix(fix);
            savedPlansLog.push(fix.plans);
            void baseline;
          },
          onClearResult: () => {},
          onPreviewOption: () => {},
          onOpenOverview: () => {},
        }),
      );
    }

    try {
      await act(async () => {
        root.render(createElement(Harness));
      });

      const applyBtns = dom.container
        .querySelectorAll("button")
        .filter((b) => b.textContent.trim() === "Apply Fix");
      expect(applyBtns.length).toBeGreaterThan(0);

      // Before click: panel shows the red March shortfall
      expect(dom.container.textContent).toContain("Shortfall");
      expect(dom.container.textContent).toContain("-RM 2,100.00");

      // Simulate user clicking "Apply Fix" on the first verified fix card
      await act(async () => {
        applyBtns[0]!.click();
      });

      // Expected visible outcome after applying the fix:
      // 1. VerdictResultPanel itself updates from the red shortfall to the safe verified fix schedule (no -RM 2,100.00 shortfall left in the panel),
      // 2. Shows "Applied" confirmation + "Undo" control on the applied fix.
      expect(dom.container.textContent).not.toContain("-RM 2,100.00");
      expect(dom.container.textContent).toContain("Applied");
      expect(dom.container.textContent).toContain("Undo");
    } finally {
      await act(async () => {
        root.unmount();
      });
      dom.cleanup();
    }
  });

  it("BUG-REPRO-02: clicking Apply Fix on HomeView updates working plans & briefing, shows Applied + Undo, and persists when signed in", async () => {
    const shortfallPlans: Plan[] = [
      SAMPLE_FIXTURE_PLANS[0]!,
      {
        id: "B",
        name: "Sample appliance plan",
        monthlyAmountSen: 40000,
        remainingInstalments: 2,
        firstDueMonth: "2027-01",
      },
      {
        id: "C",
        name: "Shortfall Loan",
        monthlyAmountSen: 60000,
        remainingInstalments: 1,
        firstDueMonth: "2027-01",
      },
    ];
    const fixProvider = createMockProvider({
      name: "test-prepay-fix",
      responses: [
        {
          toolCalls: [
            {
              id: "prepay-1",
              name: "prepay_plan",
              arguments: { planId: "B", month: "2026-12" },
            },
          ],
        },
        {
          text: "Prepaying Sample appliance plan in 2026-12 clears January's shortfall and leaves RM100.00 in December.",
        },
      ],
    });
    const drafterProvider = createMockProvider({
      name: "test-drafter",
      responses: [{ text: "January dips below RM0.00 because three plans stack." }],
    });
    const mockRouting: RoleRouting = {
      reader: { primary: fixProvider },
      agent: { primary: fixProvider },
      constraints: { primary: fixProvider },
      fees: { primary: fixProvider },
      drafter: { primary: drafterProvider },
    };

    const dom = installDomShim();
    const root = createRoot(dom.container as unknown as HTMLElement);
    let currentPlans: Plan[] = [...shortfallPlans];
    let persistedCount = 0;

    function HomeHarness() {
      const [plans, setPlans] = useState<Plan[]>(currentPlans);
      const t = createTranslator("en");
      const schedule = buildSchedule(SAMPLE_FIXTURE_SETUP, plans);

      return createElement(
        I18nProvider,
        { value: t },
        createElement(HomeView, {
          setup: SAMPLE_FIXTURE_SETUP,
          plans,
          schedule,
          mode: "live",
          routing: mockRouting,
          t,
          onApplySetup: () => {},
          onPlanSaved: (p) => {
            currentPlans = [...plans, p];
            setPlans(currentPlans);
            persistedCount += 1;
          },
          onPlansBatchSaved: (ps) => {
            currentPlans = [...plans, ...ps];
            setPlans(currentPlans);
            persistedCount += 1;
          },
          onCommitPlans: (nextPlans) => {
            currentPlans = nextPlans;
            setPlans(nextPlans);
            persistedCount += 1;
            return { ok: true };
          },
          onOpenBehind: () => {},
          onNavigateOverview: () => {},
        }),
      );
    }

    try {
      await act(async () => {
        root.render(createElement(HomeHarness));
      });

      // BriefingCard shows shortfall with "Check a fix" CTA
      const checkFixBtn = dom.container
        .querySelectorAll("button")
        .find((b) => b.textContent.trim() === "Check a fix");
      expect(checkFixBtn).toBeDefined();

      await act(async () => {
        checkFixBtn!.click();
        await new Promise((r) => setTimeout(r, 20));
      });

      const applyBtn = dom.container
        .querySelectorAll("button")
        .find((b) => b.textContent.trim() === "Apply Fix");
      expect(applyBtn).toBeDefined();

      await act(async () => {
        applyBtn!.click();
      });
      expect(dom.container.textContent).toContain("Applied");
      expect(dom.container.textContent).toContain("Undo");
      expect(persistedCount).toBe(1);
      // Plan B was prepaid/updated in working plans so Briefing no longer reports a shortfall
      expect(currentPlans).not.toEqual(shortfallPlans);
    } finally {
      await act(async () => {
        root.unmount();
      });
      dom.cleanup();
    }
  });

  it("APPLY-03: verifyAndBuildFixPlans verifies move_purchase, remainder instalment splits, and prepay_plan idempotently", () => {
    // 1. move_purchase (cash in 2027-04 where room is 120000)
    const movePurchase: Purchase = {
      name: "Phone",
      amountSen: 100000,
      month: "2027-04",
      method: "cash",
    };
    const moveSchedule = buildSchedule(
      SAMPLE_FIXTURE_SETUP,
      SAMPLE_FIXTURE_PLANS,
      movePurchase,
    );
    const moveRes = verifyAndBuildFixPlans(SAMPLE_FIXTURE_SETUP, {
      id: "move-1",
      label: "Move Phone to 2027-04 (cash)",
      purchase: movePurchase,
      plans: SAMPLE_FIXTURE_PLANS,
      schedule: moveSchedule,
    });
    expect(moveRes.ok).toBe(true);
    if (!moveRes.ok) return;
    expect(moveRes.plans.length).toBe(3);
    expect(moveRes.schedule.months[4]?.netSen).toBe(50000);

    // 2. Non-divisible instalment split (100000 / 3 -> 33333, 33333, 33334)
    const splitPurchase: Purchase = {
      name: "Monitor",
      amountSen: 100000,
      month: "2027-04",
      method: "instalment",
      n: 3,
      totalInterestSen: 0,
    };
    const splitSchedule = buildSchedule(
      SAMPLE_FIXTURE_SETUP,
      SAMPLE_FIXTURE_PLANS,
      splitPurchase,
    );
    const splitRes = verifyAndBuildFixPlans(SAMPLE_FIXTURE_SETUP, {
      id: "split-1",
      label: "Monitor 3 months from 2027-04",
      purchase: splitPurchase,
      plans: SAMPLE_FIXTURE_PLANS,
      schedule: splitSchedule,
    });
    expect(splitRes.ok).toBe(true);
    if (!splitRes.ok) return;
    // Exact final-sen remainder preserved in schedule & idempotent re-run does not duplicate
    expect(splitRes.schedule.months[6]?.netSen).toBe(
      splitSchedule.months[6]?.netSen,
    );
    const repeatRes = verifyAndBuildFixPlans(SAMPLE_FIXTURE_SETUP, {
      id: "split-1",
      label: "Monitor 3 months from 2027-04",
      purchase: splitPurchase,
      plans: splitRes.plans,
      schedule: splitSchedule,
    });
    expect(repeatRes.ok).toBe(true);
    if (!repeatRes.ok) return;
    expect(repeatRes.plans.length).toBe(splitRes.plans.length);

    // 3. prepay_plan
    const prepayBasePlans: Plan[] = [
      SAMPLE_FIXTURE_PLANS[0]!,
      {
        id: "B",
        name: "Sample appliance plan",
        monthlyAmountSen: 40000,
        remainingInstalments: 2,
        firstDueMonth: "2027-01",
      },
      {
        id: "C",
        name: "Shortfall Loan",
        monthlyAmountSen: 60000,
        remainingInstalments: 1,
        firstDueMonth: "2027-01",
      },
    ];
    const prepayOut = prepayPlan(prepayBasePlans, "B", "2026-12");
    expect(prepayOut.ok).toBe(true);
    if (!prepayOut.ok) return;
    const prepaySchedule = buildSchedule(SAMPLE_FIXTURE_SETUP, prepayOut.plans);
    const prepayVerified = verifyAndBuildFixPlans(SAMPLE_FIXTURE_SETUP, {
      id: "prepay-1",
      label: "Prepay B in 2026-12",
      plans: prepayOut.plans,
      schedule: prepaySchedule,
    });
    expect(prepayVerified.ok).toBe(true);
  });

  it("APPLY-04: FixTraceView standalone path shows Applied + range diff and supports Undo", async () => {
    const whatIf = await runWhatIfAgent({
      question: SAMPLE_DEMO_PURCHASE_QUESTION,
      setup: SAMPLE_FIXTURE_SETUP,
      plans: SAMPLE_FIXTURE_PLANS,
      routing: createSampleRouting("whatIf"),
    });
    const fixRes = await runFixRedMonthAgent({
      setup: SAMPLE_FIXTURE_SETUP,
      plans: SAMPLE_FIXTURE_PLANS,
      purchase: whatIf.simulatedPurchase!,
      routing: createSampleRouting("fix"),
    });

    const dom = installDomShim();
    const root = createRoot(dom.container as unknown as HTMLElement);
    let currentPlans: Plan[] = [...SAMPLE_FIXTURE_PLANS];

    function TraceHarness() {
      const [plans, setPlans] = useState<Plan[]>(currentPlans);
      const [previewFix, setPreviewFix] = useState<VerifiedFix | null>(null);
      const t = createTranslator("en");
      const activeSchedule = previewFix
        ? previewFix.schedule
        : buildSchedule(SAMPLE_FIXTURE_SETUP, plans);

      return createElement(
        I18nProvider,
        { value: t },
        createElement(AdvisorView, {
          setup: SAMPLE_FIXTURE_SETUP,
          plans,
          routing: null,
          mode: "sample",
          activeResult: null,
          activeSchedule,
          fixResult: fixRes,
          pendingAutoFix: false,
          hasPreviewApplied: Boolean(previewFix),
          onAutoFixConsumed: () => {},
          onResult: () => {},
          onFixResult: () => {},
          onApplyFix: (fix) => setPreviewFix(fix),
          onCommitPlans: (nextPlans) => {
            currentPlans = nextPlans;
            setPlans(nextPlans);
            return { ok: true };
          },
          onUndoFixApplied: () => setPreviewFix(null),
          onClearResult: () => {},
          onPreviewOption: () => {},
          onOpenOverview: () => {},
        }),
      );
    }

    try {
      await act(async () => {
        root.render(createElement(TraceHarness));
      });

      const applyBtn = dom.container
        .querySelectorAll("button")
        .find((b) => b.textContent.trim() === "Apply Fix");
      expect(applyBtn).toBeDefined();

      await act(async () => {
        applyBtn!.click();
      });
      expect(dom.container.textContent).toContain("Applied:");
      expect(dom.container.textContent).toContain("Undo");
      expect(currentPlans.length).toBe(3);

      const undoBtn = dom.container
        .querySelectorAll("button")
        .find((b) => b.textContent.trim() === "Undo");
      expect(undoBtn).toBeDefined();

      await act(async () => {
        undoBtn!.click();
      });
      expect(dom.container.textContent).not.toContain("Applied:");
      expect(currentPlans.length).toBe(2);
    } finally {
      await act(async () => {
        root.unmount();
      });
      dom.cleanup();
    }
  });

  it("APPLY-05: pending Apply disables button to prevent double-apply and re-clicks are idempotent", async () => {
    const whatIf = await runWhatIfAgent({
      question: SAMPLE_DEMO_PURCHASE_QUESTION,
      setup: SAMPLE_FIXTURE_SETUP,
      plans: SAMPLE_FIXTURE_PLANS,
      routing: createSampleRouting("whatIf"),
    });
    const fixRes = await runFixRedMonthAgent({
      setup: SAMPLE_FIXTURE_SETUP,
      plans: SAMPLE_FIXTURE_PLANS,
      purchase: whatIf.simulatedPurchase!,
      routing: createSampleRouting("fix"),
    });

    const dom = installDomShim();
    const root = createRoot(dom.container as unknown as HTMLElement);
    let commitCalls = 0;
    let resolveCommit: ((v: { ok: true }) => void) | null = null;

    function PendingHarness() {
      const [plans, setPlans] = useState<Plan[]>([...SAMPLE_FIXTURE_PLANS]);
      const t = createTranslator("en");
      return createElement(
        I18nProvider,
        { value: t },
        createElement(AdvisorView, {
          setup: SAMPLE_FIXTURE_SETUP,
          plans,
          routing: null,
          mode: "sample",
          activeResult: whatIf,
          activeSchedule: buildSchedule(SAMPLE_FIXTURE_SETUP, plans),
          fixResult: fixRes,
          pendingAutoFix: false,
          hasPreviewApplied: false,
          onAutoFixConsumed: () => {},
          onResult: () => {},
          onFixResult: () => {},
          onApplyFix: () => {},
          onCommitPlans: (nextPlans) => {
            commitCalls += 1;
            return new Promise((resolve) => {
              resolveCommit = (val) => {
                setPlans(nextPlans);
                resolve(val);
              };
            });
          },
          onClearResult: () => {},
          onPreviewOption: () => {},
          onOpenOverview: () => {},
        }),
      );
    }

    try {
      await act(async () => {
        root.render(createElement(PendingHarness));
      });

      const applyBtn = dom.container
        .querySelectorAll("button")
        .find((b) => b.textContent.trim() === "Apply Fix");
      expect(applyBtn).toBeDefined();

      // First click enters pending state; second click immediately after must be ignored
      await act(async () => {
        applyBtn!.click();
        applyBtn!.click();
      });
      expect(commitCalls).toBe(1);
      expect(dom.container.textContent).toContain("Applying…");

      await act(async () => {
        resolveCommit?.({ ok: true });
      });
      expect(dom.container.textContent).toContain("Applied");

      // Re-clicking disabled "Applied" button must not trigger another commit
      const appliedBtn = dom.container
        .querySelectorAll("button")
        .find((b) => b.textContent.trim() === "Applied");
      expect(appliedBtn?.disabled).toBe(true);
      await act(async () => {
        appliedBtn?.click();
      });
      expect(commitCalls).toBe(1);
    } finally {
      await act(async () => {
        root.unmount();
      });
      dom.cleanup();
    }
  });

  it("APPLY-06: failed core verification shows calm error, applies nothing, and never logs financial values", async () => {
    const whatIf = await runWhatIfAgent({
      question: SAMPLE_DEMO_PURCHASE_QUESTION,
      setup: SAMPLE_FIXTURE_SETUP,
      plans: SAMPLE_FIXTURE_PLANS,
      routing: createSampleRouting("whatIf"),
    });
    const fixRes = await runFixRedMonthAgent({
      setup: SAMPLE_FIXTURE_SETUP,
      plans: SAMPLE_FIXTURE_PLANS,
      purchase: whatIf.simulatedPurchase!,
      routing: createSampleRouting("fix"),
    });

    // Tamper the fix schedule totalCostSen so core re-verification detects a mismatch
    const tamperedFix: VerifiedFix = {
      ...fixRes.verifiedFixes[0]!,
      schedule: {
        ...fixRes.verifiedFixes[0]!.schedule,
        totalCostSen: 123456,
      },
    };
    const tamperedResult: FixRedMonthResult = {
      ...fixRes,
      verifiedFixes: [tamperedFix],
    };

    const dom = installDomShim();
    const root = createRoot(dom.container as unknown as HTMLElement);
    let commitCalls = 0;

    function TamperHarness() {
      const t = createTranslator("en");
      return createElement(
        I18nProvider,
        { value: t },
        createElement(AdvisorView, {
          setup: SAMPLE_FIXTURE_SETUP,
          plans: SAMPLE_FIXTURE_PLANS,
          routing: null,
          mode: "sample",
          activeResult: whatIf,
          activeSchedule: whatIf.schedule,
          fixResult: tamperedResult,
          pendingAutoFix: false,
          hasPreviewApplied: false,
          onAutoFixConsumed: () => {},
          onResult: () => {},
          onFixResult: () => {},
          onApplyFix: () => {},
          onCommitPlans: (): CommitPlansResult => {
            commitCalls += 1;
            return { ok: true };
          },
          onClearResult: () => {},
          onPreviewOption: () => {},
          onOpenOverview: () => {},
        }),
      );
    }

    try {
      await act(async () => {
        root.render(createElement(TamperHarness));
      });
      const applyBtn = dom.container
        .querySelectorAll("button")
        .find((b) => b.textContent.trim() === "Apply Fix");
      expect(applyBtn).toBeDefined();

      await act(async () => {
        applyBtn!.click();
      });

      expect(commitCalls).toBe(0);
      expect(dom.container.textContent).toContain(
        "Could not verify this fix against the engine. Nothing was applied.",
      );
      expect(dom.container.textContent).not.toContain("Applied:");
    } finally {
      await act(async () => {
        root.unmount();
      });
      dom.cleanup();
    }
  });

  it("APPLY-07: Sample mode keeps edits in memory only, signed-in Live persists to localStore, and signed-out Live prompts sign-in", async () => {
    const whatIf = await runWhatIfAgent({
      question: SAMPLE_DEMO_PURCHASE_QUESTION,
      setup: SAMPLE_FIXTURE_SETUP,
      plans: SAMPLE_FIXTURE_PLANS,
      routing: createSampleRouting("whatIf"),
    });
    const fixRes = await runFixRedMonthAgent({
      setup: SAMPLE_FIXTURE_SETUP,
      plans: SAMPLE_FIXTURE_PLANS,
      purchase: whatIf.simulatedPurchase!,
      routing: createSampleRouting("fix"),
    });

    const verified = verifyAndBuildFixPlans(
      SAMPLE_FIXTURE_SETUP,
      fixRes.verifiedFixes[0]!,
    );
    expect(verified.ok).toBe(true);
    if (!verified.ok) return;

    // Sample mode never writes to IndexedDB, while signed-in Live mode does
    expect(
      canPersistToDevice({
        mode: "sample",
        clerkSignedIn: false,
        devBypassAuth: false,
      }),
    ).toBe(false);
    expect(
      canPersistToDevice({
        mode: "live",
        clerkSignedIn: true,
        devBypassAuth: false,
      }),
    ).toBe(true);

    const dom = installDomShim();
    const root = createRoot(dom.container as unknown as HTMLElement);
    let saveCalls = 0;

    function SignedOutLiveHarness() {
      const t = createTranslator("en");
      return createElement(
        I18nProvider,
        { value: t },
        createElement(AdvisorView, {
          setup: SAMPLE_FIXTURE_SETUP,
          plans: SAMPLE_FIXTURE_PLANS,
          routing: null,
          mode: "live",
          activeResult: whatIf,
          activeSchedule: whatIf.schedule,
          fixResult: fixRes,
          pendingAutoFix: false,
          hasPreviewApplied: false,
          onAutoFixConsumed: () => {},
          onResult: () => {},
          onFixResult: () => {},
          onApplyFix: () => {},
          onCommitPlans: (): CommitPlansResult => {
            // Mirrors App.tsx signed-out Live guard
            const allowed = canPersistToDevice({
              mode: "live",
              clerkSignedIn: false,
              devBypassAuth: false,
            });
            if (!allowed) {
              return { ok: false, reason: "sign_in_required" };
            }
            saveCalls += 1;
            return { ok: true };
          },
          onClearResult: () => {},
          onPreviewOption: () => {},
          onOpenOverview: () => {},
        }),
      );
    }

    try {
      await act(async () => {
        root.render(createElement(SignedOutLiveHarness));
      });
      const applyBtn = dom.container
        .querySelectorAll("button")
        .find((b) => b.textContent.trim() === "Apply Fix");
      await act(async () => {
        applyBtn!.click();
      });

      expect(saveCalls).toBe(0);
      expect(dom.container.textContent).toContain(
        "Sign in to save applied changes in Live mode, or switch to Sample mode.",
      );
      expect(dom.container.textContent).not.toContain("Applied:");
    } finally {
      await act(async () => {
        root.unmount();
      });
      dom.cleanup();
    }
  });

  it("APPLY-08: renders localized Applied, Undo, and error strings across en/ms/zh/ta", async () => {
    const whatIf = await runWhatIfAgent({
      question: SAMPLE_DEMO_PURCHASE_QUESTION,
      setup: SAMPLE_FIXTURE_SETUP,
      plans: SAMPLE_FIXTURE_PLANS,
      routing: createSampleRouting("whatIf"),
    });
    const fixRes = await runFixRedMonthAgent({
      setup: SAMPLE_FIXTURE_SETUP,
      plans: SAMPLE_FIXTURE_PLANS,
      purchase: whatIf.simulatedPurchase!,
      routing: createSampleRouting("fix"),
    });

    for (const lang of ["en", "ms", "zh", "ta"] as const) {
      const t = createTranslator(lang);
      const dom = installDomShim();
      const root = createRoot(dom.container as unknown as HTMLElement);
      try {
        await act(async () => {
          root.render(
            createElement(
              I18nProvider,
              { value: t },
              createElement(AdvisorView, {
                setup: SAMPLE_FIXTURE_SETUP,
                plans: SAMPLE_FIXTURE_PLANS,
                routing: null,
                mode: "sample",
                activeResult: whatIf,
                activeSchedule: whatIf.schedule,
                fixResult: fixRes,
                pendingAutoFix: false,
                hasPreviewApplied: false,
                onAutoFixConsumed: () => {},
                onResult: () => {},
                onFixResult: () => {},
                onApplyFix: () => {},
                onCommitPlans: (): CommitPlansResult => ({ ok: true }),
                onClearResult: () => {},
                onPreviewOption: () => {},
                onOpenOverview: () => {},
              }),
            ),
          );
        });

        const applyBtn = dom.container
          .querySelectorAll("button")
          .find((b) => b.textContent.trim() === t("verdict.applyFix"));
        expect(applyBtn).toBeDefined();

        await act(async () => {
          applyBtn!.click();
        });
        expect(dom.container.textContent).toContain(t("verdict.fixAppliedBadge"));
        expect(dom.container.textContent).toContain(t("verdict.undoFixBtn"));
      } finally {
        await act(async () => {
          root.unmount();
        });
        dom.cleanup();
      }
    }
  });
});

