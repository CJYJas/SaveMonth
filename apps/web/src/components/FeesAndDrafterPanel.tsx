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
  const [termsText, setTermsText] = useState(
    "A late payment fee of RM10 applies if payment is received after the due date.",
  );
  const [feeResult, setFeeResult] = useState<FeeAnalysisResult | null>(
    initialFeeResult,
  );
  const [feeError, setFeeError] = useState<string | null>(null);
  const [feeBusy, setFeeBusy] = useState(false);

  const [issuer, setIssuer] = useState("");
  const [draftText, setDraftText] = useState(initialDraftText);
  const [draftNote, setDraftNote] = useState<string | null>(null);
  const [draftProvenance, setDraftProvenance] = useState<
    CompletionProvenance | undefined
  >(initialDraftProvenance);
  const [draftBusy, setDraftBusy] = useState(false);
  const [copiedNotice, setCopiedNotice] = useState(false);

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
    if (!draftText.trim() || typeof navigator === "undefined" || !navigator.clipboard) {
      return;
    }
    await navigator.clipboard.writeText(draftText);
    setCopiedNotice(true);
  }

  return (
    <section className="rounded-lg border border-slate-200 bg-white p-5 shadow-xs space-y-6">
      <div>
        <h2 className="text-lg font-semibold text-slate-900">
          Terms Fee Flags &amp; Restructuring Drafter
        </h2>
        <p className="mt-1 text-xs text-slate-600">
          Checks prove the text exists, not that the model understood it.
        </p>

        <div className="mt-3 space-y-2">
          <textarea
            rows={3}
            aria-label="Terms and conditions text"
            value={termsText}
            onChange={(e) => setTermsText(e.target.value)}
            className="w-full rounded border border-slate-300 px-3 py-2 text-xs text-slate-900"
          />
          <button
            type="button"
            disabled={feeBusy}
            onClick={handleAnalyzeFees}
            className="rounded bg-slate-900 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50"
          >
            {feeBusy ? "Checking clauses..." : "Flag Fees in Terms"}
          </button>
          {feeError && <p className="text-xs text-red-700">{feeError}</p>}
        </div>

        {feeResult && (
          <div className="mt-3 space-y-2">
            {feeResult.provenance && (
              <div>
                <ProvenanceBadge provenance={feeResult.provenance} />
              </div>
            )}
            {feeResult.verifiedFees.map((fee, idx) => (
              <div
                key={`${fee.name}-${idx}`}
                className="rounded border border-slate-200 bg-slate-50 p-3 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 font-semibold text-slate-900">
                  <span>{fee.name}</span>
                  <span>
                    {fee.amountSen !== undefined
                      ? formatSenToRM(fee.amountSen)
                      : `${fee.percent}%`}
                  </span>
                </div>
                <p className="mt-1 text-slate-700">
                  <span className="font-medium">Condition: </span>
                  {fee.condition}
                </p>
                <blockquote className="mt-1.5 border-l-2 border-slate-400 pl-2 text-slate-800">
                  {fee.quote}
                </blockquote>
              </div>
            ))}
            {feeResult.rejectedFees.length > 0 && (
              <p className="rounded bg-amber-50 px-3 py-2 text-xs text-amber-900">
                Rejected {feeResult.rejectedFees.length} unverified fee claim(s)
                whose quote or figure did not match the pasted text.
              </p>
            )}
          </div>
        )}
      </div>

      <div className="border-t border-slate-200 pt-5">
        <h3 className="text-sm font-semibold text-slate-900">
          Hardship / Restructuring Request Drafter
        </h3>
        <p className="mt-1 text-xs text-slate-600">
          Review and edit the draft below before copying. SafeMonth never sends
          messages for you.
        </p>

        <div className="mt-3 flex flex-wrap gap-2">
          <input
            type="text"
            value={issuer}
            onChange={(e) => setIssuer(e.target.value)}
            placeholder="Issuer name (optional)"
            className="min-w-48 flex-1 rounded border border-slate-300 px-3 py-1.5 text-xs text-slate-900"
          />
          <button
            type="button"
            disabled={draftBusy}
            onClick={handleDraftLetter}
            className="rounded bg-slate-900 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50"
          >
            {draftBusy ? "Drafting..." : "Draft Restructuring Letter"}
          </button>
        </div>

        {(draftNote || draftProvenance) && (
          <div className="mt-2 flex flex-wrap items-center gap-2">
            {draftNote && (
              <p className="text-xs text-slate-600">{draftNote}</p>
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
          className="mt-3 w-full rounded border border-slate-300 px-3 py-2 text-xs text-slate-900"
        />

        <div className="mt-2 flex items-center gap-3">
          <button
            type="button"
            disabled={!draftText.trim()}
            onClick={handleCopy}
            className="rounded border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-50"
          >
            Copy Edited Draft
          </button>
          {copiedNotice && (
            <span className="text-xs text-emerald-700">
              Copied to clipboard.
            </span>
          )}
        </div>
      </div>
    </section>
  );
}
