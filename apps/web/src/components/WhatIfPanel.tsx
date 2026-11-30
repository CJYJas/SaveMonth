import { useState } from "react";
import type { Plan, Schedule, Setup } from "@safemonth/core";
import {
  type FixRedMonthResult,
  type RoleRouting,
  runFixRedMonthAgent,
  runWhatIfAgent,
  type VerifiedFix,
  type WhatIfResult,
} from "@safemonth/ai";
import type { AppMode } from "../auth/AuthControls";
import {
  createSampleRouting,
  SAMPLE_DEMO_PURCHASE_QUESTION,
} from "../sample/sampleFlow";
import { FixTraceView } from "./FixTraceView";
import { ProvenanceBadge } from "./ProvenanceBadge";

interface WhatIfPanelProps {
  setup: Setup | null;
  plans: readonly Plan[];
  routing: RoleRouting | null;
  mode: AppMode;
  activeResult: WhatIfResult | null;
  activeSchedule?: Schedule | null;
  fixResult?: FixRedMonthResult | null;
  onResult: (result: WhatIfResult) => void;
  onFixResult?: (result: FixRedMonthResult) => void;
  onApplyFix?: (fix: VerifiedFix) => void;
  onClearResult: () => void;
}

export function WhatIfPanel({
  setup,
  plans,
  routing,
  mode,
  activeResult,
  activeSchedule,
  fixResult,
  onResult,
  onFixResult,
  onApplyFix,
  onClearResult,
}: WhatIfPanelProps) {
  const [question, setQuestion] = useState("");
  const [busy, setBusy] = useState(false);
  const [fixBusy, setFixBusy] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const hasRedMonth = Boolean(
    activeSchedule?.months.some((m) => m.status === "red"),
  );

  async function handleFixIt() {
    setErrorBanner(null);
    const activeRouting =
      mode === "sample" ? createSampleRouting("fix") : routing;
    if (!activeRouting) {
      setErrorBanner(
        "Switch to Sample mode or sign in for Live mode to run Fix it.",
      );
      return;
    }
    if (!setup) {
      setErrorBanner("Apply your Monthly Setup first.");
      return;
    }

    setFixBusy(true);
    try {
      const res = await runFixRedMonthAgent({
        setup,
        plans,
        ...(activeResult?.simulatedPurchase
          ? { purchase: activeResult.simulatedPurchase }
          : {}),
        routing: activeRouting,
      });
      onFixResult?.(res);
    } catch (err) {
      const code = err instanceof Error ? err.message : "unknown";
      setErrorBanner(
        code === "quota_exceeded"
          ? "Daily AI call quota reached. Your local schedule remains available."
          : "Could not run Fix it right now. Your schedule is unchanged.",
      );
    } finally {
      setFixBusy(false);
    }
  }

  async function runQuery(queryText: string) {
    setErrorBanner(null);

    const activeRouting =
      mode === "sample" ? createSampleRouting("whatIf") : routing;
    if (!activeRouting) {
      setErrorBanner(
        "Live AI sign-in is unavailable right now. Switch to Sample mode or sign in with Clerk.",
      );
      return;
    }
    if (!setup) {
      setErrorBanner("Apply your Monthly Setup first before asking a what-if.");
      return;
    }
    if (!queryText.trim()) {
      setErrorBanner("Enter a what-if question first.");
      return;
    }

    setBusy(true);
    try {
      const res = await runWhatIfAgent({
        question: queryText.trim(),
        setup,
        plans,
        routing: activeRouting,
      });
      onResult(res);
    } catch (err) {
      const code = err instanceof Error ? err.message : "unknown";
      if (code === "quota_exceeded") {
        setErrorBanner(
          "Daily AI call quota reached. Your local schedule remains available.",
        );
      } else if (code === "provider_not_configured") {
        setErrorBanner(
          "Live AI provider is not configured on the server yet.",
        );
      } else if (code === "capability_not_verified") {
        setErrorBanner(
          "Live AI model capability is not verified yet. Use Sample mode or run pnpm probe:ilmu.",
        );
      } else {
        setErrorBanner(
          "Could not complete the what-if check right now. Your baseline schedule is unchanged.",
        );
      }
    } finally {
      setBusy(false);
    }
  }

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void runQuery(question);
  }

  return (
    <section className="rounded-lg border border-slate-200 bg-white p-5 shadow-xs">
      <h2 className="text-lg font-semibold text-slate-900">Ask a What-If</h2>
      <p className="mt-1 text-sm text-slate-600">
        Ask about a purchase in English or Bahasa Malaysia. Every figure and
        month is verified by deterministic engine code.
      </p>

      <form onSubmit={handleSubmit} className="mt-4 flex flex-wrap gap-3">
        <input
          type="text"
          aria-label="What-if question"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="Can I buy a RM3,000 laptop in March?"
          className="min-w-64 flex-1 rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
        />
        <button
          type="submit"
          disabled={busy}
          className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
        >
          {busy ? "Checking..." : "Check Affordability"}
        </button>
        {mode === "sample" && (
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setQuestion(SAMPLE_DEMO_PURCHASE_QUESTION);
              void runQuery(SAMPLE_DEMO_PURCHASE_QUESTION);
            }}
            className="rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-50"
          >
            Run Sample Laptop What-If
          </button>
        )}
      </form>

      {errorBanner && (
        <p className="mt-3 rounded-md bg-red-50 px-3 py-2 text-xs text-red-700">
          {errorBanner}
        </p>
      )}

      {activeResult && (
        <div className="mt-4 rounded-md border border-slate-200 bg-slate-50 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded bg-emerald-100 px-2 py-0.5 text-xs font-medium text-emerald-800">
                {activeResult.usedFallbackTemplate
                  ? "Verified engine template (ungrounded model output rejected)"
                  : "Verified against core"}
              </span>
              <ProvenanceBadge provenance={activeResult.provenance} />
            </div>
            <button
              type="button"
              onClick={onClearResult}
              className="text-xs font-medium text-slate-700 underline hover:text-slate-900"
            >
              Clear What-If
            </button>
          </div>
          <p className="mt-2 text-sm text-slate-900">
            {activeResult.explanation}
          </p>
        </div>
      )}

      {hasRedMonth && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-md border border-red-200 bg-red-50 px-4 py-3">
          <span className="text-xs font-medium text-red-900">
            Your 12-month schedule has at least one red month.
          </span>
          <button
            type="button"
            disabled={fixBusy}
            onClick={handleFixIt}
            className="rounded-md bg-red-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-red-800 disabled:opacity-50"
          >
            {fixBusy ? "Finding verified fixes..." : "Fix it"}
          </button>
        </div>
      )}

      {fixResult && onApplyFix && (
        <FixTraceView result={fixResult} onPreviewFix={onApplyFix} />
      )}
    </section>
  );
}
