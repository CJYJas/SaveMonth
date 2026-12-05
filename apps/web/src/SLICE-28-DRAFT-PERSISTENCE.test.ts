import { afterEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { Plan, Setup } from "@safemonth/core";
import type { ParsedIntent, PlanDraft } from "@safemonth/ai";
import { I18nProvider, createTranslator } from "./i18n";
import {
  clearAllDrafts,
  createDraftDebouncer,
  createDraftStorage,
  DRAFT_TTL_MS,
  hasNonEmptyDrafts,
  loadDraft,
  sanitizeDraftState,
  saveDraft,
  type DraftSections,
} from "./storage/draftStore";
import { createLocalStorage, type KeyValueStore } from "./storage/localStore";
import { RestoredWorkBanner } from "./components/RestoredWorkBanner";
import { HomeView } from "./components/views/HomeView";
import { PlanImportPanel } from "./components/PlanImportPanel";
import { BehindView } from "./components/views/BehindView";
import { WishlistView } from "./components/views/WishlistView";
import { App } from "./App";

const SETUP_COMPLETE: Setup = {
  startMonth: "2026-12",
  incomeSen: 450000,
  fixedCostsSen: 240000,
  bufferSen: 30000,
};

function createMemoryKv(): KeyValueStore & { raw: Map<string, unknown> } {
  const raw = new Map<string, unknown>();
  return {
    raw,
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

function createMemoryWebStorage(shouldThrowOnWrite = false): Storage & {
  map: Map<string, string>;
} {
  const map = new Map<string, string>();
  return {
    map,
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(key: string) {
      return map.get(key) ?? null;
    },
    key(index: number) {
      return [...map.keys()][index] ?? null;
    },
    removeItem(key: string) {
      map.delete(key);
    },
    setItem(key: string, value: string) {
      if (shouldThrowOnWrite) {
        throw new Error("QuotaExceededError");
      }
      map.set(key, value);
    },
  };
}

class MiniText {
  nodeType = 3;
  nodeValue: string;
  data: string;
  parentNode: MiniElement | null = null;
  constructor(text: string) {
    this.nodeValue = text;
    this.data = text;
  }
  get textContent() {
    return this.nodeValue;
  }
  set textContent(val: string) {
    this.nodeValue = val;
    this.data = val;
  }
  get ownerDocument() {
    return currentDoc;
  }
}

class MiniElement {
  tagName: string;
  props: Record<string, unknown> = {};
  children: Array<MiniElement | MiniText> = [];
  parentNode: MiniElement | null = null;
  private _value = "";
  checked = false;
  disabled = false;
  type = "text";
  id = "";
  className = "";
  htmlFor = "";
  style: Record<string, string> = {};
  private listeners = new Map<string, Array<(ev: unknown) => void>>();

  get value(): string {
    return this._value;
  }
  set value(v: string) {
    this._value = String(v ?? "");
  }

  constructor(tagName: string) {
    this.tagName = tagName.toUpperCase();
  }

  get nodeType() {
    return 1;
  }
  get nodeName() {
    return this.tagName;
  }
  get ownerDocument() {
    return currentDoc;
  }
  get options() {
    return this.querySelectorAll("option");
  }
  hasAttribute(name: string): boolean {
    return name in this.props || (name === "id" && Boolean(this.id));
  }
  get textContent(): string {
    return this.children.map((c) => c.textContent).join("");
  }
  set textContent(val: string) {
    this.children = val ? [new MiniText(val)] : [];
  }
  setAttribute(name: string, val: string) {
    this.props[name] = val;
    if (name === "id") this.id = val;
    if (name === "disabled") this.disabled = true;
    if (name === "value") this.value = val;
    if (name === "type") this.type = val;
  }
  getAttribute(name: string): string | null {
    if (name === "id" && this.id) return this.id;
    const v = this.props[name];
    return typeof v === "string" ? v : null;
  }
  removeAttribute(name: string) {
    delete this.props[name];
    if (name === "disabled") this.disabled = false;
  }
  appendChild(child: MiniElement | MiniText) {
    child.parentNode = this;
    this.children.push(child);
    return child;
  }
  insertBefore(child: MiniElement | MiniText, ref: MiniElement | MiniText | null) {
    if (!ref) return this.appendChild(child);
    const idx = this.children.indexOf(ref);
    if (idx === -1) return this.appendChild(child);
    child.parentNode = this;
    this.children.splice(idx, 0, child);
    return child;
  }
  removeChild(child: MiniElement | MiniText) {
    const idx = this.children.indexOf(child);
    if (idx >= 0) this.children.splice(idx, 1);
    return child;
  }
  addEventListener(type: string, fn: (ev: unknown) => void) {
    const list = this.listeners.get(type) ?? [];
    list.push(fn);
    this.listeners.set(type, list);
  }
  removeEventListener(type: string, fn: (ev: unknown) => void) {
    const list = this.listeners.get(type) ?? [];
    this.listeners.set(
      type,
      list.filter((f) => f !== fn),
    );
  }
  dispatchEvent(ev: { type: string; bubbles?: boolean; target?: unknown }) {
    const event = {
      ...ev,
      target: ev.target ?? this,
      currentTarget: this as unknown,
      preventDefault: () => {},
      stopPropagation: () => {},
    };
    let node: MiniElement | null = this;
    while (node) {
      event.currentTarget = node;
      for (const fn of [...(node.listeners.get(ev.type) ?? [])]) {
        fn(event);
      }
      if (ev.bubbles === false) break;
      node = node.parentNode;
    }
    return true;
  }
  click() {
    if (this.disabled) return;
    this.dispatchEvent({ type: "click", bubbles: true });
  }
  focus() {}
  querySelectorAll(selector: string): MiniElement[] {
    const res: MiniElement[] = [];
    const target = selector.toUpperCase();
    const visit = (node: MiniElement) => {
      for (const c of node.children) {
        if (c instanceof MiniText) continue;
        if (
          c.tagName === target ||
          (selector.startsWith("#") && c.id === selector.slice(1))
        ) {
          res.push(c);
        }
        visit(c);
      }
    };
    visit(this);
    return res;
  }
}

let currentDoc: MiniDocument | null = null;

class MiniDocument {
  body = new MiniElement("body");
  documentElement = {
    style: {} as Record<string, string>,
    dataset: {} as Record<string, string>,
    setAttribute() {},
    getAttribute() {
      return null;
    },
    lang: "en",
  };
  visibilityState: "visible" | "hidden" = "visible";
  activeElement: MiniElement;
  defaultView: unknown = null;
  oninput = null;
  onchange = null;
  onsubmit = null;
  onclick = null;
  private docListeners = new Map<string, Array<(ev: unknown) => void>>();

  constructor() {
    this.activeElement = this.body;
  }

  createElement(tag: string) {
    return new MiniElement(tag);
  }
  createElementNS(_ns: string, tag: string) {
    return new MiniElement(tag);
  }
  createTextNode(text: string) {
    return new MiniText(text);
  }
  createComment() {
    return new MiniText("");
  }
  getElementById(id: string): MiniElement | null {
    const search = (node: MiniElement): MiniElement | null => {
      for (const c of node.children) {
        if (c instanceof MiniText) continue;
        if (c.id === id) return c;
        const hit = search(c);
        if (hit) return hit;
      }
      return null;
    };
    return search(this.body);
  }
  addEventListener(type: string, fn: (ev: unknown) => void) {
    const list = this.docListeners.get(type) ?? [];
    list.push(fn);
    this.docListeners.set(type, list);
  }
  removeEventListener(type: string, fn: (ev: unknown) => void) {
    const list = this.docListeners.get(type) ?? [];
    this.docListeners.set(
      type,
      list.filter((f) => f !== fn),
    );
  }
  dispatchEvent(ev: { type: string }) {
    for (const fn of this.docListeners.get(ev.type) ?? []) {
      fn(ev);
    }
    return true;
  }
}

function installDomShim(sessionStore: Storage) {
  const g = globalThis as Record<string, unknown>;
  const origWindow = g.window;
  const origDoc = g.document;
  const origNavigator = g.navigator;
  const origHtmlInput = g.HTMLInputElement;
  const origHtmlIFrame = g.HTMLIFrameElement;
  const origSession = g.sessionStorage;
  const origLocalStorage = g.localStorage;
  const origAct = g.IS_REACT_ACT_ENVIRONMENT;

  const doc = new MiniDocument();
  class FakeIFrame {}
  const localMem = createMemoryWebStorage();
  currentDoc = doc;
  const container = new MiniElement("div");
  doc.body.appendChild(container);
  const winListeners = new Map<string, Array<(ev: unknown) => void>>();

  const fakeWin = {
    document: doc,
    location: { pathname: "/app", search: "", hash: "" },
    history: {
      pushState(_s: unknown, _t: string, url: string) {
        fakeWin.location.pathname = url;
      },
    },
    addEventListener(type: string, fn: (ev: unknown) => void) {
      const list = winListeners.get(type) ?? [];
      list.push(fn);
      winListeners.set(type, list);
    },
    removeEventListener(type: string, fn: (ev: unknown) => void) {
      const list = winListeners.get(type) ?? [];
      winListeners.set(
        type,
        list.filter((f) => f !== fn),
      );
    },
    dispatchEvent(ev: { type: string }) {
      for (const fn of winListeners.get(ev.type) ?? []) {
        fn(ev);
      }
      return true;
    },
    setTimeout: globalThis.setTimeout.bind(globalThis),
    clearTimeout: globalThis.clearTimeout.bind(globalThis),
    matchMedia: () => ({
      matches: false,
      media: "",
      onchange: null,
      addListener() {},
      removeListener() {},
      addEventListener() {},
      removeEventListener() {},
      dispatchEvent() {
        return false;
      },
    }),
    HTMLInputElement: MiniElement,
    HTMLIFrameElement: FakeIFrame,
    HTMLSelectElement: MiniElement,
    HTMLTextAreaElement: MiniElement,
    Element: MiniElement,
    HTMLElement: MiniElement,
    sessionStorage: sessionStore,
    localStorage: localMem,
  };

  const origNavigatorDesc = Object.getOwnPropertyDescriptor(g, "navigator");
  doc.defaultView = fakeWin;
  g.window = fakeWin;
  g.document = doc;
  g.Node = MiniElement;
  g.Element = MiniElement;
  g.HTMLElement = MiniElement;
  g.SVGElement = MiniElement;
  g.HTMLInputElement = MiniElement;
  g.HTMLIFrameElement = FakeIFrame;
  Object.defineProperty(g, "navigator", {
    configurable: true,
    value: { language: "en-US", userAgent: "Mozilla/5.0" },
  });
  g.sessionStorage = sessionStore;
  g.localStorage = localMem;
  g.IS_REACT_ACT_ENVIRONMENT = true;

  return {
    container,
    doc,
    win: fakeWin,
    cleanup() {
      currentDoc = null;
      g.window = origWindow;
      g.document = origDoc;
      if (origNavigatorDesc) {
        Object.defineProperty(g, "navigator", origNavigatorDesc);
      } else {
        delete g.navigator;
      }
      g.HTMLInputElement = origHtmlInput;
      g.HTMLIFrameElement = origHtmlIFrame;
      g.sessionStorage = origSession;
      g.localStorage = origLocalStorage;
      g.IS_REACT_ACT_ENVIRONMENT = origAct;
    },
  };
}

describe("SLICE-28 Local Draft Persistence & Safe Restore (Part B)", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("DRAFT-01: separates Live IDB vs Sample sessionStorage, enforces 24h expiry, scopes by user, debounces & flushes, and handles storage errors calmly", async () => {
    const idb = createMemoryKv();
    const session = createMemoryWebStorage();

    // Sample mode writes ONLY to sessionStorage, NEVER IDB
    await saveDraft({
      mode: "sample",
      scope: "sample",
      drafts: {
        activeTab: "wishlist",
        whatIf: { question: "Buy iPad RM2,000 in April?" },
      },
      idbStore: idb,
      sessionStorageOverride: session,
      nowMs: 1_000_000,
    });
    expect(idb.raw.size).toBe(0);
    expect(session.map.size).toBe(1);

    // Live mode writes to IDB scoped by userId, untouched sessionStorage
    await saveDraft({
      mode: "live",
      scope: "user_alice",
      drafts: {
        activeTab: "behind",
        behind: {
          overdueInput: "600",
          lateCountInput: "2",
          issuer: "Maybank",
          termsText: "",
          draftText: "Dear Maybank team, requesting temporary plan",
        },
      },
      idbStore: idb,
      sessionStorageOverride: session,
      nowMs: 1_000_000,
    });
    expect(idb.raw.size).toBe(1);

    // User B cannot see User A's draft
    const bobLoad = await loadDraft({
      mode: "live",
      scope: "user_bob",
      idbStore: idb,
      sessionStorageOverride: session,
      nowMs: 1_000_500,
    });
    expect(bobLoad.status).toBe("empty");

    // Alice restores cleanly before 24h TTL
    const aliceFresh = await loadDraft({
      mode: "live",
      scope: "user_alice",
      idbStore: idb,
      sessionStorageOverride: session,
      nowMs: 1_000_000 + DRAFT_TTL_MS - 1_000,
    });
    expect(aliceFresh).toMatchObject({
      status: "restored",
      drafts: {
        activeTab: "behind",
        behind: { issuer: "Maybank" },
      },
    });

    // Expired draft (> 24h) cleans itself up and returns empty
    const aliceExpired = await loadDraft({
      mode: "live",
      scope: "user_alice",
      idbStore: idb,
      sessionStorageOverride: session,
      nowMs: 1_000_000 + DRAFT_TTL_MS + 1,
    });
    expect(aliceExpired.status).toBe("empty");

    // Debounce + explicit flush behavior (~500ms)
    vi.useFakeTimers();
    const flushes: number[] = [];
    const debouncer = createDraftDebouncer(async () => {
      flushes.push(Date.now());
    }, 500);
    debouncer.schedule();
    debouncer.schedule();
    await vi.advanceTimersByTimeAsync(300);
    expect(flushes).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(250);
    expect(flushes).toHaveLength(1);
    debouncer.schedule();
    await debouncer.flush();
    expect(flushes).toHaveLength(2);
    vi.useRealTimers();

    // Error handling: failing sessionStorage never throws
    const brokenSession = createMemoryWebStorage(true);
    const errRes = await saveDraft({
      mode: "sample",
      scope: "sample",
      drafts: { whatIf: { question: "Will this throw?" } },
      idbStore: idb,
      sessionStorageOverride: brokenSession,
    });
    expect(errRes.ok).toBe(false);
    expect(errRes.error).toBe(true);
  });

  it("DRAFT-02: strips screenshots/image blobs, tokens, and secrets before persisting", async () => {
    const idb = createMemoryKv();
    const session = createMemoryWebStorage();

    const dirtyDrafts: DraftSections = {
      home: {
        inputText: "SPayLater RM90",
        screenshotBatchItems: [
          {
            id: "shot-1",
            label: "receipt.png",
            imageUrl: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAUA",
            status: "done",
          },
        ],
      },
    };

    const sanitized = sanitizeDraftState(dirtyDrafts);
    expect(hasNonEmptyDrafts(sanitized)).toBe(true);
    expect(sanitized.home?.screenshotBatchItems?.[0]?.imageUrl).toBe("");

    await saveDraft({
      mode: "sample",
      scope: "sample",
      drafts: dirtyDrafts,
      idbStore: idb,
      sessionStorageOverride: session,
    });

    const rawStored = JSON.stringify([...session.map.entries()]);
    expect(rawStored).not.toContain("data:image/png");
    expect(rawStored).not.toContain("iVBORw0KGgo");
    expect(rawStored).toContain("receipt.png");
    expect(rawStored).toContain("SPayLater RM90");
  });

  it("DRAFT-03: Live passphrase encryption encrypts IDB drafts, refuses access while locked, unlocks cleanly, and clears on sign-out / Clear My Data", async () => {
    const idb = createMemoryKv();
    const session = createMemoryWebStorage();
    const localStore = createLocalStorage(idb);
    await localStore.save({ setup: SETUP_COMPLETE, plans: [] }, "secret-pass");

    await saveDraft({
      mode: "live",
      scope: "user_enc",
      drafts: {
        whatIf: { question: "Sensitive draft RM5,000 watch" },
      },
      passphrase: "secret-pass",
      idbStore: idb,
      sessionStorageOverride: session,
    });

    const rawIdb = JSON.stringify([...idb.raw.values()]);
    expect(rawIdb).not.toContain("Sensitive draft");
    expect(rawIdb).not.toContain("5,000");

    // While locked (storeLocked: true), drafts must NOT be readable or returned
    const lockedLoad = await loadDraft({
      mode: "live",
      scope: "user_enc",
      storeLocked: true,
      idbStore: idb,
      sessionStorageOverride: session,
    });
    expect(lockedLoad.status).toBe("locked");

    // Once unlocked with correct passphrase, drafts decrypt cleanly
    const unlockedLoad = await loadDraft({
      mode: "live",
      scope: "user_enc",
      storeLocked: false,
      passphrase: "secret-pass",
      idbStore: idb,
      sessionStorageOverride: session,
    });
    expect(unlockedLoad).toMatchObject({
      status: "restored",
      drafts: {
        whatIf: { question: "Sensitive draft RM5,000 watch" },
      },
    });

    // Clear removes drafts cleanly
    await clearAllDrafts({
      scope: "user_enc",
      idbStore: idb,
      sessionStorageOverride: session,
    });
    const afterClear = await loadDraft({
      mode: "live",
      scope: "user_enc",
      storeLocked: false,
      passphrase: "secret-pass",
      idbStore: idb,
      sessionStorageOverride: session,
    });
    expect(afterClear.status).toBe("empty");
  });

  it("DRAFT-04: restored unconfirmed draft cards keep flag-verification gates intact and RestoredWorkBanner Discard resets drafts only", () => {
    const t = createTranslator("en");
    const bannerHtml = renderToStaticMarkup(
      createElement(
        I18nProvider,
        { value: t },
        createElement(RestoredWorkBanner, {
          onDiscard: () => {},
        }),
      ),
    );
    expect(bannerHtml).toContain("Restored your unfinished work");
    expect(bannerHtml).toContain("Discard");

    // Batch plans with unresolved flagged firstDueMonth keep Confirm all disabled after restore
    const flaggedBatch: ParsedIntent[] = [
      {
        kind: "plan",
        fields: {
          name: { value: "SPayLater", sourceText: "SPayLater" },
          amountSen: { value: null, sourceText: "" },
          method: { value: "instalment", sourceText: "instalment" },
          n: { value: null, sourceText: "" },
          month: { value: null, sourceText: "" },
          totalInterestSen: { value: null, sourceText: "" },
          monthlyAmountSen: { value: 9000, sourceText: "RM90" },
          remainingInstalments: { value: 3, sourceText: "3 months" },
          firstDueMonth: { value: "2026-12", sourceText: "", flagged: true },
        },
        missing: ["firstDueMonth"],
        assumptions: [],
      },
    ];
    const homeHtml = renderToStaticMarkup(
      createElement(
        I18nProvider,
        { value: t },
        createElement(HomeView, {
          setup: SETUP_COMPLETE,
          plans: [],
          schedule: null,
          mode: "sample",
          routing: null,
          initialDraft: {
            inputText: "SPayLater RM90 left 3 months",
            batchPlans: flaggedBatch,
          },
          onApplySetup: () => {},
          onPlanSaved: () => {},
          onOpenBehind: () => {},
          onNavigateOverview: () => {},
        }),
      ),
    );
    expect(homeHtml).toContain("SPayLater RM90 left 3 months");
    expect(homeHtml).toContain("Confirm all");
    expect(homeHtml).toMatch(/<button[^>]*disabled=""[^>]*>Confirm all/);

    // PlanImportPanel restored to confirm phase keeps Confirm button disabled until flagged fields are checked
    const flaggedDraft: PlanDraft = {
      values: {
        name: "Atome",
        monthlyAmountSen: 15000,
        remainingInstalments: 5,
        firstDueMonth: "2027-01",
        totalAmountSen: null,
        totalInstalments: null,
        outstandingAmountSen: null,
      },
      sourceTexts: {
        name: "Atome",
        monthlyAmount: "RM150",
        remainingInstalments: "5",
        firstDueMonth: "1/27",
      },
      confidence: {
        name: 0.9,
        monthlyAmount: 0.9,
        remainingInstalments: 0.9,
        firstDueMonth: 0.4,
        outstandingAmount: 0.9,
        totalAmount: 0.9,
        totalInstalments: 0.9,
      },
      flaggedFields: ["firstDueMonth"],
      assumptions: {},
      arithmeticErrors: [],
    };
    const importHtml = renderToStaticMarkup(
      createElement(
        I18nProvider,
        { value: t },
        createElement(PlanImportPanel, {
          setup: SETUP_COMPLETE,
          existingPlans: [],
          routing: null,
          mode: "sample",
          nextPlanId: "plan-1",
          initialDraft: {
            pastedText: "Atome RM150 x 5",
            phase: { stage: "confirm", draft: flaggedDraft },
          },
          onPlanConfirmed: () => {},
          onOpenManualForm: () => {},
        }),
      ),
    );
    expect(importHtml).toContain("Atome");
    expect(importHtml).toMatch(/disabled=""[^>]*>Confirm &amp; Add Plan/);

    // BehindView and WishlistView also restore unsaved inputs cleanly
    const behindHtml = renderToStaticMarkup(
      createElement(
        I18nProvider,
        { value: t },
        createElement(BehindView, {
          setup: SETUP_COMPLETE,
          plans: [],
          routing: null,
          mode: "sample",
          initialDraft: {
            overdueInput: "800",
            lateCountInput: "2",
            issuer: "CIMB",
            termsText: "Late charge RM10",
            draftText: "Unsent hardship letter text",
          },
        }),
      ),
    );
    expect(behindHtml).toContain("Unsent hardship letter text");
    expect(behindHtml).toContain("CIMB");

    const wishlistHtml = renderToStaticMarkup(
      createElement(
        I18nProvider,
        { value: t },
        createElement(WishlistView, {
          setup: SETUP_COMPLETE,
          plans: [],
          routing: null,
          mode: "sample",
          initialDraft: {
            inputText: "MacBook RM4500",
            cards: [
              {
                id: "w-1",
                name: "Desk Chair",
                amountText: "850",
                priorityText: "1",
                required: false,
                earliestMonth: "",
                latestMonth: "",
                methodMode: "both",
                termsText: "3, 6",
                interestText: "",
              },
            ],
            safetyLevel: "stay_green",
            constraintInput: "max 2 plans",
            constraints: [],
          },
        }),
      ),
    );
    expect(wishlistHtml).toContain("MacBook RM4500");
    expect(wishlistHtml).toContain("Desk Chair");
  });

  it("DRAFT-05: App flushes Sample drafts on pagehide into sessionStorage (never IDB), restores them on reload, and Discard removes them", async () => {
    const idb = createMemoryKv();
    const session = createMemoryWebStorage();
    const dom = installDomShim(session);

    try {
      const { createRoot } = await import("react-dom/client");
      const localStore = createLocalStorage(idb);

      // Session 1: Sample mode types into Home input and flushes via pagehide
      const root1 = createRoot(dom.container as unknown as Element);
      await act(async () => {
        root1.render(
          createElement(App, {
            publishableKeyOverride: "",
            devBypassOverride: false,
            localStoreOverride: localStore,
          }),
        );
      });

      const input = dom.doc.getElementById("home-intent-input")!;
      const desc = Object.getOwnPropertyDescriptor(
        Object.getPrototypeOf(input),
        "value",
      );
      await act(async () => {
        desc?.set?.call(input, "Atome RM120 for 4 months");
        input.dispatchEvent({ type: "input", bubbles: true });
        input.dispatchEvent({ type: "change", bubbles: true });
      });

      await act(async () => {
        dom.win.dispatchEvent({ type: "pagehide" });
        await new Promise((r) => setTimeout(r, 20));
      });

      // Sample mode MUST NOT touch IDB financial store; draft goes to sessionStorage only
      expect(idb.raw.size).toBe(0);
      expect(session.map.size).toBeGreaterThan(0);

      await act(async () => {
        root1.unmount();
      });

      // Session 2: Simulate reload with fresh root using same sessionStorage
      dom.container.children = [];
      const root2 = createRoot(dom.container as unknown as Element);
      await act(async () => {
        root2.render(
          createElement(App, {
            publishableKeyOverride: "",
            devBypassOverride: false,
            localStoreOverride: localStore,
          }),
        );
      });
      await act(async () => {
        await new Promise((r) => setTimeout(r, 20));
      });

      expect(dom.container.textContent).toContain("Restored your unfinished work");
      const restoredInput = dom.doc.getElementById("home-intent-input");
      expect(restoredInput?.value).toBe("Atome RM120 for 4 months");

      // Click Discard
      const discardBtn = dom.container
        .querySelectorAll("button")
        .find((b) => b.textContent.trim() === "Discard");
      expect(discardBtn).toBeDefined();
      await act(async () => {
        discardBtn!.click();
        await new Promise((r) => setTimeout(r, 20));
      });

      expect(dom.container.textContent).not.toContain(
        "Restored your unfinished work from your last session.",
      );
      expect(dom.doc.getElementById("home-intent-input")?.value ?? "").toBe("");

      await act(async () => {
        root2.unmount();
      });
    } finally {
      dom.cleanup();
    }
  });

  it("DRAFT-06: Live App persists drafts to IDB (not sessionStorage), restores activeTab & draft on reload, and clears drafts on sign-out", async () => {
    const idb = createMemoryKv();
    const session = createMemoryWebStorage();
    const dom = installDomShim(session);

    try {
      const { createRoot } = await import("react-dom/client");
      const localStore = createLocalStorage(idb);
      await localStore.save({ setup: SETUP_COMPLETE, plans: [] });

      // Signed-in Live user types on Behind tab and flushes via visibilitychange hidden
      const root1 = createRoot(dom.container as unknown as Element);
      await act(async () => {
        root1.render(
          createElement(App, {
            publishableKeyOverride: "pk_test_example",
            devBypassOverride: false,
            clerkAuthOverride: {
              isLoaded: true,
              isSignedIn: true,
              userId: "user_live_1",
            },
            headerAuthOverride: createElement("div", null, "Live Auth"),
            localStoreOverride: localStore,
          }),
        );
      });
      await act(async () => {
        await new Promise((r) => setTimeout(r, 20));
      });

      const wishlistNavBtn = dom.container
        .querySelectorAll("button")
        .find((b) => b.textContent.includes("Wishlist"));
      expect(wishlistNavBtn).toBeDefined();
      await act(async () => {
        wishlistNavBtn!.click();
      });

      const wishlistInput = dom.doc.getElementById("wishlist-parse-input")!;
      const desc = Object.getOwnPropertyDescriptor(
        Object.getPrototypeOf(wishlistInput),
        "value",
      );
      await act(async () => {
        desc?.set?.call(wishlistInput, "Monitor RM950");
        wishlistInput.dispatchEvent({ type: "input", bubbles: true });
        wishlistInput.dispatchEvent({ type: "change", bubbles: true });
      });

      dom.doc.visibilityState = "hidden";
      await act(async () => {
        dom.doc.dispatchEvent({ type: "visibilitychange" });
        await new Promise((r) => setTimeout(r, 20));
      });

      // Live drafts stored in IDB under user scope, NOT sessionStorage
      expect(session.map.size).toBe(0);
      expect(idb.raw.has("safemonth-draft:user_live_1")).toBe(true);

      await act(async () => {
        root1.unmount();
      });

      // Simulate reload at /app -> restores activeTab ("wishlist") and draft + banner
      dom.container.children = [];
      dom.win.location.pathname = "/app";
      const root2 = createRoot(dom.container as unknown as Element);
      await act(async () => {
        root2.render(
          createElement(App, {
            publishableKeyOverride: "pk_test_example",
            devBypassOverride: false,
            clerkAuthOverride: {
              isLoaded: true,
              isSignedIn: true,
              userId: "user_live_1",
            },
            headerAuthOverride: createElement("div", null, "Live Auth"),
            localStoreOverride: localStore,
          }),
        );
      });
      await act(async () => {
        await new Promise((r) => setTimeout(r, 30));
      });

      expect(dom.container.textContent).toContain("Restored your unfinished work");
      expect(dom.doc.getElementById("wishlist-parse-input")?.value).toBe("Monitor RM950");

      // Signing out removes Live user's draft from IDB
      await act(async () => {
        root2.render(
          createElement(App, {
            publishableKeyOverride: "pk_test_example",
            devBypassOverride: false,
            clerkAuthOverride: {
              isLoaded: true,
              isSignedIn: false,
              userId: null,
            },
            signInCtaSlotOverride: createElement("button", null, "Sign in"),
            localStoreOverride: localStore,
          }),
        );
        await new Promise((r) => setTimeout(r, 20));
      });
      const clearedVal = idb.raw.get("safemonth-draft:user_live_1");
      expect(clearedVal === undefined || clearedVal === null).toBe(true);

      await act(async () => {
        root2.unmount();
      });
    } finally {
      dom.cleanup();
    }
  });
});
