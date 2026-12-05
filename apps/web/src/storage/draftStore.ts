import type { Constraint } from "@safemonth/core";
import type {
  BatchScreenshotItem,
  ParsedIntent,
  PlanDraft,
  ReaderQuestion,
  ReaderSession,
} from "@safemonth/ai";
import type { AppMode } from "../auth/AuthControls";
import type { WishlistDraftCard } from "../components/views/WishlistView";
import { decryptJson, encryptJson, type EncryptedEnvelope } from "./crypto";
import { createIdbStore, type KeyValueStore } from "./localStore";

/** Draft retention horizon: 24 hours in milliseconds. */
export const DRAFT_TTL_MS = 24 * 60 * 60 * 1000;
const DRAFT_KEY_PREFIX = "safemonth-draft:";

export type DraftAppTab =
  | "home"
  | "overview"
  | "plans"
  | "advisor"
  | "wishlist"
  | "behind"
  | "settings";

export interface HomeDraftState {
  inputText?: string;
  intent?: ParsedIntent | null;
  batchPlans?: ParsedIntent[];
  batchTruncatedCount?: number;
  screenshotBatchItems?: BatchScreenshotItem[];
  screenshotTruncatedCount?: number;
  separatedPurchaseNotice?: string | null;
  customChipAnswer?: string;
}

export type PlanImportDraftPhase =
  | { stage: "question"; question: ReaderQuestion; session: ReaderSession }
  | { stage: "confirm"; draft: PlanDraft };

export interface PlanImportDraftState {
  pastedText?: string;
  answerText?: string;
  phase?: PlanImportDraftPhase;
}

export interface WhatIfDraftState {
  question?: string;
}

export interface SolverDraftState {
  purchaseName?: string;
  purchaseAmount?: string;
  interest3?: string;
  interest6?: string;
  interest12?: string;
  constraintInput?: string;
  constraints?: Constraint[];
  notUnderstood?: string[];
}

export interface WishlistDraftState {
  inputText?: string;
  cards?: WishlistDraftCard[];
  safetyLevel?: "no_red" | "stay_green";
  constraintInput?: string;
  constraints?: Constraint[];
}

export interface BehindDraftState {
  overdueInput?: string;
  lateCountInput?: string;
  issuer?: string;
  termsText?: string;
  draftText?: string;
}

export interface DraftSections {
  activeTab?: DraftAppTab;
  home?: HomeDraftState;
  planImport?: PlanImportDraftState;
  whatIf?: WhatIfDraftState;
  solver?: SolverDraftState;
  wishlist?: WishlistDraftState;
  behind?: BehindDraftState;
}

interface StoredDraftEnvelope {
  version: 1;
  encrypted: false;
  scope: string;
  savedAtMs: number;
  payload: DraftSections;
}

interface StoredEncryptedDraftEnvelope {
  version: 1;
  encrypted: true;
  scope: string;
  savedAtMs: number;
  envelope: EncryptedEnvelope;
}

export interface SaveDraftParams {
  mode: AppMode;
  scope: string;
  drafts: DraftSections;
  passphrase?: string | null | undefined;
  idbStore?: KeyValueStore | undefined;
  sessionStorageOverride?: Storage | undefined;
  nowMs?: number | undefined;
}

export interface SaveDraftResult {
  ok: boolean;
  error?: boolean;
  cleared?: boolean;
}

export interface LoadDraftParams {
  mode: AppMode;
  scope: string;
  storeLocked?: boolean | undefined;
  passphrase?: string | null | undefined;
  idbStore?: KeyValueStore | undefined;
  sessionStorageOverride?: Storage | undefined;
  nowMs?: number | undefined;
}

export type LoadDraftResult =
  | { status: "empty" }
  | { status: "locked" }
  | { status: "restored"; drafts: DraftSections; savedAtMs: number }
  | { status: "error"; reason: string };

const SECRET_OR_IMAGE_RE =
  /^(?:data:image\/|blob:|Bearer\s+|sk_(?:live|test)_|pk_(?:live|test)_)/i;

function scrubString(value: unknown): string {
  if (typeof value !== "string") return "";
  if (SECRET_OR_IMAGE_RE.test(value.trim())) return "";
  return value;
}

function sanitizeScreenshotItem(item: BatchScreenshotItem): BatchScreenshotItem {
  const safeStatus =
    item.status === "reading" ? "failed" : item.status;
  return {
    id: item.id,
    label: scrubString(item.label),
    imageUrl: "",
    status: safeStatus,
    ...(item.draft ? { draft: item.draft } : {}),
    ...(item.question ? { question: item.question } : {}),
    ...(item.session ? { session: item.session } : {}),
    ...(item.errorReason ? { errorReason: item.errorReason } : {}),
    ...(item.errorCode ? { errorCode: item.errorCode } : {}),
    ...(item.duplicateOf ? { duplicateOf: item.duplicateOf } : {}),
  };
}

function sanitizePlanImport(raw?: PlanImportDraftState): PlanImportDraftState | undefined {
  if (!raw) return undefined;
  const pastedText = scrubString(raw.pastedText);
  const answerText = scrubString(raw.answerText);
  let phase: PlanImportDraftPhase | undefined;
  if (raw.phase?.stage === "question") {
    phase = {
      stage: "question",
      question: raw.phase.question,
      session: raw.phase.session,
    };
  } else if (raw.phase?.stage === "confirm") {
    phase = {
      stage: "confirm",
      draft: raw.phase.draft,
    };
  }
  if (!pastedText.trim() && !answerText.trim() && !phase) {
    return undefined;
  }
  return {
    ...(pastedText ? { pastedText } : {}),
    ...(answerText ? { answerText } : {}),
    ...(phase ? { phase } : {}),
  };
}

function sanitizeHome(raw?: HomeDraftState): HomeDraftState | undefined {
  if (!raw) return undefined;
  const inputText = scrubString(raw.inputText);
  const customChipAnswer = scrubString(raw.customChipAnswer);
  const intent = raw.intent ?? null;
  const batchPlans = Array.isArray(raw.batchPlans) ? raw.batchPlans : [];
  const screenshotBatchItems = Array.isArray(raw.screenshotBatchItems)
    ? raw.screenshotBatchItems.map(sanitizeScreenshotItem)
    : [];
  const separatedPurchaseNotice = raw.separatedPurchaseNotice
    ? scrubString(raw.separatedPurchaseNotice)
    : null;

  const hasContent =
    Boolean(inputText.trim()) ||
    Boolean(customChipAnswer.trim()) ||
    intent !== null ||
    batchPlans.length > 0 ||
    screenshotBatchItems.length > 0 ||
    Boolean(separatedPurchaseNotice);
  if (!hasContent) return undefined;

  return {
    ...(inputText ? { inputText } : {}),
    ...(intent ? { intent } : {}),
    ...(batchPlans.length > 0 ? { batchPlans } : {}),
    ...(raw.batchTruncatedCount ? { batchTruncatedCount: raw.batchTruncatedCount } : {}),
    ...(screenshotBatchItems.length > 0 ? { screenshotBatchItems } : {}),
    ...(raw.screenshotTruncatedCount
      ? { screenshotTruncatedCount: raw.screenshotTruncatedCount }
      : {}),
    ...(separatedPurchaseNotice ? { separatedPurchaseNotice } : {}),
    ...(customChipAnswer ? { customChipAnswer } : {}),
  };
}

function sanitizeWhatIf(raw?: WhatIfDraftState): WhatIfDraftState | undefined {
  if (!raw) return undefined;
  const question = scrubString(raw.question);
  if (!question.trim()) return undefined;
  return { question };
}

function sanitizeSolver(raw?: SolverDraftState): SolverDraftState | undefined {
  if (!raw) return undefined;
  const purchaseName = scrubString(raw.purchaseName);
  const purchaseAmount = scrubString(raw.purchaseAmount);
  const interest3 = scrubString(raw.interest3);
  const interest6 = scrubString(raw.interest6);
  const interest12 = scrubString(raw.interest12);
  const constraintInput = scrubString(raw.constraintInput);
  const constraints = Array.isArray(raw.constraints) ? raw.constraints : [];
  const notUnderstood = Array.isArray(raw.notUnderstood)
    ? raw.notUnderstood.map(scrubString).filter(Boolean)
    : [];

  const isDefault =
    (purchaseName === "" || purchaseName === "Laptop") &&
    (purchaseAmount === "" || purchaseAmount === "RM3,000") &&
    !interest3.trim() &&
    !interest6.trim() &&
    !interest12.trim() &&
    !constraintInput.trim() &&
    constraints.length === 0 &&
    notUnderstood.length === 0;
  if (isDefault) return undefined;

  return {
    ...(purchaseName ? { purchaseName } : {}),
    ...(purchaseAmount ? { purchaseAmount } : {}),
    ...(interest3 ? { interest3 } : {}),
    ...(interest6 ? { interest6 } : {}),
    ...(interest12 ? { interest12 } : {}),
    ...(constraintInput ? { constraintInput } : {}),
    ...(constraints.length > 0 ? { constraints } : {}),
    ...(notUnderstood.length > 0 ? { notUnderstood } : {}),
  };
}

function sanitizeWishlist(raw?: WishlistDraftState): WishlistDraftState | undefined {
  if (!raw) return undefined;
  const inputText = scrubString(raw.inputText);
  const constraintInput = scrubString(raw.constraintInput);
  const cards = Array.isArray(raw.cards) ? raw.cards : [];
  const constraints = Array.isArray(raw.constraints) ? raw.constraints : [];
  const safetyLevel =
    raw.safetyLevel === "stay_green" ? "stay_green" : "no_red";

  const isEmpty =
    !inputText.trim() &&
    !constraintInput.trim() &&
    cards.length === 0 &&
    constraints.length === 0 &&
    safetyLevel === "no_red";
  if (isEmpty) return undefined;

  return {
    ...(inputText ? { inputText } : {}),
    ...(cards.length > 0 ? { cards } : {}),
    ...(safetyLevel !== "no_red" ? { safetyLevel } : {}),
    ...(constraintInput ? { constraintInput } : {}),
    ...(constraints.length > 0 ? { constraints } : {}),
  };
}

function sanitizeBehind(raw?: BehindDraftState): BehindDraftState | undefined {
  if (!raw) return undefined;
  const overdueInput = scrubString(raw.overdueInput);
  const lateCountInput = scrubString(raw.lateCountInput);
  const issuer = scrubString(raw.issuer);
  const termsText = scrubString(raw.termsText);
  const draftText = scrubString(raw.draftText);
  if (
    !overdueInput.trim() &&
    !lateCountInput.trim() &&
    !issuer.trim() &&
    !termsText.trim() &&
    !draftText.trim()
  ) {
    return undefined;
  }
  return {
    ...(overdueInput ? { overdueInput } : {}),
    ...(lateCountInput ? { lateCountInput } : {}),
    ...(issuer ? { issuer } : {}),
    ...(termsText ? { termsText } : {}),
    ...(draftText ? { draftText } : {}),
  };
}

/** Strips screenshots/image blobs, auth tokens, raw LLM payloads, and empty sections. */
export function sanitizeDraftState(raw: DraftSections): DraftSections {
  const home = sanitizeHome(raw.home);
  const planImport = sanitizePlanImport(raw.planImport);
  const whatIf = sanitizeWhatIf(raw.whatIf);
  const solver = sanitizeSolver(raw.solver);
  const wishlist = sanitizeWishlist(raw.wishlist);
  const behind = sanitizeBehind(raw.behind);

  const sanitized: DraftSections = {
    ...(home ? { home } : {}),
    ...(planImport ? { planImport } : {}),
    ...(whatIf ? { whatIf } : {}),
    ...(solver ? { solver } : {}),
    ...(wishlist ? { wishlist } : {}),
    ...(behind ? { behind } : {}),
  };

  if (raw.activeTab && hasNonEmptyDrafts(sanitized)) {
    sanitized.activeTab = raw.activeTab;
  }
  return sanitized;
}

export function hasNonEmptyDrafts(drafts: DraftSections): boolean {
  return Boolean(
    drafts.home ||
      drafts.planImport ||
      drafts.whatIf ||
      drafts.solver ||
      drafts.wishlist ||
      drafts.behind,
  );
}

function resolveSessionStorage(override?: Storage): Storage | null {
  if (override) return override;
  if (typeof window !== "undefined" && window.sessionStorage) {
    return window.sessionStorage;
  }
  if (typeof globalThis !== "undefined" && "sessionStorage" in globalThis) {
    return (globalThis as { sessionStorage?: Storage }).sessionStorage ?? null;
  }
  return null;
}

function resolveIdbStore(override?: KeyValueStore): KeyValueStore | null {
  if (override) return override;
  if (typeof indexedDB !== "undefined") {
    return createIdbStore();
  }
  return null;
}

function draftKey(scope: string): string {
  return `${DRAFT_KEY_PREFIX}${scope}`;
}

async function deleteIdbDraft(store: KeyValueStore, key: string): Promise<void> {
  if (store.remove) {
    await store.remove(key);
    return;
  }
  await store.set(key, null);
}

function isObjectRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

export async function saveDraft(
  params: SaveDraftParams,
): Promise<SaveDraftResult> {
  const {
    mode,
    scope,
    drafts,
    passphrase,
    idbStore,
    sessionStorageOverride,
    nowMs = Date.now(),
  } = params;
  const key = draftKey(scope);
  const sanitized = sanitizeDraftState(drafts);

  try {
    if (mode === "sample") {
      const ss = resolveSessionStorage(sessionStorageOverride);
      if (!ss) return { ok: true };
      if (!hasNonEmptyDrafts(sanitized)) {
        ss.removeItem(key);
        return { ok: true, cleared: true };
      }
      const envelope: StoredDraftEnvelope = {
        version: 1,
        encrypted: false,
        scope,
        savedAtMs: nowMs,
        payload: sanitized,
      };
      ss.setItem(key, JSON.stringify(envelope));
      return { ok: true };
    }

    const kv = resolveIdbStore(idbStore);
    if (!kv) return { ok: true };
    if (!hasNonEmptyDrafts(sanitized)) {
      await deleteIdbDraft(kv, key);
      return { ok: true, cleared: true };
    }
    if (passphrase) {
      const enc = await encryptJson(JSON.stringify(sanitized), passphrase);
      const record: StoredEncryptedDraftEnvelope = {
        version: 1,
        encrypted: true,
        scope,
        savedAtMs: nowMs,
        envelope: enc,
      };
      await kv.set(key, record);
      return { ok: true };
    }
    const record: StoredDraftEnvelope = {
      version: 1,
      encrypted: false,
      scope,
      savedAtMs: nowMs,
      payload: sanitized,
    };
    await kv.set(key, record);
    return { ok: true };
  } catch {
    return { ok: false, error: true };
  }
}

export async function loadDraft(
  params: LoadDraftParams,
): Promise<LoadDraftResult> {
  const {
    mode,
    scope,
    storeLocked = false,
    passphrase,
    idbStore,
    sessionStorageOverride,
    nowMs = Date.now(),
  } = params;
  const key = draftKey(scope);

  if (mode === "live" && storeLocked) {
    return { status: "locked" };
  }

  try {
    let raw: unknown;
    if (mode === "sample") {
      const ss = resolveSessionStorage(sessionStorageOverride);
      const str = ss?.getItem(key);
      if (!str) return { status: "empty" };
      raw = JSON.parse(str);
    } else {
      const kv = resolveIdbStore(idbStore);
      if (!kv) return { status: "empty" };
      raw = await kv.get(key);
      if (raw === undefined || raw === null) return { status: "empty" };
    }

    if (!isObjectRecord(raw) || raw.version !== 1 || raw.scope !== scope) {
      return { status: "empty" };
    }
    const savedAtMs = typeof raw.savedAtMs === "number" ? raw.savedAtMs : 0;
    if (!savedAtMs || nowMs - savedAtMs > DRAFT_TTL_MS) {
      await clearAllDrafts({ scope, idbStore, sessionStorageOverride });
      return { status: "empty" };
    }

    if (raw.encrypted === true) {
      if (!passphrase || !isObjectRecord(raw.envelope)) {
        return { status: "locked" };
      }
      const dec = await decryptJson(
        raw.envelope as unknown as EncryptedEnvelope,
        passphrase,
      );
      if (!dec.ok) {
        return { status: "error", reason: dec.reason };
      }
      const parsed = JSON.parse(dec.plaintext) as DraftSections;
      const sanitized = sanitizeDraftState(parsed);
      if (!hasNonEmptyDrafts(sanitized)) return { status: "empty" };
      return { status: "restored", drafts: sanitized, savedAtMs };
    }

    const sanitized = sanitizeDraftState((raw.payload as DraftSections) ?? {});
    if (!hasNonEmptyDrafts(sanitized)) return { status: "empty" };
    return { status: "restored", drafts: sanitized, savedAtMs };
  } catch {
    return { status: "error", reason: "draft_restore_failed" };
  }
}

export async function clearAllDrafts(params: {
  scope?: string | undefined;
  idbStore?: KeyValueStore | undefined;
  sessionStorageOverride?: Storage | undefined;
}): Promise<void> {
  const { scope, idbStore, sessionStorageOverride } = params;
  try {
    const ss = resolveSessionStorage(sessionStorageOverride);
    if (ss) {
      if (scope) {
        ss.removeItem(draftKey(scope));
      } else {
        for (let i = ss.length - 1; i >= 0; i--) {
          const k = ss.key(i);
          if (k?.startsWith(DRAFT_KEY_PREFIX)) {
            ss.removeItem(k);
          }
        }
      }
    }
  } catch {
    // Best effort session cleanup
  }
  try {
    const kv = resolveIdbStore(idbStore);
    if (kv && scope) {
      await deleteIdbDraft(kv, draftKey(scope));
    }
  } catch {
    // Best effort IDB cleanup
  }
}

export function createDraftStorage(
  idbStore?: KeyValueStore,
  sessionStorageOverride?: Storage,
) {
  return {
    save: (params: Omit<SaveDraftParams, "idbStore" | "sessionStorageOverride">) =>
      saveDraft({ ...params, idbStore, sessionStorageOverride }),
    load: (params: Omit<LoadDraftParams, "idbStore" | "sessionStorageOverride">) =>
      loadDraft({ ...params, idbStore, sessionStorageOverride }),
    clear: (scope?: string) =>
      clearAllDrafts({ scope, idbStore, sessionStorageOverride }),
  };
}

export interface DraftDebouncer {
  schedule(): void;
  flush(): Promise<void>;
  cancel(): void;
}

export function createDraftDebouncer(
  saveFn: () => Promise<void> | void,
  delayMs = 500,
): DraftDebouncer {
  let timer: ReturnType<typeof setTimeout> | null = null;

  function cancel() {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
  }

  async function flush() {
    cancel();
    await saveFn();
  }

  function schedule() {
    cancel();
    timer = setTimeout(() => {
      timer = null;
      void saveFn();
    }, delayMs);
  }

  return { schedule, flush, cancel };
}
