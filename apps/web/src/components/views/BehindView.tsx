import { useEffect, useRef, useState } from "react";
import {
  type BehindProposal,
  type BehindSolveResult,
  normaliseMoney,
  type Plan,
  type Purchase,
  type Schedule,
  type Setup,
  solveBehindProposals,
} from "@safemonth/core";
import {
  analyzeFees,
  type CompletionProvenance,
  draftBehindLetter,
  type RoleRouting,
  type VerifiedFee,
} from "@safemonth/ai";
import feeKb from "../../../../../data/fee-knowledge-base.json";
import type { AppMode } from "../../auth/AuthControls";
import { formatSenToRM } from "../../format";
import { useT } from "../../i18n";
import { createSampleRouting } from "../../sample/sampleFlow";
import { deriveSetupStatus } from "../../setupStatus";
import type { BehindDraftState } from "../../storage/draftStore";
import { InlineBasicsCard } from "../InlineBasicsCard";
import { PageHelpButton } from "../PageHelpButton";
import { ProvenanceBadge } from "../ProvenanceBadge";
import { Button, Card, Mascot, Notice } from "../ui";

export const BEHIND_ROUTE = "/app/behind";

// verified against akpk.org.my on 2026-12-02
export const AKPK_COUNSELLING_NOTICE =
  "Need more time than these options give? AKPK, set up by Bank Negara Malaysia, offers free credit counselling. Call 1800 88 2575 or visit www.akpk.org.my.";

interface BehindViewProps {
  setup: Setup | null;
  plans: readonly Plan[];
  routing: RoleRouting | null;
  mode: AppMode;
  initialOverdueInput?: string;
  initialLateInstalmentsInput?: string;
  initialResult?: BehindSolveResult | null;
  initialDraftText?: string;
  initialProvenance?: CompletionProvenance;
  onPreviewProposal?: (option: {
    schedule: Schedule;
    purchase: Purchase;
  }) => void;
  onOpenSettings?: () => void;
  onApplySetup?: ((setup: Setup) => void) | undefined;
  initialDraft?: BehindDraftState | undefined;
  onDraftChange?: ((draft: BehindDraftState) => void) | undefined;
}

/**
 * Mode B ("I'm behind") page (`/app/behind`).
 * Wraps `solveBehindProposals` (core) and `draftBehindLetter` (AI) with:
 * - Visible-without-scrolling notice on 360px screens: proposals, not agreed arrangements
 * - No late-fee estimation (verified T&C fee clauses via `analyzeFees` only)
 * - No PII inputs; letters use `[Your name]` and `[Account number]` placeholders
 * - Static `AKPK_COUNSELLING_NOTICE` rendered only when proposals list is empty
 */
export function BehindView({
  setup,
  plans,
  routing,
  mode,
  initialOverdueInput = "",
  initialLateInstalmentsInput = "",
  initialResult = null,
  initialDraftText = "",
  initialProvenance,
  onPreviewProposal,
  onOpenSettings,
  onApplySetup,
  initialDraft,
  onDraftChange,
}: BehindViewProps) {
  const t = useT();
  const setupStatus = deriveSetupStatus(setup);
  const activeSetup = setupStatus === "complete" ? setup : null;
  const [overdueInput, setOverdueInput] = useState(
    initialDraft?.overdueInput ?? initialOverdueInput,
  );
  const [lateCountInput, setLateCountInput] = useState(
    initialDraft?.lateCountInput ?? initialLateInstalmentsInput,
  );
  const initialParsedOverdue =
    initialResult === undefined || initialResult === null
      ? normaliseMoney(initialDraft?.overdueInput ?? initialOverdueInput)
      : null;
  const initialRestoredResult =
    initialResult ??
    (activeSetup &&
    initialDraft?.draftText?.trim() &&
    initialParsedOverdue?.ok &&
    initialParsedOverdue.value > 0
      ? solveBehindProposals(activeSetup, plans, initialParsedOverdue.value)
      : null);

  const [issuer, setIssuer] = useState(initialDraft?.issuer ?? "");
  const [overdueSen, setOverdueSen] = useState<number | null>(
    initialRestoredResult?.overdueAmountSen ?? null,
  );
  const [lateCount, setLateCount] = useState<number | undefined>(undefined);
  const [result, setResult] = useState<BehindSolveResult | null>(
    initialRestoredResult,
  );
  const [selectedProposal, setSelectedProposal] =
    useState<BehindProposal | null>(
      initialRestoredResult?.proposals[0] ?? null,
    );
  const [formError, setFormError] = useState<string | null>(null);

  const [termsText, setTermsText] = useState(initialDraft?.termsText ?? "");
  const [verifiedFees, setVerifiedFees] = useState<VerifiedFee[]>([]);
  const [feeProvenance, setFeeProvenance] = useState<
    CompletionProvenance | undefined
  >(undefined);
  const [feeBusy, setFeeBusy] = useState(false);
  const [feeNote, setFeeNote] = useState<string | null>(null);

  const [draftText, setDraftText] = useState(
    initialDraft?.draftText ?? initialDraftText,
  );

  const onDraftChangeRef = useRef(onDraftChange);
  onDraftChangeRef.current = onDraftChange;
  useEffect(() => {
    onDraftChangeRef.current?.({
      overdueInput,
      lateCountInput,
      issuer,
      termsText,
      draftText,
    });
  }, [overdueInput, lateCountInput, issuer, termsText, draftText]);
  const [draftBusy, setDraftBusy] = useState(false);
  const [draftNote, setDraftNote] = useState<string | null>(null);
  const [draftProvenance, setDraftProvenance] = useState<
    CompletionProvenance | undefined
  >(initialProvenance);
  const [copiedNotice, setCopiedNotice] = useState(false);

  function runSolve(rawAmount: string, rawLateCount: string) {
    setFormError(null);
    setDraftNote(null);
    setCopiedNotice(false);
    if (!setup) {
      setFormError(t("behind.errSetupFirst"));
      return;
    }

    const parsedAmount = normaliseMoney(rawAmount);
    if (!parsedAmount.ok || parsedAmount.value <= 0) {
      setFormError(t("behind.errInvalidOverdue"));
      return;
    }

    let parsedLate: number | undefined;
    if (rawLateCount.trim()) {
      const n = Number(rawLateCount.trim());
      if (!Number.isInteger(n) || n <= 0) {
        setFormError(t("behind.errInvalidLateCount"));
        return;
      }
      parsedLate = n;
    }

    const solved = solveBehindProposals(setup, plans, parsedAmount.value);
    setOverdueSen(parsedAmount.value);
    setLateCount(parsedLate);
    setResult(solved);
    setSelectedProposal(solved.proposals[0] ?? null);
  }

  async function handleVerifyTermsFee() {
    setFeeNote(null);
    if (!termsText.trim()) {
      setVerifiedFees([]);
      setFeeNote(t("behind.errPasteTerms"));
      return;
    }
    const activeRouting =
      mode === "sample" ? createSampleRouting("fees") : routing;
    if (!activeRouting) {
      setFeeNote(t("behind.errTermsAuth"));
      return;
    }
    setFeeBusy(true);
    try {
      const analyzed = await analyzeFees({
        termsText,
        routing: activeRouting,
        knowledgeBase: feeKb.entries,
      });
      setVerifiedFees(analyzed.verifiedFees);
      setFeeProvenance(analyzed.provenance);
      setFeeNote(
        analyzed.verifiedFees.length > 0
          ? t("behind.verifiedClauses", [analyzed.verifiedFees.length])
          : t("behind.noVerifiedClauses"),
      );
    } catch {
      setFeeNote(t("behind.scanTermsFailed"));
    } finally {
      setFeeBusy(false);
    }
  }

  async function handleDraftForProposal(proposal: BehindProposal) {
    setDraftNote(null);
    setCopiedNotice(false);
    setSelectedProposal(proposal);
    if (!setup || !overdueSen) return;

    const activeRouting =
      mode === "sample" ? createSampleRouting("behind") : routing;
    if (!activeRouting) {
      setDraftNote(t("behind.authToDraft"));
      return;
    }

    setDraftBusy(true);
    try {
      const drafted = await draftBehindLetter({
        setup,
        plans,
        overdueAmountSen: overdueSen,
        ...(lateCount !== undefined ? { lateInstalments: lateCount } : {}),
        proposal,
        ...(issuer.trim() ? { issuer: issuer.trim() } : {}),
        ...(verifiedFees.length > 0 ? { verifiedFees } : {}),
        routing: activeRouting,
      });
      setDraftText(drafted.draftText);
      setDraftProvenance(drafted.provenance);
      setDraftNote(
        drafted.usedFallbackTemplate
          ? t("behind.draftedTemplateNote")
          : t("behind.draftedGroundedNote"),
      );
    } catch {
      setDraftNote(t("behind.draftFailed"));
    } finally {
      setDraftBusy(false);
    }
  }

  async function handleCopy() {
    if (
      !draftText.trim() ||
      typeof navigator === "undefined" ||
      !navigator.clipboard
    ) {
      return;
    }
    await navigator.clipboard.writeText(draftText);
    setCopiedNotice(true);
  }

  return (
    <div className="space-y-4">
      <Card radius="xl" padding="sm" className="space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-[var(--sm-ink)] sm:text-lg">
              {t("behind.title")}
            </h2>
            <p className="text-xs text-[var(--sm-ink-muted)]">
              {activeSetup
                ? t("behind.subtitleWithStart", [activeSetup.startMonth])
                : t("firstRun.behindEmptyDesc")}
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
            <PageHelpButton page="behind" />
          </div>
        </div>

        {!activeSetup && (
          <InlineBasicsCard
            onApplySetup={(nextSetup) => {
              onApplySetup?.(nextSetup);
              if (overdueInput.trim()) {
                const parsedAmt = normaliseMoney(overdueInput);
                if (parsedAmt.ok && parsedAmt.value > 0) {
                  let parsedLate: number | undefined;
                  if (lateCountInput.trim()) {
                    const n = Number(lateCountInput.trim());
                    if (Number.isInteger(n) && n > 0) parsedLate = n;
                  }
                  const solved = solveBehindProposals(
                    nextSetup,
                    plans,
                    parsedAmt.value,
                  );
                  setOverdueSen(parsedAmt.value);
                  setLateCount(parsedLate);
                  setResult(solved);
                  setSelectedProposal(solved.proposals[0] ?? null);
                  setFormError(null);
                }
              }
            }}
            initialStartMonth={setup?.startMonth}
            pendingSummary={
              overdueInput.trim()
                ? t("firstRun.pendingDraftReady", [overdueInput.trim()])
                : undefined
            }
          />
        )}

        {/* Always visible above the fold on 360px screens */}
        <Notice tone="warning">
          <span className="font-bold">
            {t("sensitive.proposalsNotAgreed")}
          </span>{" "}
          {t("behind.safetyTailNote")}
        </Notice>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            runSolve(overdueInput, lateCountInput);
          }}
          className="grid grid-cols-1 gap-3 sm:grid-cols-3"
        >
          <div>
            <label
              htmlFor="behind-overdue"
              className="block text-xs font-semibold text-[var(--sm-ink)]"
            >
              {t("behind.overdueLabel")}
            </label>
            <input
              id="behind-overdue"
              type="text"
              value={overdueInput}
              onChange={(e) => setOverdueInput(e.target.value)}
              placeholder={t("behind.overduePlaceholder")}
              className="sm-input mt-1 w-full"
            />
          </div>

          <div>
            <label
              htmlFor="behind-late-count"
              className="block text-xs font-semibold text-[var(--sm-ink)]"
            >
              {t("behind.lateCountLabel")}
            </label>
            <input
              id="behind-late-count"
              type="text"
              inputMode="numeric"
              value={lateCountInput}
              onChange={(e) => setLateCountInput(e.target.value)}
              placeholder={t("behind.lateCountPlaceholder")}
              className="sm-input mt-1 w-full"
            />
          </div>

          <div>
            <label
              htmlFor="behind-issuer"
              className="block text-xs font-semibold text-[var(--sm-ink)]"
            >
              {t("behind.issuerLabel")}
            </label>
            <input
              id="behind-issuer"
              type="text"
              value={issuer}
              onChange={(e) => setIssuer(e.target.value)}
              placeholder={t("behind.issuerPlaceholder")}
              className="sm-input mt-1 w-full"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2 sm:col-span-3">
            <Button type="submit" variant="primary" compact>
              {t("behind.findOptionsBtn")}
            </Button>
            {mode === "sample" && (
              <>
                <Button
                  type="button"
                  variant="soft"
                  compact
                  onClick={() => {
                    setOverdueInput("RM1,000");
                    setLateCountInput("");
                    runSolve("RM1,000", "");
                  }}
                >
                  {t("behind.sample1000Btn")}
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  compact
                  onClick={() => {
                    setOverdueInput("RM5,000");
                    setLateCountInput("");
                    runSolve("RM5,000", "");
                  }}
                >
                  {t("behind.sample5000Btn")}
                </Button>
              </>
            )}
          </div>
        </form>

        {formError && <Notice tone="error">{formError}</Notice>}
      </Card>

      {result && result.proposals.length === 0 && (
        <Card tone="soft" radius="xl" className="space-y-3">
          <div className="flex items-start gap-3">
            <Mascot mood="resting" size={44} />
            <div className="space-y-2">
              <h3 className="text-sm font-bold text-[var(--sm-ink)]">
                {t("behind.emptyTitle")}
              </h3>
              <p className="text-xs leading-relaxed text-[var(--sm-ink-muted)]">
                {t("behind.emptyDesc", [result.allowedStartMonths.join(", ")])}
              </p>
              <Notice tone="info">{t("sensitive.akpkLine")}</Notice>
            </div>
          </div>
        </Card>
      )}

      {result && result.proposals.length > 0 && (
        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
          <Card radius="xl" className="space-y-3 lg:col-span-7">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-base font-bold text-[var(--sm-ink)]">
                {t("behind.proposalsTitle", [result.proposals.length])}
              </h3>
              <span className="sm-num text-xs text-[var(--sm-ink-muted)]">
                {t("behind.overduePrefix", [
                  formatSenToRM(result.overdueAmountSen),
                ])}
              </span>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {result.proposals.map((proposal, idx) => {
                const isSelected =
                  selectedProposal?.purchase.month === proposal.purchase.month &&
                  selectedProposal.term === proposal.term;
                const firstAffected = proposal.schedule.months.find(
                  (m) => m.purchaseOutflowSen > 0,
                );
                return (
                  <article
                    key={`${proposal.purchase.month}-${proposal.term}`}
                    className={`flex flex-col justify-between gap-3 rounded-2xl border p-3.5 text-xs ${
                      isSelected
                        ? "border-[var(--sm-accent)] bg-[var(--sm-accent-soft)]/50"
                        : "border-[var(--sm-border)] bg-[var(--sm-surface-soft)]"
                    }`}
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="rounded-full border border-[var(--sm-accent-border)] bg-[var(--sm-accent-soft)] px-2 py-0.5 text-[11px] font-bold text-[var(--sm-accent-soft-ink)]">
                          #{idx + 1} ·{" "}
                          {proposal.term === 1
                            ? t("behind.cashBadge")
                            : t("behind.monthsBadge", [proposal.term])}
                        </span>
                        <span className="sm-num font-semibold text-[var(--sm-ink)]">
                          {t("behind.startPrefix", [proposal.purchase.month])}
                        </span>
                      </div>

                      <p className="sm-num font-bold text-[var(--sm-ink)]">
                        {proposal.term === 1
                          ? t("behind.lumpSumSuffix", [
                              formatSenToRM(proposal.purchase.amountSen),
                            ])
                          : t("behind.instalmentLine", [
                              formatSenToRM(
                                firstAffected?.purchaseOutflowSen ?? 0,
                              ),
                              proposal.term,
                            ])}
                      </p>

                      {proposal.tightMonths.length > 0 ? (
                        <div className="flex flex-wrap items-center gap-1 pt-0.5">
                          <span className="font-medium text-[var(--sm-amber-ink)]">
                            {t("behind.tightAmberLabel")}
                          </span>
                          {proposal.tightMonths.map((tm) => (
                            <span
                              key={tm}
                              className="sm-num rounded-full border border-[var(--sm-amber-border)] bg-[var(--sm-amber-bg)] px-2 py-0.5 text-[10px] font-semibold text-[var(--sm-amber-ink)]"
                            >
                              {tm}
                            </span>
                          ))}
                        </div>
                      ) : (
                        <p className="font-semibold text-[var(--sm-green-ink)]">
                          {t("behind.allGreenLabel")}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {onPreviewProposal && (
                        <Button
                          type="button"
                          variant="secondary"
                          compact
                          onClick={() =>
                            onPreviewProposal({
                              schedule: proposal.schedule,
                              purchase: proposal.purchase,
                            })
                          }
                        >
                          {t("behind.previewBtn")}
                        </Button>
                      )}
                      <Button
                        type="button"
                        variant="primary"
                        compact
                        disabled={draftBusy}
                        onClick={() => void handleDraftForProposal(proposal)}
                      >
                        {t("behind.draftLetterBtn")}
                      </Button>
                    </div>
                  </article>
                );
              })}
            </div>
          </Card>

          <Card radius="xl" className="space-y-3 lg:col-span-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-base font-bold text-[var(--sm-ink)]">
                {t("behind.letterCardTitle")}
              </h3>
              <ProvenanceBadge provenance={draftProvenance} />
            </div>

            <p className="text-xs text-[var(--sm-ink-muted)]">
              {t("behind.placeholdersNote")}
            </p>

            <details className="rounded-xl border border-[var(--sm-border)] bg-[var(--sm-surface-soft)] p-3 text-xs">
              <summary className="cursor-pointer font-semibold text-[var(--sm-ink)]">
                {t("behind.feeSummaryToggle")}
              </summary>
              <div className="mt-2.5 space-y-2">
                <textarea
                  rows={2}
                  aria-label={t("behind.termsAria")}
                  value={termsText}
                  onChange={(e) => setTermsText(e.target.value)}
                  placeholder={t("behind.termsPlaceholder")}
                  className="sm-input w-full resize-y text-xs"
                />
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    variant="secondary"
                    compact
                    disabled={feeBusy}
                    onClick={() => void handleVerifyTermsFee()}
                  >
                    {feeBusy
                      ? t("behind.scanningBtn")
                      : t("behind.scanTermsBtn")}
                  </Button>
                  <ProvenanceBadge provenance={feeProvenance} />
                </div>
                {feeNote && (
                  <p className="text-[11px] text-[var(--sm-ink-muted)]">
                    {feeNote}
                  </p>
                )}
              </div>
            </details>

            {draftNote && <Notice tone="info">{draftNote}</Notice>}

            <textarea
              rows={8}
              aria-label={t("behind.letterAria")}
              value={draftText}
              onChange={(e) => {
                setDraftText(e.target.value);
                setCopiedNotice(false);
              }}
              placeholder={t("behind.letterPlaceholder")}
              className="sm-input w-full resize-y leading-relaxed"
            />

            <div className="flex flex-wrap items-center gap-3">
              <Button
                type="button"
                variant="secondary"
                compact
                disabled={!draftText.trim()}
                onClick={() => void handleCopy()}
              >
                {t("behind.copyDraftBtn")}
              </Button>
              {copiedNotice && (
                <span className="text-xs font-semibold text-[var(--sm-green-ink)]">
                  {t("common.copied")}
                </span>
              )}
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}
