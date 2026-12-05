import { useEffect, useMemo, useRef, useState } from "react";
import {
  buildWindowMonths,
  type Constraint,
  normaliseMoney,
  optimiseWishlist,
  type Plan,
  roomFromSchedule,
  type Setup,
  type WishlistItem,
  type WishlistPlanResult,
  type WishlistResult,
  type YearMonth,
} from "@safemonth/core";
import {
  buildWishlistTemplateNote,
  type CompletionProvenance,
  draftWishlistNote,
  MAX_WISHLIST_PARSED_ITEMS,
  parseConstraints,
  type ParsedWishlistItem,
  parseWishlist,
  type RoleRouting,
} from "@safemonth/ai";
import type { AppMode } from "../../auth/AuthControls";
import type { CommitPlansResult } from "../../fixApply";
import { formatMonthName, formatMonthYear, formatSenInput, formatSenToRM } from "../../format";
import { I18nProvider, type Translator, useT } from "../../i18n";
import type { OutputLanguage } from "@safemonth/ai";
import { computeScheduleDiff } from "../../scheduleDiff";
import { deriveSetupStatus } from "../../setupStatus";
import type { WishlistDraftState } from "../../storage/draftStore";
import { buildPlansFromScheduledWishlist } from "../../wishlistRealize";
import {
  createSampleRouting,
  createSampleWishlistRouting,
  SAMPLE_WISHLIST_ITEMS,
  SAMPLE_WISHLIST_PRECOMPUTED,
  SAMPLE_WISHLIST_PROMPT,
} from "../../sample/sampleFlow";
import type {
  WishlistWorkerRequest,
  WishlistWorkerResponse,
} from "../../workers/wishlist.worker";
import { InlineBasicsCard } from "../InlineBasicsCard";
import { PageHelpButton } from "../PageHelpButton";
import { ScheduleView } from "../ScheduleView";
import { VoiceInputButton } from "../VoiceInputButton";
import { Button, Card, Mascot, Notice, StatusBadge } from "../ui";

export interface WishlistDraftCard {
  id: string;
  name: string;
  amountText: string;
  priorityText: string;
  required: boolean;
  earliestMonth: string; // "" = window start
  latestMonth: string; // "" = window end
  methodMode: "both" | "cash" | "instalment";
  termsText: string; // e.g. "3, 6, 12"
  interestText: string; // e.g. "6:120"
}

export interface WishlistViewProps {
  setup: Setup | null;
  plans: readonly Plan[];
  routing: RoleRouting | null;
  mode: AppMode;
  language?: OutputLanguage | undefined;
  initialItems?: readonly WishlistItem[] | undefined;
  initialResult?: WishlistPlanResult | null | undefined;
  initialParserProvenance?: CompletionProvenance | undefined;
  t?: Translator | undefined;
  onOpenSettings?: (() => void) | undefined;
  onApplySetup?: ((setup: Setup) => void) | undefined;
  onCommitPlans?:
    | ((nextPlans: Plan[]) => Promise<CommitPlansResult> | CommitPlansResult)
    | undefined;
  initialDraft?: WishlistDraftState | undefined;
  onDraftChange?: ((draft: WishlistDraftState) => void) | undefined;
  onTranscribeAudio?:
    | ((audio: Blob) => Promise<{
        text: string;
        provenance?: CompletionProvenance;
      }>)
    | undefined;
}

export function itemToDraftCard(
  item: WishlistItem,
  index: number,
): WishlistDraftCard {
  const methods = item.allowedMethods;
  const methodMode: WishlistDraftCard["methodMode"] =
    methods && methods.length === 1
      ? methods[0] === "cash"
        ? "cash"
        : "instalment"
      : "both";
  const interestPairs = item.interestByTermSen
    ? Object.entries(item.interestByTermSen)
        .map(([term, sen]) => `${term}:${formatSenInput(sen)}`)
        .join(", ")
    : "";
  return {
    id: item.id || `wish-${index + 1}`,
    name: item.name,
    amountText: formatSenInput(item.amountSen),
    priorityText: String(item.priority ?? index + 1),
    required: Boolean(item.required),
    earliestMonth: item.fixedMonth ?? item.earliestMonth ?? "",
    latestMonth: item.fixedMonth ?? item.latestMonth ?? "",
    methodMode,
    termsText: (item.allowedTerms ?? [3, 6, 12]).join(", "),
    interestText: interestPairs,
  };
}

function parsedToDraftCard(
  item: ParsedWishlistItem,
  index: number,
): WishlistDraftCard {
  const methods = item.allowedMethods.value;
  const methodMode: WishlistDraftCard["methodMode"] =
    methods && methods.length === 1
      ? methods[0] === "cash"
        ? "cash"
        : "instalment"
      : "both";
  const terms = item.allowedTerms.value;
  const interestText =
    item.interestSen.value !== null && terms && terms.length === 1
      ? `${terms[0]}:${formatSenInput(item.interestSen.value)}`
      : item.interestSen.value !== null
        ? `6:${formatSenInput(item.interestSen.value)}`
        : "";
  return {
    id: `wish-${index + 1}`,
    name: item.name.value ?? "",
    amountText:
      item.amountSen.value !== null ? formatSenInput(item.amountSen.value) : "",
    priorityText:
      item.priority.value !== null ? String(item.priority.value) : String(index + 1),
    required: item.required.value === true,
    earliestMonth: item.earliestMonth.value ?? "",
    latestMonth: item.latestMonth.value ?? "",
    methodMode,
    termsText: (terms ?? [3, 6, 12]).join(", "),
    interestText,
  };
}

function createBlankCard(index: number): WishlistDraftCard {
  return {
    id: `wish-${Date.now()}-${index}`,
    name: "",
    amountText: "",
    priorityText: String(index),
    required: false,
    earliestMonth: "",
    latestMonth: "",
    methodMode: "both",
    termsText: "3, 6, 12",
    interestText: "",
  };
}

function parseTermsList(raw: string): number[] | undefined {
  const nums = raw
    .split(/[,\s]+/)
    .map((s) => Number.parseInt(s.trim(), 10))
    .filter((n) => Number.isInteger(n) && n >= 2 && n <= 24);
  if (nums.length === 0) return undefined;
  return [...new Set(nums)].sort((a, b) => a - b);
}

function parseInterestMap(raw: string): Record<number, number> | undefined {
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  const map: Record<number, number> = {};
  for (const part of trimmed.split(",")) {
    const [kRaw, vRaw] = part.split(":").map((s) => s.trim());
    if (!kRaw || !vRaw) continue;
    const term = Number.parseInt(kRaw, 10);
    const amt = normaliseMoney(vRaw);
    if (Number.isInteger(term) && term >= 2 && term <= 24 && amt.ok && amt.value >= 0) {
      map[term] = amt.value;
    }
  }
  return Object.keys(map).length > 0 ? map : undefined;
}

/** Build a deterministic plain-text wishlist summary from verified core output. */
export function buildWishlistPlainTextSummary(
  result: WishlistPlanResult,
  nameById: ReadonlyMap<string, string>,
  t: Translator,
): string {
  const intlLocale = t("common.intlLocale");
  const lines: string[] = [t("wishlist.summaryTitle")];
  if (result.truncated) {
    lines.push(t("wishlist.truncatedBanner"));
  }
  lines.push("");
  lines.push(t("wishlist.timelineHeading"));
  if (result.scheduled.length === 0) {
    lines.push(`- ${t("wishlist.noScheduled")}`);
  } else {
    for (const s of result.scheduled) {
      const label = nameById.get(s.itemId) || s.itemId;
      const monthName = formatMonthName(s.startMonth, intlLocale);
      if (s.method === "cash") {
        lines.push(
          `- ${t("wishlist.placedCashLine", [
            label,
            monthName,
            formatSenToRM(s.partsSen[0] ?? 0),
          ])}`,
        );
      } else {
        const partsSummary = s.partsSen.map((p) => formatSenToRM(p)).join(", ");
        lines.push(
          `- ${t("wishlist.placedInstalmentLine", [
            label,
            s.termMonths ?? s.partsSen.length,
            monthName,
            partsSummary,
          ])}`,
        );
      }
    }
  }
  if (result.skipped.length > 0) {
    lines.push("");
    lines.push(t("wishlist.skippedHeading"));
    for (const sk of result.skipped) {
      const label = nameById.get(sk.itemId) || sk.itemId;
      const reason =
        sk.reason === "excluded_by_constraints"
          ? t("wishlist.reasonConstraints")
          : t("wishlist.reasonNoSlot");
      const miss = t("wishlist.closestMissLine", [
        formatSenToRM(sk.closestMissSen),
        formatMonthYear(sk.closestMissMonth, intlLocale),
      ]);
      lines.push(`- ${label}: ${reason} (${miss})`);
    }
  }
  return lines.join("\n");
}

/**
 * `/app/wishlist` Wishlist Planner page:
 * - Parses EN/BM/ZH/TA speech or text via `parseWishlist` (never auto-saves)
 * - Every item field editable by hand; works completely without AI or login
 * - Runs `optimiseWishlist` inside a dedicated Web Worker with live progress state
 */
export function WishlistView({
  setup,
  plans,
  routing,
  mode,
  language = "en",
  initialItems,
  initialResult = null,
  initialParserProvenance,
  t: tProp,
  onOpenSettings,
  onApplySetup,
  onCommitPlans,
  initialDraft,
  onDraftChange,
  onTranscribeAudio,
}: WishlistViewProps) {
  const t = useT(tProp);
  const intlLocale = t("common.intlLocale");
  const setupStatus = deriveSetupStatus(setup);
  const activeSetup = setupStatus === "complete" ? setup : null;

  const [inputText, setInputText] = useState(initialDraft?.inputText ?? "");
  const [parseBusy, setParseBusy] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);
  const [notUnderstood, setNotUnderstood] = useState<string[]>([]);
  const [parserProvenance, setParserProvenance] = useState<
    CompletionProvenance | undefined
  >(initialParserProvenance);
  const [asrProvenance, setAsrProvenance] = useState<
    CompletionProvenance | undefined
  >(undefined);

  const [cards, setCards] = useState<WishlistDraftCard[]>(() =>
    initialItems
      ? initialItems.map((it, idx) => itemToDraftCard(it, idx))
      : initialDraft?.cards ?? [],
  );
  const [safetyLevel, setSafetyLevel] = useState<"no_red" | "stay_green">(
    initialDraft?.safetyLevel ?? "no_red",
  );
  const [constraintInput, setConstraintInput] = useState(
    initialDraft?.constraintInput ?? "",
  );
  const [constraintBusy, setConstraintBusy] = useState(false);
  const [constraints, setConstraints] = useState<Constraint[]>(
    initialDraft?.constraints ?? [],
  );

  const onDraftChangeRef = useRef(onDraftChange);
  onDraftChangeRef.current = onDraftChange;
  useEffect(() => {
    onDraftChangeRef.current?.({
      inputText,
      cards,
      safetyLevel,
      constraintInput,
      constraints,
    });
  }, [inputText, cards, safetyLevel, constraintInput, constraints]);
  const [constraintNotUnderstood, setConstraintNotUnderstood] = useState<
    string[]
  >([]);

  const [optimiseBusy, setOptimiseBusy] = useState(false);
  const [optimiseError, setOptimiseError] = useState<string | null>(null);
  const [result, setResult] = useState<WishlistPlanResult | null>(initialResult);
  const [aiNote, setAiNote] = useState<string | null>(null);
  const [advisorProvenance, setAdvisorProvenance] = useState<
    CompletionProvenance | undefined
  >(undefined);
  const [copiedSummary, setCopiedSummary] = useState(false);
  const [addPlansBusy, setAddPlansBusy] = useState(false);
  const [addedBatchCount, setAddedBatchCount] = useState<number | null>(null);
  const [addPlansError, setAddPlansError] = useState<string | null>(null);
  const [savedNamesById, setSavedNamesById] = useState<
    ReadonlyMap<string, string>
  >(() => new Map());

  const addPlansBusyRef = useRef(false);
  const workerRef = useRef<Worker | null>(null);
  const workerSeqRef = useRef(0);

  useEffect(() => {
    return () => {
      workerRef.current?.terminate();
      workerRef.current = null;
    };
  }, []);

  const windowMonths = useMemo<YearMonth[]>(
    () => (setup ? buildWindowMonths(setup.startMonth, 12) : []),
    [setup],
  );

  const nameById = useMemo(
    () => new Map(cards.map((c, idx) => [c.id, c.name.trim() || `#${idx + 1}`])),
    [cards],
  );
  const displayNameById = useMemo(() => {
    const merged = new Map(savedNamesById);
    for (const [id, name] of nameById) {
      merged.set(id, name);
    }
    return merged;
  }, [nameById, savedNamesById]);

  function updateCard(id: string, patch: Partial<WishlistDraftCard>) {
    setCards((prev) => prev.map((c) => (c.id === id ? { ...c, ...patch } : c)));
  }

  async function handleParseWishlist(overrideText?: string) {
    setParseError(null);
    const activeText = (overrideText ?? inputText).trim();
    if (!activeText) return;

    const effectiveSetup = setup ?? {
      incomeSen: 400000,
      fixedCostsSen: 250000,
      bufferSen: 30000,
      startMonth: "2026-12",
    };
    const activeRouting =
      mode === "sample" ? createSampleWishlistRouting(activeText) : routing;
    if (!activeRouting) {
      setParseError(t("wishlist.errParseUnavailable"));
      return;
    }

    setParseBusy(true);
    try {
      const parsed = await parseWishlist({
        input: activeText,
        setup: effectiveSetup,
        routing: activeRouting,
      });
      setNotUnderstood(parsed.notUnderstood);
      setParserProvenance(parsed.provenance);
      if (parsed.items.length > 0) {
        setCards(parsed.items.map((it, idx) => parsedToDraftCard(it, idx)));
      }
    } catch {
      setParseError(t("wishlist.errParseFailed"));
    } finally {
      setParseBusy(false);
    }
  }

  async function handleParseConstraints() {
    if (!setup || !constraintInput.trim()) {
      setConstraints([]);
      setConstraintNotUnderstood([]);
      return;
    }
    const activeRouting =
      mode === "sample" ? createSampleRouting("constraints") : routing;
    if (!activeRouting) {
      setParseError(t("wishlist.errParseUnavailable"));
      return;
    }
    setConstraintBusy(true);
    try {
      const res = await parseConstraints({
        text: constraintInput.trim(),
        setup,
        routing: activeRouting,
      });
      setConstraints(res.constraints);
      setConstraintNotUnderstood(res.notUnderstood);
    } catch {
      setParseError(t("wishlist.errParseFailed"));
    } finally {
      setConstraintBusy(false);
    }
  }

  function handleWorkerResult(res: WishlistResult) {
    setOptimiseBusy(false);
    setCopiedSummary(false);
    setAddedBatchCount(null);
    setAddPlansError(null);
    setSavedNamesById(new Map());
    if (res.status === "error") {
      setResult(null);
      setAiNote(null);
      setOptimiseError(t("wishlist.errOptimiserFailed"));
      return;
    }
    setOptimiseError(null);
    setResult(res);
    setAiNote(null);
    setAdvisorProvenance(undefined);

    const noteRouting = mode === "live" ? routing : null;
    if (noteRouting && (res.scheduled.length > 0 || res.skipped.length > 0)) {
      void draftWishlistNote({
        setup: setup!,
        plans,
        wishlistResult: res,
        routing: noteRouting,
        outputLanguage: language,
      })
        .then((noteRes) => {
          if (!noteRes.usedFallbackTemplate) {
            setAiNote(noteRes.text);
            setAdvisorProvenance(noteRes.provenance);
          }
        })
        .catch(() => {
          // Template headline remains cleanly shown
        });
    }
  }

  function handleOptimise() {
    setOptimiseError(null);
    setCopiedSummary(false);
    setAddedBatchCount(null);
    setAddPlansError(null);
    if (!setup) {
      setOptimiseError(t("wishlist.errSetupRequired"));
      return;
    }
    if (cards.length === 0) return;

    const wishlistItems: WishlistItem[] = [];
    for (let i = 0; i < cards.length; i += 1) {
      const card = cards[i]!;
      const label = card.name.trim() || `#${i + 1}`;
      const amt = normaliseMoney(card.amountText);
      if (!amt.ok || amt.value <= 0) {
        setOptimiseError(t("wishlist.errAmountMissing", [label]));
        return;
      }
      const priority = Number.parseInt(card.priorityText, 10);
      if (!Number.isInteger(priority) || priority < 1) {
        setOptimiseError(t("wishlist.errOptimiserFailed"));
        return;
      }
      const allowedMethods: Array<"cash" | "instalment"> =
        card.methodMode === "cash"
          ? ["cash"]
          : card.methodMode === "instalment"
            ? ["instalment"]
            : ["cash", "instalment"];
      const allowedTerms = parseTermsList(card.termsText);
      const interestByTermSen = parseInterestMap(card.interestText);

      wishlistItems.push({
        id: card.id,
        name: label,
        amountSen: amt.value,
        priority,
        required: card.required,
        ...(card.earliestMonth
          ? { earliestMonth: card.earliestMonth as YearMonth }
          : {}),
        ...(card.latestMonth
          ? { latestMonth: card.latestMonth as YearMonth }
          : {}),
        allowedMethods,
        ...(allowedTerms ? { allowedTerms } : {}),
        ...(interestByTermSen ? { interestByTermSen } : {}),
      });
    }

    const opts = { safetyLevel, constraints };

    if (typeof Worker === "undefined") {
      setOptimiseBusy(true);
      const res = optimiseWishlist(setup, plans, wishlistItems, opts);
      handleWorkerResult(res);
      return;
    }

    if (!workerRef.current) {
      workerRef.current = new Worker(
        new URL("../../workers/wishlist.worker.ts", import.meta.url),
        { type: "module" },
      );
    }

    const worker = workerRef.current;
    const requestId = workerSeqRef.current + 1;
    workerSeqRef.current = requestId;
    setOptimiseBusy(true);

    worker.onmessage = (event: MessageEvent<WishlistWorkerResponse>) => {
      if (event.data.requestId !== workerSeqRef.current) return;
      handleWorkerResult(event.data.result);
    };
    worker.onerror = () => {
      setOptimiseBusy(false);
      setOptimiseError(t("wishlist.errOptimiserFailed"));
    };

    const reqPayload: WishlistWorkerRequest = {
      requestId,
      setup,
      plans,
      items: wishlistItems,
      options: opts,
    };
    worker.postMessage(reqPayload);
  }

  function handleLoadSampleWishlist() {
    setInputText(SAMPLE_WISHLIST_PROMPT);
    setParseError(null);
    setOptimiseError(null);
    setNotUnderstood([]);
    setParserProvenance(undefined);
    setAdvisorProvenance(undefined);
    setAiNote(null);
    setAddedBatchCount(null);
    setAddPlansError(null);
    setSavedNamesById(new Map());
    setSafetyLevel("no_red");
    setConstraints([]);
    setCards(SAMPLE_WISHLIST_ITEMS.map((it, idx) => itemToDraftCard(it, idx)));
    setResult(SAMPLE_WISHLIST_PRECOMPUTED);
  }

  async function handleCopySummary() {
    if (
      !result ||
      typeof navigator === "undefined" ||
      !navigator.clipboard
    ) {
      setOptimiseError(t("wishlist.clipboardUnavailable"));
      return;
    }
    try {
      const text = buildWishlistPlainTextSummary(result, displayNameById, t);
      await navigator.clipboard.writeText(text);
      setCopiedSummary(true);
    } catch {
      setOptimiseError(t("wishlist.clipboardUnavailable"));
    }
  }

  async function handleAddScheduledToPlans() {
    if (!result || result.scheduled.length === 0) return;
    if (addPlansBusyRef.current || addedBatchCount !== null) return;

    addPlansBusyRef.current = true;
    setAddPlansBusy(true);
    setAddPlansError(null);

    try {
      const built = buildPlansFromScheduledWishlist(
        setup,
        plans,
        result,
        displayNameById,
      );
      if (!built.ok) {
        if (import.meta.env.DEV) {
          console.error(
            "[SafeMonth] Wishlist realize verification failed:",
            built.errorCode,
          );
        }
        setAddPlansError(t("wishlist.addPlansVerifyFailed"));
        return;
      }

      if (!onCommitPlans) {
        setAddPlansError(t("wishlist.addPlansSaveFailed"));
        return;
      }

      const commitRes = await onCommitPlans(built.nextPlans);
      if (!commitRes.ok) {
        setAddPlansError(
          commitRes.reason === "sign_in_required"
            ? t("wishlist.addPlansSignInRequired")
            : t("wishlist.addPlansSaveFailed"),
        );
        return;
      }

      const snapshot = new Map(displayNameById);
      const realizedSet = new Set(built.realizedItemIds);
      setSavedNamesById(snapshot);
      setCards((prev) => prev.filter((c) => !realizedSet.has(c.id)));
      setAddedBatchCount(built.realizedCount);
    } catch {
      setAddPlansError(t("wishlist.addPlansSaveFailed"));
    } finally {
      addPlansBusyRef.current = false;
      setAddPlansBusy(false);
    }
  }

  const diff = result
    ? computeScheduleDiff(result.baselineSchedule, result.schedule)
    : null;
  const resultRooms = useMemo(
    () =>
      result && setup
        ? roomFromSchedule(result.schedule, setup)
        : [],
    [result, setup],
  );
  const resultRoomMap = useMemo(
    () => new Map(resultRooms.map((r) => [r.month, r])),
    [resultRooms],
  );
  const counterfactualLines = useMemo(() => {
    if (!result || !setup) return [];
    const lines: string[] = [];
    const seen = new Set<string>();
    for (const sk of result.skipped) {
      const room = resultRoomMap.get(sk.closestMissMonth);
      if (room) {
        const line = t("verdict.mostFitsInMonth", [
          formatMonthName(sk.closestMissMonth, intlLocale),
          formatSenToRM(room.roomSen),
        ]);
        if (!seen.has(line)) {
          seen.add(line);
          lines.push(line);
        }
      }
    }
    for (const r of resultRooms.filter((m) => m.gapToGreenSen > 0).slice(0, 3)) {
      const line = t("verdict.lessSpendingMakesGreen", [
        formatSenToRM(r.gapToGreenSen),
        formatMonthName(r.month, intlLocale),
      ]);
      if (!seen.has(line)) {
        seen.add(line);
        lines.push(line);
      }
    }
    return lines;
  }, [result, setup, resultRooms, resultRoomMap, t, intlLocale]);
  const isMockProvenance =
    mode === "sample" ||
    parserProvenance?.provider === "mock" ||
    asrProvenance?.provider === "mock" ||
    advisorProvenance?.provider === "mock";

  return (
    <div className="space-y-5">
      <Card radius="xl" className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h1 className="text-xl font-extrabold tracking-tight text-[var(--sm-ink)] sm:text-2xl">
              {t("wishlist.title")}
            </h1>
            <p className="mt-1 text-xs text-[var(--sm-ink-muted)] sm:text-sm">
              {t("wishlist.subtitle")}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {!activeSetup && onOpenSettings && (
              <Button
                type="button"
                variant="secondary"
                compact
                onClick={onOpenSettings}
              >
                {t("dashboard.openBudgetSetup")}
              </Button>
            )}
            <PageHelpButton page="wishlist" />
          </div>
        </div>

        {!activeSetup && (
          <InlineBasicsCard
            onApplySetup={onApplySetup ?? (() => {})}
            initialStartMonth={setup?.startMonth}
            pendingSummary={
              cards.length > 0
                ? t("firstRun.pendingWishlistReady", [cards.length])
                : t("wishlist.errSetupRequired")
            }
          />
        )}

        <form
          aria-busy={parseBusy}
          onSubmit={(e) => {
            e.preventDefault();
            void handleParseWishlist();
          }}
          className="flex flex-wrap items-center gap-2"
        >
          <label htmlFor="wishlist-parse-input" className="sr-only">
            {t("wishlist.inputLabel")}
          </label>
          <input
            id="wishlist-parse-input"
            type="text"
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            placeholder={t("wishlist.inputPlaceholder")}
            className="sm-input w-full min-w-0 sm:w-auto sm:flex-1 sm:basis-64"
          />
          <VoiceInputButton
            disabled={parseBusy}
            onTranscript={(transcript, prov) => {
              setInputText(transcript);
              if (prov) setAsrProvenance(prov);
            }}
            {...(mode === "live" && onTranscribeAudio ? { onTranscribeAudio } : {})}
          />
          <Button type="submit" variant="secondary" disabled={parseBusy}>
            {parseBusy ? t("wishlist.parsingBtn") : t("wishlist.parseBtn")}
          </Button>
          {mode === "sample" && (
            <Button
              type="button"
              variant="soft"
              compact
              onClick={handleLoadSampleWishlist}
            >
              {t("wishlist.trySampleBtn")}
            </Button>
          )}
        </form>

        {parseError && <Notice tone="warning">{parseError}</Notice>}

        {notUnderstood.length > 0 && (
          <Notice tone="warning">
            <span className="font-bold">{t("wishlist.notUnderstoodLabel")} </span>
            <span>{notUnderstood.join("; ")}</span>
          </Notice>
        )}
      </Card>

      {/* Editable Wishlist Item Cards */}
      <Card radius="xl" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-bold text-[var(--sm-ink)]">
            {t("wishlist.itemsHeading", [cards.length])}
          </h2>
          <Button
            type="button"
            variant="secondary"
            compact
            disabled={cards.length >= MAX_WISHLIST_PARSED_ITEMS}
            onClick={() =>
              setCards((prev) =>
                prev.length >= MAX_WISHLIST_PARSED_ITEMS
                  ? prev
                  : [...prev, createBlankCard(prev.length + 1)],
              )
            }
          >
            {t("wishlist.addItemBtn")}
          </Button>
        </div>

        {cards.length === 0 ? (
          <p className="rounded-xl border border-dashed border-[var(--sm-border-strong)] bg-[var(--sm-surface-soft)] px-4 py-3 text-xs text-[var(--sm-ink-muted)]">
            {t("wishlist.emptyItems")}
          </p>
        ) : (
          <div className="space-y-3">
            {cards.map((card, idx) => (
              <div
                key={card.id}
                className="space-y-3 rounded-2xl border border-[var(--sm-border)] bg-[var(--sm-surface-soft)] p-3.5 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-[var(--sm-ink)]">
                    #{idx + 1} {card.name.trim() || t("wishlist.itemNamePlaceholder")}
                  </span>
                  <div className="flex items-center gap-3">
                    <label className="inline-flex cursor-pointer items-center gap-1.5 font-semibold text-[var(--sm-ink)]">
                      <input
                        type="checkbox"
                        checked={card.required}
                        onChange={(e) =>
                          updateCard(card.id, { required: e.target.checked })
                        }
                        className="h-4 w-4 accent-[var(--sm-accent)]"
                      />
                      <span>{t("wishlist.requiredLabel")}</span>
                    </label>
                    <Button
                      type="button"
                      variant="danger"
                      compact
                      onClick={() =>
                        setCards((prev) => prev.filter((c) => c.id !== card.id))
                      }
                    >
                      {t("common.remove")}
                    </Button>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
                  <div>
                    <label
                      htmlFor={`wish-name-${card.id}`}
                      className="block font-semibold text-[var(--sm-ink-muted)]"
                    >
                      {t("wishlist.itemNameLabel")}
                    </label>
                    <input
                      id={`wish-name-${card.id}`}
                      type="text"
                      value={card.name}
                      placeholder={t("wishlist.itemNamePlaceholder")}
                      onChange={(e) =>
                        updateCard(card.id, { name: e.target.value })
                      }
                      className="sm-input mt-1 w-full text-xs"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor={`wish-amount-${card.id}`}
                      className="block font-semibold text-[var(--sm-ink-muted)]"
                    >
                      {t("wishlist.amountLabel")}
                    </label>
                    <input
                      id={`wish-amount-${card.id}`}
                      type="text"
                      value={card.amountText}
                      placeholder={t("wishlist.amountPlaceholder")}
                      onChange={(e) =>
                        updateCard(card.id, { amountText: e.target.value })
                      }
                      className={`sm-input mt-1 w-full text-xs ${
                        !card.amountText.trim()
                          ? "border-[var(--sm-amber-border)] bg-[var(--sm-amber-bg)]/40"
                          : ""
                      }`}
                    />
                  </div>

                  <div>
                    <label
                      htmlFor={`wish-prio-${card.id}`}
                      className="block font-semibold text-[var(--sm-ink-muted)]"
                    >
                      {t("wishlist.priorityLabel")}
                    </label>
                    <input
                      id={`wish-prio-${card.id}`}
                      type="number"
                      min={1}
                      max={10}
                      value={card.priorityText}
                      onChange={(e) =>
                        updateCard(card.id, { priorityText: e.target.value })
                      }
                      className="sm-input mt-1 w-full text-xs"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor={`wish-earliest-${card.id}`}
                      className="block font-semibold text-[var(--sm-ink-muted)]"
                    >
                      {t("wishlist.earliestLabel")}
                    </label>
                    <select
                      id={`wish-earliest-${card.id}`}
                      value={card.earliestMonth}
                      onChange={(e) =>
                        updateCard(card.id, { earliestMonth: e.target.value })
                      }
                      className="sm-input mt-1 w-full text-xs"
                    >
                      <option value="">{t("wishlist.anyMonthOption")}</option>
                      {windowMonths.map((ym) => (
                        <option key={ym} value={ym}>
                          {formatMonthYear(ym, intlLocale)} ({ym})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor={`wish-latest-${card.id}`}
                      className="block font-semibold text-[var(--sm-ink-muted)]"
                    >
                      {t("wishlist.latestLabel")}
                    </label>
                    <select
                      id={`wish-latest-${card.id}`}
                      value={card.latestMonth}
                      onChange={(e) =>
                        updateCard(card.id, { latestMonth: e.target.value })
                      }
                      className="sm-input mt-1 w-full text-xs"
                    >
                      <option value="">{t("wishlist.anyMonthOption")}</option>
                      {windowMonths.map((ym) => (
                        <option key={ym} value={ym}>
                          {formatMonthYear(ym, intlLocale)} ({ym})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor={`wish-method-${card.id}`}
                      className="block font-semibold text-[var(--sm-ink-muted)]"
                    >
                      {t("wishlist.methodsLabel")}
                    </label>
                    <select
                      id={`wish-method-${card.id}`}
                      value={card.methodMode}
                      onChange={(e) =>
                        updateCard(card.id, {
                          methodMode: e.target.value as WishlistDraftCard["methodMode"],
                        })
                      }
                      className="sm-input mt-1 w-full text-xs"
                    >
                      <option value="both">{t("wishlist.methodBoth")}</option>
                      <option value="cash">{t("wishlist.methodCashOnly")}</option>
                      <option value="instalment">
                        {t("wishlist.methodInstalmentOnly")}
                      </option>
                    </select>
                  </div>
                </div>

                {card.methodMode !== "cash" && (
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor={`wish-terms-${card.id}`}
                        className="block font-semibold text-[var(--sm-ink-muted)]"
                      >
                        {t("wishlist.termsLabel")}
                      </label>
                      <input
                        id={`wish-terms-${card.id}`}
                        type="text"
                        value={card.termsText}
                        onChange={(e) =>
                          updateCard(card.id, { termsText: e.target.value })
                        }
                        placeholder="3, 6, 12"
                        className="sm-input mt-1 w-full text-xs"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor={`wish-interest-${card.id}`}
                        className="block font-semibold text-[var(--sm-ink-muted)]"
                      >
                        {t("wishlist.interestLabel")}
                      </label>
                      <input
                        id={`wish-interest-${card.id}`}
                        type="text"
                        value={card.interestText}
                        onChange={(e) =>
                          updateCard(card.id, { interestText: e.target.value })
                        }
                        placeholder={t("wishlist.interestPlaceholder")}
                        className="sm-input mt-1 w-full text-xs"
                      />
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        {/* Global controls: Safety rule + Constraint chips */}
        <div className="space-y-3 border-t border-[var(--sm-border)] pt-4 text-xs">
          <h3 className="text-sm font-bold text-[var(--sm-ink)]">
            {t("wishlist.globalControlsHeading")}
          </h3>
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={t("wishlist.safetyLabel")}>
            {(
              [
                ["no_red", t("wishlist.safetyNoRed")],
                ["stay_green", t("wishlist.safetyStayGreen")],
              ] as const
            ).map(([level, label]) => (
              <button
                key={level}
                type="button"
                role="radio"
                aria-checked={safetyLevel === level}
                onClick={() => setSafetyLevel(level)}
                onKeyDown={(e) => {
                  if (
                    e.key === "ArrowLeft" ||
                    e.key === "ArrowUp" ||
                    e.key === "ArrowRight" ||
                    e.key === "ArrowDown"
                  ) {
                    e.preventDefault();
                    setSafetyLevel(level === "no_red" ? "stay_green" : "no_red");
                  }
                }}
                className={`sm-press min-h-[40px] max-w-full whitespace-normal rounded-xl border px-3 py-1.5 text-left font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sm-accent)] ${
                  safetyLevel === level
                    ? "border-[var(--sm-accent-border)] bg-[var(--sm-accent-soft)] text-[var(--sm-accent-soft-ink)]"
                    : "border-[var(--sm-border-strong)] bg-[var(--sm-surface)] text-[var(--sm-ink)]"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap gap-2">
            <input
              type="text"
              aria-label={t("solver.constraintsAria")}
              value={constraintInput}
              onChange={(e) => setConstraintInput(e.target.value)}
              placeholder={t("solver.constraintsPlaceholder")}
              className="sm-input min-w-0 flex-1 basis-56 text-xs"
            />
            <Button
              type="button"
              variant="secondary"
              compact
              disabled={constraintBusy || (!setup || (mode === "live" && !routing))}
              onClick={() => void handleParseConstraints()}
            >
              {constraintBusy ? t("solver.parsingBtn") : t("solver.parseBtn")}
            </Button>
          </div>

          {constraints.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {constraints.map((c, idx) => (
                <span
                  key={`${c.type}-${idx}`}
                  className="inline-flex min-h-[34px] items-center gap-1 rounded-full border border-[var(--sm-accent-border)] bg-[var(--sm-accent-soft)] pl-3 pr-1.5 font-semibold text-[var(--sm-accent-soft-ink)]"
                >
                  <span>
                    {c.type === "no_new_instalments"
                      ? t("solver.cashOnly")
                      : c.type === "max_instalment_term"
                        ? t("solver.maxTerm", [c.n])
                        : c.type === "max_outflow_in_month"
                          ? t("solver.maxOutflow", [
                              c.month,
                              formatSenToRM(c.amountSen),
                            ])
                          : t("solver.protectSavings", [
                              formatSenToRM((setup?.bufferSen ?? 0) + c.amountSen),
                            ])}
                  </span>
                  <button
                    type="button"
                    aria-label={t("solver.removeConstraintAria")}
                    onClick={() =>
                      setConstraints((prev) => prev.filter((_, i) => i !== idx))
                    }
                    className="inline-flex h-7 w-7 items-center justify-center rounded-full font-bold hover:bg-[var(--sm-surface)]/70"
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>
          )}

          {constraintNotUnderstood.length > 0 && (
            <Notice tone="warning">
              <span className="font-bold">{t("solver.notUnderstoodLabel")} </span>
              <span>{constraintNotUnderstood.join("; ")}</span>
            </Notice>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Button
            type="button"
            variant="primary"
            disabled={optimiseBusy || cards.length === 0}
            onClick={handleOptimise}
          >
            {optimiseBusy ? t("wishlist.optimisingBtn") : t("wishlist.optimiseBtn")}
          </Button>
        </div>

        {optimiseBusy && (
          <div
            role="status"
            aria-live="polite"
            className="flex items-center gap-3 rounded-2xl border border-[var(--sm-border)] bg-[var(--sm-surface-soft)] px-4 py-3 text-xs font-semibold text-[var(--sm-ink)]"
          >
            <Mascot mood="thinking" size={32} />
            <span>{t("wishlist.workerProgress")}</span>
          </div>
        )}

        {optimiseError && <Notice tone="error">{optimiseError}</Notice>}
      </Card>

      {/* Optimiser Result Panel */}
      {result && diff && (
        <Card radius="xl" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              {addedBatchCount !== null ? (
                <span className="rounded-full border border-[var(--sm-green-border)] bg-[var(--sm-green-bg)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--sm-green-ink)]">
                  {t("wishlist.addedToPlansBadge")}
                </span>
              ) : (
                <span className="rounded-full border border-[var(--sm-amber-border)] bg-[var(--sm-amber-bg)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--sm-amber-ink)]">
                  {t("common.previewBadge")}
                </span>
              )}
              {/* Provenance chips strictly from server-returned provenance */}
              {isMockProvenance ? (
                <span className="inline-flex items-center rounded-full border border-[var(--sm-border)] bg-[var(--sm-surface-soft)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--sm-ink-muted)]">
                  {t("provenance.sampleModeMock")}
                </span>
              ) : (
                parserProvenance?.provider === "ilmu" && (
                  <span className="inline-flex items-center rounded-full border border-[var(--sm-ai-border)] bg-[var(--sm-ai-bg)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--sm-ai-ink)]">
                    {t("provenance.understoodByIlmu")}
                  </span>
                )
              )}
              <span className="inline-flex items-center rounded-full border border-[var(--sm-border)] bg-[var(--sm-surface-soft)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--sm-ink-muted)]">
                {t("provenance.plannedBySearch", [result.nodes])}
              </span>
              <span className="inline-flex items-center rounded-full border border-[var(--sm-green-border)] bg-[var(--sm-green-bg)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--sm-green-ink)]">
                {t("provenance.checkedByEngine")}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <StatusBadge
                status={
                  result.status === "infeasible"
                    ? "red"
                    : result.tightMonths.length > 0
                      ? "amber"
                      : "green"
                }
                compact
              />
              <Button
                type="button"
                variant="secondary"
                compact
                onClick={() => void handleCopySummary()}
              >
                {t("wishlist.copySummaryBtn")}
              </Button>
            </div>
          </div>

          {copiedSummary && (
            <p
              role="status"
              aria-live="polite"
              className="text-xs font-semibold text-[var(--sm-green-ink)]"
            >
              {t("common.copied")}
            </p>
          )}

          {result.truncated && (
            <Notice tone="warning">{t("wishlist.truncatedBanner")}</Notice>
          )}

          <div>
            <p className="text-lg font-extrabold text-[var(--sm-ink)]">
              {result.status === "infeasible"
                ? t("wishlist.verdictInfeasible")
                : result.skipped.length === 0
                  ? t("wishlist.verdictOkAll", [result.scheduled.length])
                  : t("wishlist.verdictOkPartial", [
                      result.scheduled.length,
                      result.skipped.length,
                    ])}
            </p>
            <p className="mt-1 text-sm text-[var(--sm-ink-muted)]">
              {aiNote ?? buildWishlistTemplateNote(result)}
            </p>
          </div>

          {/* Placed Timeline */}
          <div className="space-y-2">
            <h3 className="text-sm font-bold text-[var(--sm-ink)]">
              {t("wishlist.timelineHeading")}
            </h3>
            {result.scheduled.length === 0 ? (
              <p className="text-xs text-[var(--sm-ink-muted)]">
                {t("wishlist.noScheduled")}
              </p>
            ) : (
              <ul className="space-y-2">
                {result.scheduled.map((s) => {
                  const label = displayNameById.get(s.itemId) || s.itemId;
                  const monthName = formatMonthName(s.startMonth, intlLocale);
                  const partsFormatted = s.partsSen
                    .map((p) => formatSenToRM(p))
                    .join(", ");
                  return (
                    <li
                      key={s.itemId}
                      className="rounded-xl border border-[var(--sm-green-border)] bg-[var(--sm-green-bg)]/45 px-3.5 py-2.5 text-xs font-semibold text-[var(--sm-ink)]"
                    >
                      {s.method === "cash"
                        ? t("wishlist.placedCashLine", [
                            label,
                            monthName,
                            formatSenToRM(s.partsSen[0] ?? 0),
                          ])
                        : t("wishlist.placedInstalmentLine", [
                            label,
                            s.termMonths ?? s.partsSen.length,
                            monthName,
                            partsFormatted,
                          ])}
                    </li>
                  );
                })}
              </ul>
            )}

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <Button
                type="button"
                variant="primary"
                disabled={
                  result.scheduled.length === 0 ||
                  addPlansBusy ||
                  addedBatchCount !== null
                }
                onClick={() => void handleAddScheduledToPlans()}
              >
                {addPlansBusy
                  ? t("wishlist.addingScheduledToPlansBtn")
                  : addedBatchCount !== null
                    ? t("wishlist.addedToPlansBtn")
                    : t("wishlist.addScheduledToPlansBtn")}
              </Button>
            </div>

            {addedBatchCount !== null && (
              <Notice tone="success">
                <span role="status" aria-live="polite" className="font-semibold">
                  {t("wishlist.addedToPlansBanner", [addedBatchCount])}
                </span>
              </Notice>
            )}

            {addPlansError && <Notice tone="error">{addPlansError}</Notice>}
          </div>

              {/* Skipped Items */}
          {result.skipped.length > 0 && (
            <div className="space-y-2">
              <h3 className="text-sm font-bold text-[var(--sm-ink)]">
                {t("wishlist.skippedHeading")}
              </h3>
              <ul className="space-y-2">
                {result.skipped.map((sk) => {
                  const label = displayNameById.get(sk.itemId) || sk.itemId;
                  const roomAtMiss = resultRoomMap.get(sk.closestMissMonth);
                  return (
                    <li
                      key={sk.itemId}
                      className="rounded-xl border border-[var(--sm-amber-border)] bg-[var(--sm-amber-bg)]/45 px-3.5 py-2.5 text-xs"
                    >
                      <p className="font-bold text-[var(--sm-ink)]">{label}</p>
                      <p className="mt-0.5 text-[var(--sm-ink-muted)]">
                        {sk.reason === "excluded_by_constraints"
                          ? t("wishlist.reasonConstraints")
                          : t("wishlist.reasonNoSlot")}{" "}
                        ·{" "}
                        <span className="sm-num font-semibold text-[var(--sm-ink)]">
                          {t("wishlist.closestMissLine", [
                            formatSenToRM(sk.closestMissSen),
                            formatMonthYear(sk.closestMissMonth, intlLocale),
                          ])}
                        </span>
                        {roomAtMiss && (
                          <span className="sm-num ml-1.5 text-[var(--sm-ink-muted)]">
                            ·{" "}
                            {t("verdict.mostFitsInMonth", [
                              formatMonthName(sk.closestMissMonth, intlLocale),
                              formatSenToRM(roomAtMiss.roomSen),
                            ])}
                          </span>
                        )}
                      </p>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          {/* Counterfactual lines & 12-month Room strip */}
          {counterfactualLines.length > 0 && (
            <div className="space-y-1.5 rounded-2xl border border-[var(--sm-border)] bg-[var(--sm-surface-soft)] px-3.5 py-3 text-xs">
              <p className="font-bold text-[var(--sm-ink)]">
                {t("wishlist.counterfactualHeading")}
              </p>
              <ul className="space-y-1 text-[var(--sm-ink-muted)]">
                {counterfactualLines.map((line) => (
                  <li key={line} className="sm-num">
                    • {line}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Before / After Month Strip labelled "Preview, nothing saved" */}
          {diff.ranges.length > 0 && (
            <div className="space-y-2" aria-label={t("verdict.changedMonthsSummary")}>
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--sm-ink-muted)]">
                <span className="font-semibold uppercase tracking-wide">
                  {t("verdict.beforeAndAfter", [diff.changedMonths.length])} ·{" "}
                  {addedBatchCount !== null
                    ? t("wishlist.addedToPlansBadge")
                    : t("common.previewBadge")}
                </span>
                <span className="sm-num font-semibold text-[var(--sm-ink)]">
                  {t("verdict.totalCommitments", [
                    formatSenToRM(result.schedule.totalCostSen),
                  ])}
                </span>
              </div>

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {diff.ranges.map((r) => (
                  <div
                    key={`${r.startMonth}-${r.endMonth}`}
                    className={`rounded-2xl border px-3.5 py-2.5 text-xs ${
                      r.afterStatus === "red"
                        ? "border-[var(--sm-red-border)] bg-[var(--sm-red-bg)]/60"
                        : r.afterStatus === "amber"
                          ? "border-[var(--sm-amber-border)] bg-[var(--sm-amber-bg)]/55"
                          : "border-[var(--sm-green-border)] bg-[var(--sm-green-bg)]/55"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 font-bold text-[var(--sm-ink)]">
                      <span className="sm-num">
                        {r.startMonth === r.endMonth
                          ? r.startMonth
                          : `${r.startMonth} → ${r.endMonth}`}
                      </span>
                      <span className="sm-num text-[var(--sm-ink-muted)]">
                        {r.monthCount} {t("common.monthsShort")}
                      </span>
                    </div>
                    <p className="sm-num mt-1 text-[var(--sm-ink-muted)]">
                      {t("verdict.beforeLabel")}:{" "}
                      {formatSenToRM(r.beforeNetSen)} →{" "}
                      {t("verdict.afterLabel")}:{" "}
                      <strong className="text-[var(--sm-ink)]">
                        {formatSenToRM(r.worstAfterNetSen)}
                      </strong>
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {setup && (
            <details className="rounded-2xl border border-[var(--sm-border)] bg-[var(--sm-surface-soft)] px-3.5 py-2.5 text-xs">
              <summary className="cursor-pointer font-semibold text-[var(--sm-ink)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sm-accent)]">
                {t("wishlist.seeRoomByMonth")}
              </summary>
              <div className="mt-3">
                <I18nProvider value={t}>
                  <ScheduleView
                    schedule={result.schedule}
                    setup={setup}
                    bufferSen={setup.bufferSen}
                    hideSummaryHeader
                  />
                </I18nProvider>
              </div>
            </details>
          )}
        </Card>
      )}
    </div>
  );
}
