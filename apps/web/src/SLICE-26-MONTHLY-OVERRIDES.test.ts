import { act, createElement, useState } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { buildSchedule, type Setup } from "@safemonth/core";
import { createMockProvider, type RoleRouting, runFixRedMonthAgent } from "@safemonth/ai";
import { ScheduleView } from "./components/ScheduleView";
import { SetupForm } from "./components/SetupForm";
import { createTranslator, I18nProvider } from "./i18n";
import { SAMPLE_FIXTURE_PLANS, SAMPLE_FIXTURE_SETUP } from "./sample/sampleFlow";
import { createLocalStorage, type KeyValueStore } from "./storage/localStore";

/**
 * Minimal Node DOM shim so React 19 `createRoot` + `act` can test SettingsForm
 * collapsible toggles, input changes, per-row Reset, and form submission.
 */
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
    get options(): MiniElement[] {
      return this.tagName === "SELECT" ? this.querySelectorAll("option") : [];
    }
    get selectedIndex(): number {
      return this.options.findIndex((o) => o.selected);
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
      if (this.tagName === "BUTTON" && this.getAttribute("type") === "submit") {
        let p: MiniNode | null = this.parentNode;
        while (p) {
          if (p instanceof MiniElement && p.tagName === "FORM") {
            p.dispatchEvent({ type: "submit", bubbles: true });
            break;
          }
          p = p.parentNode;
        }
      }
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
  const win = {
    document: doc,
    navigator: { language: "en-MY" },
    location: { pathname: "/app/settings", href: "http://localhost/app/settings" },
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
    doc,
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

describe("SLICE-26 Per-Month Budget Overrides Settings & UI", () => {
  it("OVERRIDES-01: localStore persists and reloads Setup with monthlyOverrides", async () => {
    const backing = new Map<string, unknown>();
    const kv: KeyValueStore = {
      get: async (k) => backing.get(k),
      set: async (k, v) => {
        backing.set(k, v);
      },
      clear: async () => {
        backing.clear();
      },
    };
    const store = createLocalStorage(kv);
    const setupWithOverrides: Setup = {
      ...SAMPLE_FIXTURE_SETUP,
      monthlyOverrides: {
        "2027-04": { monthlyIncomeSen: 550000 },
        "2027-05": { fixedExpensesSen: 320000, safetyBufferSen: 60000 },
      },
    };

    await store.save({ setup: setupWithOverrides, plans: SAMPLE_FIXTURE_PLANS });
    const loaded = await store.load();
    expect(loaded.status).toBe("ready");
    if (loaded.status === "ready") {
      expect(loaded.data.setup).toEqual(setupWithOverrides);
    }
  });

  it("OVERRIDES-02: SetupForm expands Per-Month Adjustments, uses baseline placeholders, saves overrides, and supports Reset & Reset all", async () => {
    const dom = installDomShim();
    try {
      const { createRoot } = await import("react-dom/client");
      const t = createTranslator("en");
      let savedSetup: Setup = SAMPLE_FIXTURE_SETUP;
      let applyCount = 0;

      function Harness() {
        const [setup, setSetup] = useState<Setup>(SAMPLE_FIXTURE_SETUP);
        return createElement(
          I18nProvider,
          { value: t },
          createElement(SetupForm, {
            setup,
            onApply: (next) => {
              applyCount += 1;
              savedSetup = next;
              setSetup(next);
            },
          }),
        );
      }

      const root = createRoot(dom.container as unknown as Element);
      await act(async () => {
        root.render(createElement(Harness));
      });

      expect(dom.container.textContent).toContain("Default Monthly Baseline");
      const toggle = dom.container
        .querySelectorAll("button")
        .find((b) => b.textContent.includes("Per-Month Adjustments (Optional)"));
      expect(toggle).toBeDefined();
      expect(toggle!.getAttribute("aria-expanded")).toBe("false");
      // Collapsed by default: dropdown and per-month inputs are not rendered yet
      expect(dom.doc.getElementById("setup-override-month")).toBeNull();

      // Expand Per-Month Adjustments single-column editor
      await act(async () => {
        toggle!.click();
      });
      expect(toggle!.getAttribute("aria-expanded")).toBe("true");

      const monthSelect = dom.doc.getElementById("setup-override-month")!;
      expect(monthSelect).toBeDefined();
      expect(monthSelect.options).toHaveLength(12);
      expect(monthSelect.options[0]?.textContent).toContain("2026-12");
      expect(monthSelect.options[11]?.textContent).toContain("2027-11");

      // Stacked 3 inputs show baseline placeholders
      const incInput = () => dom.doc.getElementById("setup-override-income")!;
      const fixedInput = () => dom.doc.getElementById("setup-override-fixed")!;
      const bufInput = () => dom.doc.getElementById("setup-override-buffer")!;
      expect(incInput().getAttribute("placeholder")).toBe("4000.00");
      expect(fixedInput().getAttribute("placeholder")).toBe("2500.00");
      expect(bufInput().getAttribute("placeholder")).toBe("300.00");

      const setControlValue = (el: typeof monthSelect, val: string) => {
        const nativeDesc = Object.getOwnPropertyDescriptor(
          Object.getPrototypeOf(el),
          "value",
        );
        nativeDesc?.set?.call(el, val);
        if (el.tagName === "SELECT") {
          for (const opt of el.options) {
            opt.selected = opt.value === val;
          }
        }
        el.dispatchEvent({ type: "input", bubbles: true });
        el.dispatchEvent({ type: "change", bubbles: true });
      };

      // Select 2027-04 and enter bonus income 5200
      await act(async () => {
        setControlValue(monthSelect, "2027-04");
      });
      await act(async () => {
        setControlValue(incInput(), "5200");
      });

      // Select 2027-05 and enter festive fixed expenses 3500
      await act(async () => {
        setControlValue(monthSelect, "2027-05");
      });
      await act(async () => {
        setControlValue(fixedInput(), "3500");
      });

      expect(dom.container.textContent).toContain("2 months adjusted");
      expect(dom.container.textContent).toContain("2027-04 · Custom");
      expect(dom.container.textContent).toContain("2027-05 · Custom");

      const form = dom.container.querySelectorAll("form")[0]!;
      await act(async () => {
        form.dispatchEvent({ type: "submit", bubbles: true });
      });
      expect(applyCount).toBe(1);
      expect(savedSetup.monthlyOverrides).toEqual({
        "2027-04": { monthlyIncomeSen: 520000 },
        "2027-05": { fixedExpensesSen: 350000 },
      });

      // Click the 2027-04 chip to switch dropdown back to 2027-04, then clear 2027-04 via its "×" button
      const chip202704Btn = dom.container
        .querySelectorAll("button")
        .find((b) => b.textContent.includes("2027-04 · Custom"));
      expect(chip202704Btn).toBeDefined();
      await act(async () => {
        chip202704Btn!.click();
      });
      expect(monthSelect.value).toBe("2027-04");
      expect(incInput().value).toBe("5200.00");

      const remove202704Btn = dom.container
        .querySelectorAll("button")
        .find(
          (b) => b.getAttribute("aria-label") === "Clear adjustment for 2027-04",
        );
      expect(remove202704Btn).toBeDefined();
      await act(async () => {
        remove202704Btn!.click();
      });
      await act(async () => {
        form.dispatchEvent({ type: "submit", bubbles: true });
      });
      expect(savedSetup.monthlyOverrides).toEqual({
        "2027-05": { fixedExpensesSen: 350000 },
      });

      // Switch to 2027-05 via pill and click "Reset this month", then save -> undefined
      const chip202705Btn = dom.container
        .querySelectorAll("button")
        .find((b) => b.textContent.includes("2027-05 · Custom"));
      await act(async () => {
        chip202705Btn!.click();
      });
      const resetMonthBtn = dom.container
        .querySelectorAll("button")
        .find((b) => b.textContent === "Reset this month");
      expect(resetMonthBtn).toBeDefined();
      expect(resetMonthBtn!.disabled).toBe(false);
      await act(async () => {
        resetMonthBtn!.click();
      });
      await act(async () => {
        form.dispatchEvent({ type: "submit", bubbles: true });
      });
      expect(savedSetup.monthlyOverrides).toBeUndefined();

      await act(async () => {
        root.unmount();
      });
    } finally {
      dom.cleanup();
    }
  });

  it("OVERRIDES-03: runFixRedMonthAgent & ScheduleView resolve overridden months cleanly", async () => {
    const setupWithMayRoadTax: Setup = {
      ...SAMPLE_FIXTURE_SETUP,
      monthlyOverrides: {
        // Road tax + festive spike in 2027-05 leaves RM 200 headroom; a RM 500 cash purchase in May goes red,
        // while moving it to 2027-06 (untouched RM 1,500 net) succeeds cleanly.
        "2027-05": { fixedExpensesSen: 380000 },
        "2027-06": { safetyBufferSen: 50000 },
      },
    };
    const redPurchase = {
      name: "Tyres",
      amountSen: 50000,
      month: "2027-05" as const,
      method: "cash" as const,
    };

    const provider = createMockProvider({
      name: "mock-fix-override",
      responses: [
        {
          toolCalls: [
            {
              id: "call-1",
              name: "move_purchase",
              arguments: { newMonth: "2027-06" },
            },
          ],
        },
        {
          text: "Moving Tyres (RM 500.00) to 2027-06 leaves RM 1,000.00 net with no red months.",
        },
      ],
    });
    const routing: RoleRouting = {
      reader: { primary: provider, fallback: provider },
      agent: { primary: provider, fallback: provider },
      constraints: { primary: provider, fallback: provider },
      fees: { primary: provider, fallback: provider },
      drafter: { primary: provider, fallback: provider },
    };

    const fixRes = await runFixRedMonthAgent({
      setup: setupWithMayRoadTax,
      plans: SAMPLE_FIXTURE_PLANS,
      purchase: redPurchase,
      routing,
    });
    expect(fixRes.verifiedFixes.length).toBeGreaterThan(0);
    const verifiedSched = fixRes.verifiedFixes[0]!.schedule;
    // 2027-05 fixed expenses remain 380000, untouched 2027-06 has net 100000 after RM 500 cash
    expect(verifiedSched.months[5]?.fixedCostsSen).toBe(380000);
    expect(verifiedSched.months[6]?.netSen).toBe(100000);

    // ScheduleView computes June Room using June's overridden RM 500 buffer (100000 - 50000 = 50000)
    const schedHtml = renderToStaticMarkup(
      createElement(ScheduleView, {
        schedule: buildSchedule(setupWithMayRoadTax, SAMPLE_FIXTURE_PLANS, redPurchase),
        setup: setupWithMayRoadTax,
        bufferSen: setupWithMayRoadTax.bufferSen,
      }),
    );
    expect(schedHtml).toContain("Fits up to RM 1,000.00 extra cash");
  });

  it("OVERRIDES-04: localized Settings per-month adjustment strings render across en, ms, zh, ta", () => {
    for (const lang of ["en", "ms", "zh", "ta"] as const) {
      const tLang = createTranslator(lang);
      const html = renderToStaticMarkup(
        createElement(
          I18nProvider,
          { value: tLang },
          createElement(SetupForm, {
            setup: {
              ...SAMPLE_FIXTURE_SETUP,
              monthlyOverrides: { "2027-04": { monthlyIncomeSen: 500000 } },
            },
            onApply: () => {},
          }),
        ),
      );
      expect(html).toContain(tLang("setupForm.overridesToggle"));
      expect(html).toContain(tLang("setupForm.overridesModifiedCount", [1]));
    }
  });
});
