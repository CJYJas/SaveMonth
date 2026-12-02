import { useState } from "react";
import type { Plan, Setup } from "@safemonth/core";
import {
  analyzeFees,
  type CompletionProvenance,
  draftHardshipLetter,
  type FeeAnalysisResult,
  type RoleRouting,
} from "@safemonth/ai";
import feeKb from "../../../../data/fee-knowledge-base.json";
import type { AppMode } from "../auth/AuthControls";
import { formatSenToRM } from "../format";
import { createSampleRouting } from "../sample/sampleFlow";
import { ProvenanceBadge } from "./ProvenanceBadge";
import { Button, Card, Notice } from "./ui";

interface FeeCheckerCardProps {
  routing: RoleRouting | null;
  mode: AppMode;
  initialFeeResult?: FeeAnalysisResult | null;
  planName?: string;
  onClose?: () => void;
}

/**
 * Terms Fee Flags checker card — shows verified quoted clauses and conditions only.
 */
export const SAMPLE_BNPL_TERMS_CLAUSE =
  "A late payment fee of RM10 applies if payment is received after the due date. Repeated missed instalments may incur an RM25 reactivation charge until overdue amounts are cleared.";

export function FeeCheckerCard({
  routing,
  mode,
  initialFeeResult = null,
  planName,
  onClose,
}: FeeCheckerCardProps) {
  const [termsText, setTermsText] = useState("");
  const [feeResult, setFeeResult] = useState<FeeAnalysisResult | null>(
    initialFeeResult,
  );
  const [feeError, setFeeError] = useState<string | null>(null);
  const [feeBusy, setFeeBusy] = useState(false);

  async function handleAnalyzeFees() {
    setFeeError(null);
    const activeRouting =
      mode === "sample" ? createSampleRouting("fees") : routing;
    if (!activeRouting) {
      setFeeError("Switch to Sample mode or sign in for Live mode.");
      return;
    }
    if (!termsText.trim()) {
      setFeeError("Paste terms text first.");
      return;
    }

    setFeeBusy(true);
    try {
      const res = await analyzeFees({
        termsText,
        routing: activeRouting,
        knowledgeBase: feeKb.entries,
      });
      setFeeResult(res);
    } catch {
      setFeeError("Could not analyze terms right now.");
    } finally {
      setFeeBusy(false);
    }
  }

  return (
    <Card radius="xl" className="space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-lg font-bold text-[var(--sm-ink)]">
            {planName ? `Terms Fee Flags — ${planName}` : "Terms Fee Flags"}
          </h2>
          <p className="mt-1 text-xs text-[var(--sm-ink-muted)]">
            Checks prove the text exists, not that the model understood it.
          </p>
        </div>
        {onClose && (
          <Button type="button" variant="ghost" compact onClick={onClose}>
            Close
          </Button>
        )}
      </div>

      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-medium text-[var(--sm-ink-muted)]">
            Paste your plan&apos;s Terms &amp; Conditions text below
          </span>
          <button
            type="button"
            onClick={() => {
              setTermsText(SAMPLE_BNPL_TERMS_CLAUSE);
              setFeeError(null);
            }}
            className="rounded-full border border-[var(--sm-border)] bg-[var(--sm-surface-soft)] px-2.5 py-1 text-[11px] font-medium text-[var(--sm-ink-muted)] hover:border-[var(--sm-border-strong)] hover:text-[var(--sm-ink)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sm-accent)]"
          >
            Try sample T&amp;C
          </button>
        </div>
        <textarea
          rows={4}
          aria-label="Terms and conditions text"
          value={termsText}
          onChange={(e) => setTermsText(e.target.value)}
          placeholder="e.g. A late payment fee of RM10 applies if payment is received after the due date."
          className="sm-input w-full resize-y"
        />
        <Button
          type="button"
          variant="primary"
          compact
          disabled={feeBusy || !termsText.trim()}
          onClick={handleAnalyzeFees}
        >
          {feeBusy ? "Checking clauses..." : "Flag Fees in Terms"}
        </Button>
        {feeError && <Notice tone="error">{feeError}</Notice>}
      </div>

      {feeResult && (
        <div className="space-y-2.5 pt-1">
          {feeResult.provenance && (
            <div>
              <ProvenanceBadge provenance={feeResult.provenance} />
            </div>
          )}
          {feeResult.verifiedFees.map((fee, idx) => (
            <div
              key={`${fee.name}-${idx}`}
              className="sm-fade-up rounded-2xl border border-[var(--sm-border)] bg-[var(--sm-surface-soft)] p-3.5 text-xs"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 font-bold text-[var(--sm-ink)]">
                <span>{fee.name}</span>
                <span className="sm-num rounded-full border border-[var(--sm-border-strong)] bg-[var(--sm-surface)] px-2.5 py-0.5">
                  {fee.amountSen !== undefined
                    ? formatSenToRM(fee.amountSen)
                    : `${fee.percent}%`}
                </span>
              </div>
              <p className="mt-1.5 text-[var(--sm-ink-muted)]">
                <span className="font-semibold text-[var(--sm-ink)]">
                  Condition:{" "}
                </span>
                {fee.condition}
              </p>
              <blockquote className="mt-2 rounded-r-xl border-l-3 border-[var(--sm-accent)] bg-[var(--sm-surface)] py-1.5 pl-3 pr-2 text-[var(--sm-ink)]">
                {fee.quote}
              </blockquote>
            </div>
          ))}
          {feeResult.rejectedFees.length > 0 && (
            <Notice tone="warning">
              Rejected {feeResult.rejectedFees.length} unverified fee claim(s)
              whose quote or figure did not match the pasted text.
            </Notice>
          )}
        </div>
      )}
    </Card>
  );
}

interface HardshipLetterCardProps {
  setup: Setup | null;
  plans: readonly Plan[];
  routing: RoleRouting | null;
  mode: AppMode;
  initialDraftText?: string;
  initialDraftProvenance?: CompletionProvenance;
  onClose?: () => void;
}

/**
 * Editable hardship/restructuring letter drafter grounded against core schedule figures.
 * Shown as a next step after Fix it or I'm Behind results. SafeMonth never sends messages.
 */
export function HardshipLetterCard({
  setup,
  plans,
  routing,
  mode,
  initialDraftText = "",
  initialDraftProvenance,
  onClose,
}: HardshipLetterCardProps) {
  const [issuer, setIssuer] = useState("");
  const [draftText, setDraftText] = useState(initialDraftText);
  const [draftNote, setDraftNote] = useState<string | null>(null);
  const [draftProvenance, setDraftProvenance] = useState<
    CompletionProvenance | undefined
  >(initialDraftProvenance);
  const [draftBusy, setDraftBusy] = useState(false);
  const [copiedNotice, setCopiedNotice] = useState(false);

  async function handleDraftLetter() {
    setDraftNote(null);
    setCopiedNotice(false);
    if (!setup) {
      setDraftNote("Apply Monthly Setup first so schedule figures exist.");
      return;
    }
    const activeRouting =
      mode === "sample" ? createSampleRouting("drafter") : routing;
    if (!activeRouting) {
      setDraftNote("Switch to Sample mode or sign in for Live mode.");
      return;
    }

    setDraftBusy(true);
    try {
      const res = await draftHardshipLetter({
        setup,
        plans,
        ...(issuer.trim() ? { issuer: issuer.trim() } : {}),
        routing: activeRouting,
      });
      setDraftText(res.draftText);
      setDraftProvenance(res.provenance);
      setDraftNote(
        res.usedFallbackTemplate
          ? "Generated from deterministic engine template (ungrounded model output rejected)."
          : "Grounded against verified schedule figures. Edit before copying.",
      );
    } catch {
      setDraftNote("Could not generate draft right now.");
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
    <Card radius="xl" className="space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="text-lg font-bold text-[var(--sm-ink)]">
            Hardship / Restructuring Request Drafter
          </h3>
          <p className="mt-1 text-xs text-[var(--sm-ink-muted)]">
            Review and edit the draft below before copying. SafeMonth never sends
            messages for you.
          </p>
        </div>
        {onClose && (
          <Button type="button" variant="ghost" compact onClick={onClose}>
            Close
          </Button>
        )}
      </div>

      <div className="flex flex-wrap gap-2.5">
        <input
          type="text"
          value={issuer}
          onChange={(e) => setIssuer(e.target.value)}
          placeholder="Issuer name (optional)"
          className="sm-input min-w-0 flex-1 basis-48"
        />
        <Button
          type="button"
          variant="primary"
          compact
          disabled={draftBusy}
          onClick={handleDraftLetter}
        >
          {draftBusy ? "Drafting..." : "Draft Restructuring Letter"}
        </Button>
      </div>

      {(draftNote || draftProvenance) && (
        <div className="flex flex-wrap items-center gap-2">
          {draftNote && (
            <p className="text-xs font-medium text-[var(--sm-ink-muted)]">
              {draftNote}
            </p>
          )}
          <ProvenanceBadge provenance={draftProvenance} />
        </div>
      )}

      <textarea
        rows={6}
        aria-label="Editable restructuring letter draft"
        value={draftText}
        onChange={(e) => {
          setDraftText(e.target.value);
          setCopiedNotice(false);
        }}
        placeholder="Your grounded draft will appear here for editing..."
        className="sm-input w-full resize-y leading-relaxed"
      />

      <div className="flex flex-wrap items-center gap-3">
        <Button
          type="button"
          variant="secondary"
          compact
          disabled={!draftText.trim()}
          onClick={handleCopy}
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
  );
}

interface FeesAndDrafterPanelProps {
  setup: Setup | null;
  plans: readonly Plan[];
  routing: RoleRouting | null;
  mode: AppMode;
  initialFeeResult?: FeeAnalysisResult | null;
  initialDraftText?: string;
  initialDraftProvenance?: CompletionProvenance;
}

export function FeesAndDrafterPanel({
  setup,
  plans,
  routing,
  mode,
  initialFeeResult = null,
  initialDraftText = "",
  initialDraftProvenance,
}: FeesAndDrafterPanelProps) {
  return (
    <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
      <FeeCheckerCard
        routing={routing}
        mode={mode}
        initialFeeResult={initialFeeResult}
      />
      <HardshipLetterCard
        setup={setup}
        plans={plans}
        routing={routing}
        mode={mode}
        initialDraftText={initialDraftText}
        {...(initialDraftProvenance ? { initialDraftProvenance } : {})}
      />
    </div>
  );
}
