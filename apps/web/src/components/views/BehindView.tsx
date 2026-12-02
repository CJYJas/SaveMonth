import { useState } from "react";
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
import { createSampleRouting } from "../../sample/sampleFlow";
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
}: BehindViewProps) {
  const [overdueInput, setOverdueInput] = useState(initialOverdueInput);
  const [lateCountInput, setLateCountInput] = useState(
    initialLateInstalmentsInput,
  );
  const [issuer, setIssuer] = useState("");
  const [overdueSen, setOverdueSen] = useState<number | null>(
    initialResult?.overdueAmountSen ?? null,
  );
  const [lateCount, setLateCount] = useState<number | undefined>(undefined);
  const [result, setResult] = useState<BehindSolveResult | null>(initialResult);
  const [selectedProposal, setSelectedProposal] =
    useState<BehindProposal | null>(initialResult?.proposals[0] ?? null);
  const [formError, setFormError] = useState<string | null>(null);

  const [termsText, setTermsText] = useState("");
  const [verifiedFees, setVerifiedFees] = useState<VerifiedFee[]>([]);
  const [feeProvenance, setFeeProvenance] = useState<
    CompletionProvenance | undefined
  >(undefined);
  const [feeBusy, setFeeBusy] = useState(false);
  const [feeNote, setFeeNote] = useState<string | null>(null);

  const [draftText, setDraftText] = useState(initialDraftText);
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
      setFormError(
        "Apply your Monthly Setup in Settings first so SafeMonth can check your cash flow.",
      );
      return;
    }

    const parsedAmount = normaliseMoney(rawAmount);
    if (!parsedAmount.ok || parsedAmount.value <= 0) {
      setFormError(
        "Enter a valid positive overdue amount in RM (e.g. RM1,000 or 1000.00).",
      );
      return;
    }

    let parsedLate: number | undefined;
    if (rawLateCount.trim()) {
      const n = Number(rawLateCount.trim());
      if (!Number.isInteger(n) || n <= 0) {
        setFormError(
          "Late instalments must be a whole positive number, or leave it blank.",
        );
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
      setFeeNote("Paste T&C text first to check verified late-fee clauses.");
      return;
    }
    const activeRouting =
      mode === "sample" ? createSampleRouting("fees") : routing;
    if (!activeRouting) {
      setFeeNote("Switch to Sample mode or sign in for Live mode to scan T&Cs.");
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
          ? `Verified ${analyzed.verifiedFees.length} T&C clause(s).`
          : "No verified fee clause matched the pasted text; no late fee will be assumed.",
      );
    } catch {
      setFeeNote("Could not scan T&Cs right now; no late fee will be assumed.");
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
      setDraftNote("Switch to Sample mode or sign in for Live mode to draft.");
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
          ? "Generated from verified engine catch-up template."
          : "Grounded against verified schedule figures. Edit before copying.",
      );
    } catch {
      setDraftNote("Could not draft the catch-up letter right now.");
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
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-[var(--sm-ink)] sm:text-lg">
              I&apos;m Behind — Catch-Up Planner
            </h2>
            <p className="text-xs text-[var(--sm-ink-muted)]">
              Explore catch-up spreads across {setup ? `${setup.startMonth}..+2` : "the next 3 months"} without pushing months into the red.
            </p>
          </div>
          {!setup && onOpenSettings && (
            <Button
              type="button"
              variant="secondary"
              compact
              onClick={onOpenSettings}
            >
              Open Budget Setup
            </Button>
          )}
        </div>

        {/* Always visible above the fold on 360px screens */}
        <Notice tone="warning">
          <span className="font-bold">
            These options are proposals, not agreed arrangements
          </span>{" "}
          — the issuer decides whether to accept. SafeMonth never estimates late
          fees or asks for account numbers or IDs.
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
              Overdue amount (RM)
            </label>
            <input
              id="behind-overdue"
              type="text"
              value={overdueInput}
              onChange={(e) => setOverdueInput(e.target.value)}
              placeholder="e.g. RM 1,000.00"
              className="sm-input mt-1 w-full"
            />
          </div>

          <div>
            <label
              htmlFor="behind-late-count"
              className="block text-xs font-semibold text-[var(--sm-ink)]"
            >
              Instalments overdue (optional)
            </label>
            <input
              id="behind-late-count"
              type="text"
              inputMode="numeric"
              value={lateCountInput}
              onChange={(e) => setLateCountInput(e.target.value)}
              placeholder="Optional count (e.g. 2)"
              className="sm-input mt-1 w-full"
            />
          </div>

          <div>
            <label
              htmlFor="behind-issuer"
              className="block text-xs font-semibold text-[var(--sm-ink)]"
            >
              Issuer / provider label (optional)
            </label>
            <input
              id="behind-issuer"
              type="text"
              value={issuer}
              onChange={(e) => setIssuer(e.target.value)}
              placeholder="e.g. Card Issuer Team"
              className="sm-input mt-1 w-full"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2 sm:col-span-3">
            <Button type="submit" variant="primary" compact>
              Find Catch-Up Options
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
                  Sample RM1,000 Overdue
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
                  Sample RM5,000 (Empty State)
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
                No catch-up plan fits without a red month
              </h3>
              <p className="text-xs leading-relaxed text-[var(--sm-ink-muted)]">
                Across {result.allowedStartMonths.join(", ")} (cash, 3, 6, or 12
                months), every catch-up schedule leaves at least one affected
                month below RM 0.00.
              </p>
              <Notice tone="info">{AKPK_COUNSELLING_NOTICE}</Notice>
            </div>
          </div>
        </Card>
      )}

      {result && result.proposals.length > 0 && (
        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
          <Card radius="xl" className="space-y-3 lg:col-span-7">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-base font-bold text-[var(--sm-ink)]">
                Proposed Catch-Up Options ({result.proposals.length})
              </h3>
              <span className="sm-num text-xs text-[var(--sm-ink-muted)]">
                Overdue: {formatSenToRM(result.overdueAmountSen)}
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
                            ? "Cash"
                            : `${proposal.term} months`}
                        </span>
                        <span className="sm-num font-semibold text-[var(--sm-ink)]">
                          Start {proposal.purchase.month}
                        </span>
                      </div>

                      <p className="sm-num font-bold text-[var(--sm-ink)]">
                        {proposal.term === 1
                          ? `${formatSenToRM(proposal.purchase.amountSen)} lump sum`
                          : `${formatSenToRM(firstAffected?.purchaseOutflowSen ?? 0)}/mo × ${proposal.term}`}
                      </p>

                      {proposal.tightMonths.length > 0 ? (
                        <div className="flex flex-wrap items-center gap-1 pt-0.5">
                          <span className="font-medium text-[var(--sm-amber-ink)]">
                            Tight (amber):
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
                          All affected months stay green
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
                          Preview
                        </Button>
                      )}
                      <Button
                        type="button"
                        variant="primary"
                        compact
                        disabled={draftBusy}
                        onClick={() => void handleDraftForProposal(proposal)}
                      >
                        Draft Letter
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
                Catch-Up Request Letter
              </h3>
              <ProvenanceBadge provenance={draftProvenance} />
            </div>

            <p className="text-xs text-[var(--sm-ink-muted)]">
              Uses placeholders (<code>[Your name]</code>,{" "}
              <code>[Account number]</code>). Review and edit before copying.
              SafeMonth never sends messages for you.
            </p>

            <details className="rounded-xl border border-[var(--sm-border)] bg-[var(--sm-surface-soft)] p-3 text-xs">
              <summary className="cursor-pointer font-semibold text-[var(--sm-ink)]">
                Optional: Verify late-fee clause from T&amp;Cs (never estimated)
              </summary>
              <div className="mt-2.5 space-y-2">
                <textarea
                  rows={2}
                  aria-label="Optional terms text for fee verification"
                  value={termsText}
                  onChange={(e) => setTermsText(e.target.value)}
                  placeholder="Paste issuer T&C text if you want a verified fee quote cited..."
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
                    {feeBusy ? "Scanning..." : "Verify Fee Clause"}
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
              aria-label="Editable catch-up request letter"
              value={draftText}
              onChange={(e) => {
                setDraftText(e.target.value);
                setCopiedNotice(false);
              }}
              placeholder="Select a catch-up proposal and click Draft Letter to generate a grounded template with placeholders..."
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
                Copy Edited Draft
              </Button>
              {copiedNotice && (
                <span className="text-xs font-semibold text-[var(--sm-green-ink)]">
                  Copied to clipboard.
                </span>
              )}
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}
