import { act, createElement, useState } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  buildSchedule,
  optimiseWishlist,
  type Plan,
  PlanSchema,
} from "@safemonth/core";
import { canPersistToDevice } from "./auth/AuthControls";
import { WishlistView } from "./components/views/WishlistView";
import type { CommitPlansResult } from "./fixApply";
import { createTranslator, I18nProvider } from "./i18n";
import {
  SAMPLE_FIXTURE_PLANS,
  SAMPLE_FIXTURE_SETUP,
  SAMPLE_WISHLIST_ITEMS,
  SAMPLE_WISHLIST_PRECOMPUTED,
} from "./sample/sampleFlow";
import { createLocalStorage, type KeyValueStore } from "./storage/localStore";
import { buildPlansFromScheduledWishlist } from "./wishlistRealize";

/**
 * Minimal Node DOM shim so React 19 `createRoot` + `act` can mount real
 * WishlistView components and dispatch real `.click()` events without extra deps.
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
    location: { pathname: "/app/wishlist", href: "http://localhost/app/wishlist" },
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

describe("SLICE-25 Realizing Scheduled Wishlist Items to Active Plans", () => {
  it("REALIZE-01: buildPlansFromScheduledWishlist converts cash, uniform instalments, and uneven remainder instalments cleanly", () => {
    const nameById = new Map(SAMPLE_WISHLIST_ITEMS.map((it) => [it.id, it.name]));
    const built = buildPlansFromScheduledWishlist(
      SAMPLE_FIXTURE_SETUP,
      SAMPLE_FIXTURE_PLANS,
      SAMPLE_WISHLIST_PRECOMPUTED,
      nameById,
    );

    expect(built.ok).toBe(true);
    if (!built.ok) return;

    expect(built.realizedCount).toBe(3);
    expect(built.realizedItemIds).toEqual(["wish-1", "wish-2", "wish-3"]);
    for (const plan of built.addedPlans) {
      expect(PlanSchema.safeParse(plan).success).toBe(true);
      expect(plan.id).toMatch(/^plan-\d+$/);
    }

    // Overview baseline computed from committed plans matches solver preview per month.
    const nextOverview = buildSchedule(SAMPLE_FIXTURE_SETUP, built.nextPlans);
    for (let i = 0; i < 12; i += 1) {
      expect(nextOverview.months[i]?.outflowSen).toBe(
        SAMPLE_WISHLIST_PRECOMPUTED.schedule.months[i]?.outflowSen,
      );
      expect(nextOverview.months[i]?.netSen).toBe(
        SAMPLE_WISHLIST_PRECOMPUTED.schedule.months[i]?.netSen,
      );
      expect(nextOverview.months[i]?.status).toBe(
        SAMPLE_WISHLIST_PRECOMPUTED.schedule.months[i]?.status,
      );
    }

    // Empty scheduled list fails safely.
    const emptyRes = buildPlansFromScheduledWishlist(
      SAMPLE_FIXTURE_SETUP,
      SAMPLE_FIXTURE_PLANS,
      { ...SAMPLE_WISHLIST_PRECOMPUTED, scheduled: [] },
      nameById,
    );
    expect(emptyRes).toEqual({ ok: false, errorCode: "nothing_scheduled" });
  });

  it("REALIZE-02: Plan Wishlist preview stays non-destructive and button is disabled when 0 items placed", async () => {
    const dom = installDomShim();
    let commitCalls = 0;
    try {
      const t = createTranslator("en");
      const root = createRoot(dom.container as unknown as Element);

      await act(async () => {
        root.render(
          createElement(
            I18nProvider,
            { value: t },
            createElement(WishlistView, {
              setup: SAMPLE_FIXTURE_SETUP,
              plans: SAMPLE_FIXTURE_PLANS,
              routing: null,
              mode: "sample",
              language: "en",
              initialItems: SAMPLE_WISHLIST_ITEMS,
              onCommitPlans: (): CommitPlansResult => {
                commitCalls += 1;
                return { ok: true };
              },
              t,
            }),
          ),
        );
      });

      const planBtn = dom.container
        .querySelectorAll("button")
        .find((b) => b.textContent.includes("Plan Wishlist"));
      expect(planBtn).toBeDefined();

      await act(async () => {
        planBtn!.click();
      });

      expect(commitCalls).toBe(0);
      expect(dom.container.textContent).toContain("Preview, nothing saved");
      const addBtn = dom.container
        .querySelectorAll("button")
        .find((b) => b.textContent.includes("Add Scheduled Items to Plans"));
      expect(addBtn).toBeDefined();
      expect(addBtn!.disabled).toBe(false);

      await act(async () => {
        root.unmount();
      });
    } finally {
      dom.cleanup();
    }

    // 0-placed result disables the button
    const t = createTranslator("en");
    const impossible = optimiseWishlist(
      SAMPLE_FIXTURE_SETUP,
      SAMPLE_FIXTURE_PLANS,
      [
        {
          id: "wish-big",
          name: "Car Deposit",
          amountSen: 5000000,
          required: true,
          fixedMonth: "2027-01",
          allowedMethods: ["cash"],
        },
      ],
      { safetyLevel: "stay_green" },
    );
    if (impossible.status === "error") throw new Error("unexpected error");
    const html = renderToStaticMarkup(
      createElement(WishlistView, {
        setup: SAMPLE_FIXTURE_SETUP,
        plans: SAMPLE_FIXTURE_PLANS,
        routing: null,
        mode: "sample",
        language: "en",
        initialItems: [
          {
            id: "wish-big",
            name: "Car Deposit",
            amountSen: 5000000,
            required: true,
            fixedMonth: "2027-01",
            allowedMethods: ["cash"],
          },
        ],
        initialResult: impossible,
        t,
      }),
    );
    expect(html).toContain("Add Scheduled Items to Plans");
    expect(html).toMatch(/disabled=""[^>]*>Add Scheduled Items to Plans/);
  });

  it("REALIZE-03: clicking Add Scheduled Items to Plans commits plans, removes realized wishlist items, guards double-clicks, and updates Overview", async () => {
    const dom = installDomShim();
    try {
      const t = createTranslator("en");
      let resolveCommit: ((res: CommitPlansResult) => void) | null = null;
      let commitCount = 0;
      let latestPlans: Plan[] = [...SAMPLE_FIXTURE_PLANS];

      function Harness() {
        const [plans, setPlans] = useState<Plan[]>(SAMPLE_FIXTURE_PLANS);
        return createElement(
          I18nProvider,
          { value: t },
          createElement(WishlistView, {
            setup: SAMPLE_FIXTURE_SETUP,
            plans,
            routing: null,
            mode: "sample",
            language: "en",
            initialItems: SAMPLE_WISHLIST_ITEMS,
            initialResult: SAMPLE_WISHLIST_PRECOMPUTED,
            onCommitPlans: (nextPlans: Plan[]) => {
              commitCount += 1;
              return new Promise<CommitPlansResult>((resolve) => {
                resolveCommit = (res) => {
                  if (res.ok) {
                    latestPlans = nextPlans;
                    setPlans(nextPlans);
                  }
                  resolve(res);
                };
              });
            },
            t,
          }),
        );
      }

      const root = createRoot(dom.container as unknown as Element);
      await act(async () => {
        root.render(createElement(Harness));
      });

      const addBtn = dom.container
        .querySelectorAll("button")
        .find((b) => b.textContent.includes("Add Scheduled Items to Plans"));
      expect(addBtn).toBeDefined();

      // Simulate rapid double click while commit is in flight.
      await act(async () => {
        addBtn!.click();
        addBtn!.click();
      });

      expect(commitCount).toBe(1);
      expect(dom.container.textContent).toContain("Adding to plans…");

      await act(async () => {
        resolveCommit?.({ ok: true });
      });

      // Only the 1 skipped item ("Camera") stays in the editable wishlist list.
      expect(dom.container.textContent).toContain("Items (1/5)");
      expect(dom.container.textContent).toContain("Camera");
      // Planned timeline preserves item titles even after cards were removed.
      expect(dom.container.textContent).toContain("Laptop");
      expect(dom.container.textContent).toContain("Phone");
      expect(dom.container.textContent).toContain("Trip");

      // Button switches to Added to Plans (disabled) and shows confirmation banner.
      const savedBtn = dom.container
        .querySelectorAll("button")
        .find((b) => b.textContent.includes("Added to Plans"));
      expect(savedBtn).toBeDefined();
      expect(savedBtn!.disabled).toBe(true);
      expect(dom.container.textContent).toContain(
        "Added 3 wishlist items to your active plans — Overview updated.",
      );
      expect(dom.container.textContent).not.toContain("Preview, nothing saved");

      // Verify committed plans include Laptop, Phone, Trip and match overview cashflow.
      expect(latestPlans.length).toBeGreaterThan(SAMPLE_FIXTURE_PLANS.length);
      expect(latestPlans.some((p) => p.name === "Laptop")).toBe(true);
      expect(latestPlans.some((p) => p.name === "Phone")).toBe(true);
      expect(latestPlans.some((p) => p.name === "Trip")).toBe(true);

      await act(async () => {
        root.unmount();
      });
    } finally {
      dom.cleanup();
    }
  });

  it("REALIZE-04: respects Sample in-memory mode vs signed-in Live IndexedDB vs signed-out Live sign-in prompt", async () => {
    const dom = installDomShim();
    try {
      const t = createTranslator("en");
      const backing = new Map<string, unknown>();
      const rawStore: KeyValueStore = {
        get: async (key) => backing.get(key),
        set: async (key, value) => {
          backing.set(key, value);
        },
        clear: async () => {
          backing.clear();
        },
      };
      const localStore = createLocalStorage(rawStore);
      let saveCalls = 0;
      const trackingStore = {
        ...localStore,
        save: async (
          data: Parameters<typeof localStore.save>[0],
          passphrase?: string,
        ) => {
          saveCalls += 1;
          return localStore.save(data, passphrase);
        },
      };

      // 1) Sample mode: updates React plans in memory, 0 IndexedDB saves.
      let samplePlansAfter: Plan[] = [];
      function SampleHarness() {
        const [plans, setPlans] = useState<Plan[]>(SAMPLE_FIXTURE_PLANS);
        samplePlansAfter = plans;
        return createElement(
          I18nProvider,
          { value: t },
          createElement(WishlistView, {
            setup: SAMPLE_FIXTURE_SETUP,
            plans,
            routing: null,
            mode: "sample",
            language: "en",
            initialItems: SAMPLE_WISHLIST_ITEMS,
            initialResult: SAMPLE_WISHLIST_PRECOMPUTED,
            onCommitPlans: async (nextPlans): Promise<CommitPlansResult> => {
              if (
                canPersistToDevice({
                  mode: "sample",
                  clerkSignedIn: false,
                  devBypassAuth: false,
                })
              ) {
                await trackingStore.save({
                  setup: SAMPLE_FIXTURE_SETUP,
                  plans: nextPlans,
                });
              }
              setPlans(nextPlans);
              return { ok: true };
            },
            t,
          }),
        );
      }

      const root = createRoot(dom.container as unknown as Element);
      await act(async () => {
        root.render(createElement(SampleHarness));
      });
      await act(async () => {
        dom.container
          .querySelectorAll("button")
          .find((b) => b.textContent.includes("Add Scheduled Items to Plans"))!
          .click();
      });
      expect(saveCalls).toBe(0);
      expect(samplePlansAfter.length).toBeGreaterThan(SAMPLE_FIXTURE_PLANS.length);

      // 2) Signed-out Live mode: blocks persistence and keeps items intact.
      function SignedOutLiveHarness() {
        const [plans, setPlans] = useState<Plan[]>(SAMPLE_FIXTURE_PLANS);
        return createElement(
          I18nProvider,
          { value: t },
          createElement(WishlistView, {
            setup: SAMPLE_FIXTURE_SETUP,
            plans,
            routing: null,
            mode: "live",
            language: "en",
            initialItems: SAMPLE_WISHLIST_ITEMS,
            initialResult: SAMPLE_WISHLIST_PRECOMPUTED,
            onCommitPlans: (): CommitPlansResult => {
              const allowed = canPersistToDevice({
                mode: "live",
                clerkSignedIn: false,
                devBypassAuth: false,
              });
              if (!allowed) return { ok: false, reason: "sign_in_required" };
              setPlans(plans);
              return { ok: true };
            },
            t,
          }),
        );
      }

      await act(async () => {
        root.render(createElement(SignedOutLiveHarness));
      });
      await act(async () => {
        dom.container
          .querySelectorAll("button")
          .find((b) => b.textContent.includes("Add Scheduled Items to Plans"))!
          .click();
      });
      expect(saveCalls).toBe(0);
      expect(dom.container.textContent).toContain(
        "Sign in to save wishlist items to your device plans. Nothing was added.",
      );
      expect(dom.container.textContent).toContain("Items (4/5)");

      // 3) Signed-in Live mode: writes to IndexedDB/localStore once.
      function SignedInLiveHarness() {
        const [plans, setPlans] = useState<Plan[]>(SAMPLE_FIXTURE_PLANS);
        return createElement(
          I18nProvider,
          { value: t },
          createElement(WishlistView, {
            setup: SAMPLE_FIXTURE_SETUP,
            plans,
            routing: null,
            mode: "live",
            language: "en",
            initialItems: SAMPLE_WISHLIST_ITEMS,
            initialResult: SAMPLE_WISHLIST_PRECOMPUTED,
            onCommitPlans: async (nextPlans): Promise<CommitPlansResult> => {
              const allowed = canPersistToDevice({
                mode: "live",
                clerkSignedIn: true,
                devBypassAuth: false,
              });
              if (!allowed) return { ok: false, reason: "sign_in_required" };
              await trackingStore.save({
                setup: SAMPLE_FIXTURE_SETUP,
                plans: nextPlans,
              });
              setPlans(nextPlans);
              return { ok: true };
            },
            t,
          }),
        );
      }

      await act(async () => {
        root.render(createElement(SignedInLiveHarness));
      });
      await act(async () => {
        dom.container
          .querySelectorAll("button")
          .find((b) => b.textContent.includes("Add Scheduled Items to Plans"))!
          .click();
      });
      expect(saveCalls).toBe(1);
      const loaded = await localStore.load();
      expect(loaded.status).toBe("ready");
      if (loaded.status === "ready") {
        expect(loaded.data.plans.some((p) => p.name === "Laptop")).toBe(true);
        expect(loaded.data.plans.some((p) => p.name === "Trip")).toBe(true);
      }

      await act(async () => {
        root.unmount();
      });
    } finally {
      dom.cleanup();
    }
  });

  it("REALIZE-05: localized realization controls render across en, ms, zh, and ta without 'optimal'", () => {
    for (const lang of ["en", "ms", "zh", "ta"] as const) {
      const tLang = createTranslator(lang);
      const html = renderToStaticMarkup(
        createElement(WishlistView, {
          setup: SAMPLE_FIXTURE_SETUP,
          plans: SAMPLE_FIXTURE_PLANS,
          routing: null,
          mode: "sample",
          language: lang,
          initialItems: SAMPLE_WISHLIST_ITEMS,
          initialResult: SAMPLE_WISHLIST_PRECOMPUTED,
          t: tLang,
        }),
      );
      expect(html).toContain(tLang("wishlist.addScheduledToPlansBtn"));
      expect(html.toLowerCase()).not.toContain("optimal");
      expect(tLang("wishlist.addedToPlansBanner", [3])).toContain("3");
    }
  });
});
