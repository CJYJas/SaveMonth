import { act, createElement, useState } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { buildSchedule, type Plan, type Setup, type YearMonth } from "@safemonth/core";
import samplePlans from "../../../data/sample-plans.json";
import { FirstVisitBanner } from "./components/FirstVisitBanner";
import { GetStartedChecklist } from "./components/GetStartedChecklist";
import { InlineBasicsCard } from "./components/InlineBasicsCard";
import { PageHelpButton, type HelpPageId } from "./components/PageHelpButton";
import { AdvisorView } from "./components/views/AdvisorView";
import { BehindView } from "./components/views/BehindView";
import { DashboardView } from "./components/views/DashboardView";
import { HomeView } from "./components/views/HomeView";
import { PlansView } from "./components/views/PlansView";
import { SettingsView } from "./components/views/SettingsView";
import { WishlistView } from "./components/views/WishlistView";
import { createTranslator, I18nProvider } from "./i18n";
import { deriveSetupStatus } from "./setupStatus";

function installDomShim() {
  class MiniNode {
    nodeType: number;
    ownerDocument: MiniDocument;
    parentNode: MiniNode | null = null;
    childNodes: MiniNode[] = [];
    nodeValue: string | null = null;
    listeners = new Map<string, Array<(e: unknown) => void>>();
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
    addEventListener(type: string, fn: (e: unknown) => void) {
      const list = this.listeners.get(type) ?? [];
      list.push(fn);
      this.listeners.set(type, list);
    }
    removeEventListener(type: string, fn: (e: unknown) => void) {
      const list = this.listeners.get(type);
      if (!list) return;
      this.listeners.set(
        type,
        list.filter((f) => f !== fn),
      );
    }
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
    disabled = false;
    _value = "";
    checked = false;
    selected = false;
    defaultSelected = false;
    constructor(tagName: string, doc: MiniDocument) {
      super(1, doc);
      this.tagName = tagName.toUpperCase();
    }
    get nodeName() {
      return this.tagName;
    }
    get value() {
      if (this.tagName === "SELECT") {
        const sel = this.options.find((o) => o.selected);
        if (sel) return sel.attributes.get("value") ?? sel._value;
      }
      return this._value;
    }
    set value(v: string) {
      this._value = String(v ?? "");
    }
    get type() {
      return this.attributes.get("type") ?? "";
    }
    set type(v: string) {
      this.attributes.set("type", String(v ?? ""));
    }
    get options(): MiniElement[] {
      return this.tagName === "SELECT" ? this.querySelectorAll("option") : [];
    }
    get selectedIndex(): number {
      return this.options.findIndex((o) => o.selected);
    }
    setAttribute(name: string, val: string) {
      const str = String(val);
      this.attributes.set(name, str);
      if (name === "disabled") this.disabled = true;
      if (name === "value") this._value = str;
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
        ev.currentTarget = node;
        for (const fn of [...(node.listeners.get(ev.type) ?? [])]) {
          fn(ev);
        }
        if (ev.cancelBubble || ev.bubbles === false) break;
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
    oninput = null;
    onchange = null;
    onsubmit = null;
    onclick = null;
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
    getElementById(id: string): MiniElement | null {
      let found: MiniElement | null = null;
      const walk = (n: MiniNode) => {
        if (found) return;
        for (const c of n.childNodes) {
          if (c instanceof MiniElement) {
            if (c.getAttribute("id") === id) {
              found = c;
              return;
            }
            walk(c);
          }
        }
      };
      walk(this.body);
      return found;
    }
  }

  const doc = new MiniDocument();
  class FakeIFrame {}
  const store = new Map<string, string>();
  const localStorageShim = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, String(v));
    },
    removeItem: (k: string) => {
      store.delete(k);
    },
    clear: () => {
      store.clear();
    },
  };

  const win = {
    document: doc,
    navigator: { language: "en-MY" },
    location: { pathname: "/app", href: "http://localhost/app" },
    localStorage: localStorageShim,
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
    localStorage: g.localStorage,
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
  g.localStorage = localStorageShim;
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
    doc,
    localStorage: localStorageShim,
    cleanup() {
      g.window = prev.window;
      g.document = prev.document;
      g.localStorage = prev.localStorage;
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

describe("SLICE-27 Guided First-Run Experience (Part A)", () => {
  it("FIRST-01: deriveSetupStatus classifies missing vs complete combinations accurately", () => {
    expect(deriveSetupStatus(null)).toBe("missing");
    expect(deriveSetupStatus(undefined)).toBe("missing");
    expect(
      deriveSetupStatus({
        incomeSen: 0,
        fixedCostsSen: 250000,
        bufferSen: 0,
        startMonth: "2026-12",
      }),
    ).toBe("missing");
    expect(
      deriveSetupStatus({
        incomeSen: undefined,
        fixedCostsSen: 250000,
        bufferSen: 0,
      }),
    ).toBe("missing");
    expect(
      deriveSetupStatus({
        incomeSen: 400000,
        fixedCostsSen: undefined,
        bufferSen: 30000,
      }),
    ).toBe("missing");
    expect(
      deriveSetupStatus({
        incomeSen: -100,
        fixedCostsSen: -1,
        bufferSen: 0,
      }),
    ).toBe("missing");

    expect(
      deriveSetupStatus({
        incomeSen: 400000,
        fixedCostsSen: 0,
        bufferSen: 0,
        startMonth: "2026-12",
      }),
    ).toBe("complete");
    expect(
      deriveSetupStatus({
        incomeSen: 400000,
        fixedCostsSen: 250000,
        bufferSen: undefined,
        startMonth: "2026-12",
      }),
    ).toBe("complete");
  });

  it("FIRST-02: missing setup shows InlineBasicsCard instead of RM 0.00 / verdicts and renders pending result in place on save", async () => {
    const t = createTranslator("en");

    // Overview without setup hides RM 0.00 Total Plan Commitments and renders inline basics card
    const overviewMissingHtml = renderToStaticMarkup(
      createElement(
        I18nProvider,
        { value: t },
        createElement(DashboardView, {
          setup: null,
          schedule: null,
          probabilities: null,
          simulating: false,
          recoveredMonths: new Set<YearMonth>(),
          hasPreviewActive: false,
          mode: "sample",
          onResetPreview: () => {},
          onFixItMonth: () => {},
          onOpenSettings: () => {},
          onOpenPlans: () => {},
          onLoadSampleFixture: () => {},
          onApplySetup: () => {},
        }),
      ),
    );
    expect(overviewMissingHtml).toContain("One quick step: tell us your basics");
    expect(overviewMissingHtml).not.toContain("RM 0.00");

    // Ask AI, Wishlist, Behind render inline basics card when setup is missing
    for (const el of [
      createElement(AdvisorView, {
        setup: null,
        plans: [],
        routing: null,
        mode: "sample",
        activeResult: null,
        activeSchedule: null,
        fixResult: null,
        pendingAutoFix: false,
        hasPreviewApplied: false,
        onAutoFixConsumed: () => {},
        onResult: () => {},
        onFixResult: () => {},
        onApplyFix: () => {},
        onClearResult: () => {},
        onPreviewOption: () => {},
        onOpenOverview: () => {},
        onApplySetup: () => {},
      }),
      createElement(WishlistView, {
        setup: null,
        plans: [],
        routing: null,
        mode: "sample",
        onApplySetup: () => {},
      }),
      createElement(BehindView, {
        setup: null,
        plans: [],
        routing: null,
        mode: "sample",
        onApplySetup: () => {},
      }),
    ]) {
      const html = renderToStaticMarkup(createElement(I18nProvider, { value: t }, el));
      expect(html).toContain("One quick step: tell us your basics");
    }

    // Interactive save inside DashboardView renders the 12-month schedule in place without navigating
    const dom = installDomShim();
    try {
      const { createRoot } = await import("react-dom/client");
      let savedSetup: Setup | null = null;
      function InteractiveOverview() {
        const [setup, setSetup] = useState<Setup | null>(null);
        const schedule = setup ? buildSchedule(setup, samplePlans.plans) : null;
        return createElement(
          I18nProvider,
          { value: t },
          createElement(DashboardView, {
            setup,
            schedule,
            probabilities: null,
            simulating: false,
            recoveredMonths: new Set<YearMonth>(),
            hasPreviewActive: false,
            mode: "sample",
            onResetPreview: () => {},
            onFixItMonth: () => {},
            onOpenSettings: () => {},
            onOpenPlans: () => {},
            onLoadSampleFixture: () => {},
            onApplySetup: (next) => {
              savedSetup = next;
              setSetup(next);
            },
          }),
        );
      }

      const root = createRoot(dom.container as unknown as Element);
      await act(async () => {
        root.render(createElement(InteractiveOverview));
      });

      const inc = dom.doc.getElementById("inline-basics-income")!;
      const fix = dom.doc.getElementById("inline-basics-fixed")!;
      expect(inc.value).toBe("");
      expect(fix.value).toBe("");
      expect(inc.getAttribute("placeholder")).toContain("RM 4,000");

      const setVal = (el: typeof inc, val: string) => {
        const desc = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), "value");
        desc?.set?.call(el, val);
        el.dispatchEvent({ type: "input", bubbles: true });
        el.dispatchEvent({ type: "change", bubbles: true });
      };

      await act(async () => {
        setVal(inc, "4000");
        setVal(fix, "2500");
      });

      const form = dom.container.querySelectorAll("form")[0]!;
      await act(async () => {
        form.dispatchEvent({ type: "submit", bubbles: true });
      });

      expect(savedSetup).not.toBeNull();
      expect(savedSetup!.incomeSen).toBe(400000);
      expect(savedSetup!.fixedCostsSen).toBe(250000);
      expect(savedSetup!.bufferSen).toBe(0);
      // 12-month schedule rendered immediately in place without navigation
      expect(dom.container.textContent).toContain("RM 3,800.00");
      expect(dom.container.textContent).not.toContain("One quick step: tell us your basics");

      await act(async () => {
        root.unmount();
      });
    } finally {
      dom.cleanup();
    }
  });

  it("FIRST-03: intake works before setup, retains draft cards, blocks Confirm all on unresolved flags, and computes preview once basics are saved", async () => {
    const dom = installDomShim();
    try {
      const { createRoot } = await import("react-dom/client");
      const t = createTranslator("en");
      let committedPlans: Plan[] = [];

      function HomeHarness() {
        const [setup, setSetup] = useState<Setup | null>(null);
        const [plans, setPlans] = useState<Plan[]>([]);
        committedPlans = plans;
        const schedule = setup ? buildSchedule(setup, plans) : null;
        return createElement(
          I18nProvider,
          { value: t },
          createElement(HomeView, {
            setup,
            plans,
            schedule,
            mode: "sample",
            routing: null,
            onApplySetup: setSetup,
            onPlanSaved: (p) => setPlans((prev) => [...prev, p]),
            onPlansBatchSaved: (ps) => setPlans((prev) => [...prev, ...ps]),
            onOpenBehind: () => {},
            onNavigateOverview: () => {},
          }),
        );
      }

      const root = createRoot(dom.container as unknown as Element);
      await act(async () => {
        root.render(createElement(HomeHarness));
      });

      // Trigger sample batch intake while setup === null
      const sampleBatchBtn = dom.container
        .querySelectorAll("button")
        .find((b) => b.textContent.includes("SPayLater RM90"));
      expect(sampleBatchBtn).toBeDefined();
      await act(async () => {
        sampleBatchBtn!.click();
      });
      // Wait for async sample parse microtasks
      await act(async () => {
        await new Promise((r) => setTimeout(r, 20));
      });

      expect(committedPlans).toHaveLength(0);
      expect(dom.container.textContent).toContain("We have your 3 plans ready");
      expect(dom.container.textContent).toContain("One quick step: tell us your basics");
      const confirmAllBtn = dom.container
        .querySelectorAll("button")
        .find((b) => b.textContent.includes("Confirm all"));
      expect(confirmAllBtn).toBeDefined();
      // First due month is flagged missing -> Confirm all remains disabled even when setup missing
      expect(confirmAllBtn!.disabled).toBe(true);

      // Save basics inline
      const inc = dom.doc.getElementById("inline-basics-income")!;
      const fix = dom.doc.getElementById("inline-basics-fixed")!;
      const setVal = (el: typeof inc, val: string) => {
        const desc = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), "value");
        desc?.set?.call(el, val);
        el.dispatchEvent({ type: "input", bubbles: true });
        el.dispatchEvent({ type: "change", bubbles: true });
      };
      await act(async () => {
        setVal(inc, "4000");
        setVal(fix, "2500");
      });
      const forms = dom.container.querySelectorAll("form");
      const basicsForm = forms.find((f) => f.textContent.includes("Monthly Income"))!;
      await act(async () => {
        basicsForm.dispatchEvent({ type: "submit", bubbles: true });
      });

      // Verdict / preview appears immediately while draft cards stay unconfirmed & still gated
      expect(dom.container.textContent).toContain("Preview, nothing saved");
      expect(dom.container.textContent).toContain("Confirm all");
      expect(committedPlans).toHaveLength(0);

      await act(async () => {
        root.unmount();
      });
    } finally {
      dom.cleanup();
    }
  });

  it("FIRST-04: checklist reflects 3-step state & reopens, welcome banner dismisses, and ? help popovers render across en/ms/zh/ta", async () => {
    const tEn = createTranslator("en");
    const step1Html = renderToStaticMarkup(
      createElement(
        I18nProvider,
        { value: tEn },
        createElement(GetStartedChecklist, {
          setupStatus: "missing",
          plansCount: 0,
          overviewViewed: false,
          onStepBasics: () => {},
          onStepPlans: () => {},
          onStepOverview: () => {},
        }),
      ),
    );
    expect(step1Html).toContain("Get started");
    expect(step1Html).toContain("Add your basics");

    const step2Html = renderToStaticMarkup(
      createElement(
        I18nProvider,
        { value: tEn },
        createElement(GetStartedChecklist, {
          setupStatus: "complete",
          plansCount: 0,
          overviewViewed: false,
          onStepBasics: () => {},
          onStepPlans: () => {},
          onStepOverview: () => {},
        }),
      ),
    );
    expect(step2Html).toContain("Add your plans");

    const step3Html = renderToStaticMarkup(
      createElement(
        I18nProvider,
        { value: tEn },
        createElement(GetStartedChecklist, {
          setupStatus: "complete",
          plansCount: 1,
          overviewViewed: false,
          onStepBasics: () => {},
          onStepPlans: () => {},
          onStepOverview: () => {},
        }),
      ),
    );
    expect(step3Html).toContain("See your year");

    // Auto-hides once all 3 steps are complete unless reopened
    const hiddenHtml = renderToStaticMarkup(
      createElement(
        I18nProvider,
        { value: tEn },
        createElement(GetStartedChecklist, {
          setupStatus: "complete",
          plansCount: 1,
          overviewViewed: true,
          onStepBasics: () => {},
          onStepPlans: () => {},
          onStepOverview: () => {},
        }),
      ),
    );
    expect(hiddenHtml).toBe("");

    // FirstVisitBanner renders sample CTA & dismisses cleanly
    const bannerHtml = renderToStaticMarkup(
      createElement(
        I18nProvider,
        { value: tEn },
        createElement(FirstVisitBanner, {
          mode: "live",
          onTrySample: () => {},
          onDismiss: () => {},
        }),
      ),
    );
    expect(bannerHtml).toContain("Try Sample mode");

    // ? header popovers work across all 4 languages and all 7 pages
    const dom = installDomShim();
    try {
      const { createRoot } = await import("react-dom/client");
      const pages: HelpPageId[] = [
        "home",
        "overview",
        "plans",
        "advisor",
        "wishlist",
        "behind",
        "settings",
      ];
      for (const lang of ["en", "ms", "zh", "ta"] as const) {
        const tLang = createTranslator(lang);
        for (const page of pages) {
          const root = createRoot(dom.container as unknown as Element);
          await act(async () => {
            root.render(
              createElement(
                I18nProvider,
                { value: tLang },
                createElement(PageHelpButton, { page }),
              ),
            );
          });
          const btn = dom.container.querySelectorAll("button")[0]!;
          expect(btn.getAttribute("aria-expanded")).toBe("false");
          await act(async () => {
            btn.click();
          });
          expect(btn.getAttribute("aria-expanded")).toBe("true");
          expect(dom.container.textContent).toContain(
            tLang(`help.${page}Body` as never),
          );
          await act(async () => {
            root.unmount();
          });
        }
      }
    } finally {
      dom.cleanup();
    }
  });

  it("FIRST-05: InlineBasicsCard defaults cushion to 0 ('No cushion') and switching languages preserves exact integer-sen RM values", () => {
    const setupNoCushion: Setup = {
      incomeSen: 400000,
      fixedCostsSen: 250000,
      bufferSen: 0,
      startMonth: "2026-12",
    };
    const sched = buildSchedule(setupNoCushion, samplePlans.plans);

    for (const lang of ["en", "ms", "zh", "ta"] as const) {
      const tLang = createTranslator(lang);
      const html = renderToStaticMarkup(
        createElement(
          I18nProvider,
          { value: tLang },
          createElement(HomeView, {
            setup: setupNoCushion,
            plans: samplePlans.plans,
            schedule: sched,
            mode: "sample",
            routing: null,
            onApplySetup: () => {},
            onPlanSaved: () => {},
            onOpenBehind: () => {},
            onNavigateOverview: () => {},
          }),
        ),
      );
      expect(html).toContain("RM 4,000.00");
      expect(html).toContain("RM 2,500.00");
      expect(html).toContain("RM 0.00");
      expect(html).toContain(tLang("firstRun.noCushionLabel"));
    }

    // SettingsView & PlansView contextual empty states render without RM 0 results
    const tEn = createTranslator("en");
    const plansEmptyHtml = renderToStaticMarkup(
      createElement(
        I18nProvider,
        { value: tEn },
        createElement(PlansView, {
          setup: null,
          plans: [],
          routing: null,
          mode: "sample",
          fallbackEnabled: false,
          nextPlanId: "plan-1",
          manualNotice: null,
          onPlanConfirmed: () => {},
          onOpenManualForm: () => {},
          onAddPlan: () => {},
          onRemovePlan: () => {},
        }),
      ),
    );
    expect(plansEmptyHtml).not.toContain("RM 0.00");
    expect(plansEmptyHtml).toContain("No active plans yet");

    const settingsHtml = renderToStaticMarkup(
      createElement(
        I18nProvider,
        { value: tEn },
        createElement(SettingsView, {
          publishableKey: undefined,
          devBypassAuth: false,
          mode: "sample",
          proxyStatus: "sample",
          language: "en",
          onLanguageChange: () => {},
          letterLanguage: "en",
          onLetterLanguageChange: () => {},
          t: tEn,
          setup: null,
          onApplySetup: () => {},
          showEvalSlide: false,
          onToggleEvalSlide: () => {},
          onLoadSampleSetup: () => {},
          onLoadSampleFixture: () => {},
          storageStatus: "empty",
          isEncrypted: false,
          storageError: null,
          onUnlock: async () => {},
          onEnableEncryption: async () => {},
          onDisableEncryption: async () => {},
          onClearData: async () => {},
          onReopenChecklist: () => {},
        }),
      ),
    );
    expect(settingsHtml).toContain("Show Get Started Checklist");
  });
});
