import { useState } from "react";
import {
  type Constraint,
  type InterestByTermSen,
  normaliseMoney,
  type Plan,
  type Purchase,
  type Schedule,
  type Setup,
  solvePurchase,
  type SolveResult,
} from "@safemonth/core";
import {
  type CompletionProvenance,
  parseConstraints,
  type RoleRouting,
} from "@safemonth/ai";
import type { AppMode } from "../auth/AuthControls";
import { formatSenToRM } from "../format";
import { createSampleRouting } from "../sample/sampleFlow";
import { ProvenanceBadge } from "./ProvenanceBadge";
import { Button, Card, Notice } from "./ui";
import { VoiceInputButton } from "./VoiceInputButton";

interface ConstraintSolverPanelProps {
  setup: Setup | null;
  plans: readonly Plan[];
  routing: RoleRouting | null;
  mode: AppMode;
  initialConstraints?: Constraint[];
  initialNotUnderstood?: string[];
  initialResult?: SolveResult | null;
  initialProvenance?: CompletionProvenance;
  onPreviewOption: (option: { schedule: Schedule; purchase: Purchase }) => void;
  onTranscribeAudio?: (audio: Blob) => Promise<{
    text: string;
    provenance?: CompletionProvenance;
  }>;
}

function formatConstraintChip(
  constraint: Constraint,
  bufferSen: number,
): string {
  switch (constraint.type) {
    case "no_new_instalments":
      return "Cash only (no new instalments)";
    case "protect_savings": {
      const totalSpare = bufferSen + constraint.amountSen;
      return `Keep at least ${formatSenToRM(totalSpare)} spare in affected months`;
    }
    case "max_outflow_in_month":
      return `Max total outflow in ${constraint.month}: ${formatSenToRM(constraint.amountSen)}`;
    case "max_instalment_term":
      return `Max instalment term: ${constraint.n} months`;
  }
}

export function ConstraintSolverPanel({
  setup,
  plans,
  routing,
  mode,
  initialConstraints = [],
  initialNotUnderstood = [],
  initialResult = null,
  initialProvenance,
  onPreviewOption,
  onTranscribeAudio,
}: ConstraintSolverPanelProps) {
  const [purchaseName, setPurchaseName] = useState("Laptop");
  const [purchaseAmount, setPurchaseAmount] = useState("RM3,000");
  const [interest3, setInterest3] = useState("");
  const [interest6, setInterest6] = useState("");
  const [interest12, setInterest12] = useState("");
  const [constraintInput, setConstraintInput] = useState("");
  const [constraints, setConstraints] =
    useState<Constraint[]>(initialConstraints);
  const [notUnderstood, setNotUnderstood] =
    useState<string[]>(initialNotUnderstood);
  const [result, setResult] = useState<SolveResult | null>(initialResult);
  const [parseProvenance, setParseProvenance] = useState<
    CompletionProvenance | undefined
  >(initialProvenance);
  const [busy, setBusy] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  async function handleParseConstraints() {
    setErrorBanner(null);
    if (!setup) {
      setErrorBanner("Apply Monthly Setup before parsing constraints.");
      return;
    }
    if (!constraintInput.trim()) {
      setConstraints([]);
      setNotUnderstood([]);
      return;
    }
    const activeRouting =
      mode === "sample" ? createSampleRouting("constraints") : routing;
    if (!activeRouting) {
      setErrorBanner(
        "Switch to Sample mode or sign in for Live mode to parse natural-language constraints.",
      );
      return;
    }

    setBusy(true);
    try {
      const parsed = await parseConstraints({
        text: constraintInput,
        setup,
        routing: activeRouting,
      });
      setConstraints(parsed.constraints);
      setNotUnderstood(parsed.notUnderstood);
      setParseProvenance(parsed.provenance);
      setResult(null);
    } catch {
      setErrorBanner("Could not parse constraints right now.");
    } finally {
      setBusy(false);
    }
  }

  function handleSolve() {
    setErrorBanner(null);
    if (!setup) {
      setErrorBanner("Apply Monthly Setup first.");
      return;
    }
    const nameTrimmed = purchaseName.trim();
    if (!nameTrimmed) {
      setErrorBanner("Purchase name is required.");
      return;
    }
    const amountRes = normaliseMoney(purchaseAmount);
    if (!amountRes.ok || amountRes.value <= 0) {
      setErrorBanner("Enter a valid positive purchase amount in RM.");
      return;
    }

    const interestByTermSen: InterestByTermSen = {};
    const pairs: Array<[3 | 6 | 12, string]> = [
      [3, interest3],
      [6, interest6],
      [12, interest12],
    ];
    for (const [term, raw] of pairs) {
      if (raw.trim()) {
        const parsed = normaliseMoney(raw);
        if (!parsed.ok) {
          setErrorBanner(`Invalid ${term}-month interest amount.`);
          return;
        }
        interestByTermSen[term] = parsed.value;
      }
    }

    const solveResult = solvePurchase(
      setup,
      plans,
      { name: nameTrimmed, amountSen: amountRes.value },
      constraints,
      interestByTermSen,
    );
    setResult(solveResult);
  }

  const bufferSen = setup?.bufferSen ?? 0;

  return (
    <Card radius="xl" className="space-y-4">
      <div>
        <h2 className="text-lg font-bold text-[var(--sm-ink)]">
          Constrained Option Search
        </h2>
        <p className="mt-1 text-sm text-[var(--sm-ink-muted)]">
          Confirm parsed constraint chips before searching cash and 3/6/12-month
          instalment options across the 12-month window.
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label
            htmlFor="solve-name"
            className="block text-xs font-semibold text-[var(--sm-ink)]"
          >
            Purchase Name
          </label>
          <input
            id="solve-name"
            type="text"
            value={purchaseName}
            onChange={(e) => setPurchaseName(e.target.value)}
            className="sm-input mt-1.5 w-full"
          />
        </div>
        <div>
          <label
            htmlFor="solve-amount"
            className="block text-xs font-semibold text-[var(--sm-ink)]"
          >
            Purchase Amount (RM)
          </label>
          <input
            id="solve-amount"
            type="text"
            value={purchaseAmount}
            onChange={(e) => setPurchaseAmount(e.target.value)}
            className="sm-input mt-1.5 w-full"
          />
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <div>
          <label
            htmlFor="solve-int-3"
            className="block text-xs font-medium text-[var(--sm-ink-muted)]"
          >
            3-mo Total Interest (RM, optional)
          </label>
          <input
            id="solve-int-3"
            type="text"
            value={interest3}
            onChange={(e) => setInterest3(e.target.value)}
            placeholder="0"
            className="sm-input mt-1.5 w-full text-xs"
          />
        </div>
        <div>
          <label
            htmlFor="solve-int-6"
            className="block text-xs font-medium text-[var(--sm-ink-muted)]"
          >
            6-mo Total Interest (RM, optional)
          </label>
          <input
            id="solve-int-6"
            type="text"
            value={interest6}
            onChange={(e) => setInterest6(e.target.value)}
            placeholder="0"
            className="sm-input mt-1.5 w-full text-xs"
          />
        </div>
        <div>
          <label
            htmlFor="solve-int-12"
            className="block text-xs font-medium text-[var(--sm-ink-muted)]"
          >
            12-mo Total Interest (RM, optional)
          </label>
          <input
            id="solve-int-12"
            type="text"
            value={interest12}
            onChange={(e) => setInterest12(e.target.value)}
            placeholder="0"
            className="sm-input mt-1.5 w-full text-xs"
          />
        </div>
      </div>

      <div className="flex flex-wrap gap-2.5">
        <input
          type="text"
          aria-label="Natural language constraints"
          value={constraintInput}
          onChange={(e) => setConstraintInput(e.target.value)}
          placeholder="e.g. no new instalments, keep RM200 spare, keep March under RM3,400"
          className="sm-input min-w-0 flex-1 basis-60"
        />
        <VoiceInputButton
          disabled={busy}
          onTranscript={(transcript) => setConstraintInput(transcript)}
          {...(mode === "live" && onTranscribeAudio ? { onTranscribeAudio } : {})}
        />
        <Button
          type="button"
          variant="secondary"
          compact
          disabled={busy}
          onClick={handleParseConstraints}
        >
          {busy ? "Parsing..." : "Parse Constraints"}
        </Button>
        <Button type="button" variant="primary" compact onClick={handleSolve}>
          Confirm &amp; Solve
        </Button>
      </div>

      {parseProvenance && (
        <div>
          <ProvenanceBadge provenance={parseProvenance} />
        </div>
      )}

      {constraints.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {constraints.map((c, idx) => (
            <span
              key={`${c.type}-${idx}`}
              className="inline-flex min-h-[36px] items-center gap-1 rounded-full border border-[var(--sm-accent-border)] bg-[var(--sm-accent-soft)] pl-3 pr-1.5 text-xs font-semibold text-[var(--sm-accent-soft-ink)]"
            >
              <span>{formatConstraintChip(c, bufferSen)}</span>
              <button
                type="button"
                aria-label="Remove constraint"
                onClick={() =>
                  setConstraints((prev) => prev.filter((_, i) => i !== idx))
                }
                className="inline-flex h-8 w-8 items-center justify-center rounded-full font-bold text-[var(--sm-accent-soft-ink)] hover:bg-[var(--sm-surface)]/70"
              >
                ×
              </button>
            </span>
          ))}
        </div>
      )}

      {notUnderstood.length > 0 && (
        <Notice tone="warning">
          <span className="font-bold">Not understood (not applied): </span>
          <span>{notUnderstood.join("; ")}</span>
        </Notice>
      )}

      {errorBanner && <Notice tone="error">{errorBanner}</Notice>}

      {result && (
        <div className="space-y-3 border-t border-[var(--sm-border)] pt-4">
          {result.assumesZeroInterest && (
            <p className="text-xs font-medium text-[var(--sm-ink-muted)]">
              Assumes 0% interest (no instalment interest provided).
            </p>
          )}
          {result.baselineRedMonths.length > 0 && (
            <Notice tone="warning">
              Existing schedule already has red month(s) outside this purchase:{" "}
              {result.baselineRedMonths.join(", ")}.
            </Notice>
          )}
          {result.options.length === 0 ? (
            <Notice tone="info">
              No feasible option satisfies all confirmed constraints without a
              red affected month.
            </Notice>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {result.options.slice(0, 6).map((opt) => {
                const label =
                  opt.purchase.method === "cash"
                    ? `Cash in ${opt.purchase.month}`
                    : `${opt.purchase.n} months from ${opt.purchase.month}`;
                const termBadge =
                  opt.purchase.method === "cash" ? "Cash" : `${opt.term} mo`;
                return (
                  <article
                    key={`${opt.purchase.method}-${opt.term}-${opt.purchase.month}`}
                    className="sm-fade-up flex flex-col justify-between gap-3 rounded-2xl border border-[var(--sm-border)] bg-[var(--sm-surface-soft)] p-3.5 text-xs"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="rounded-full border border-[var(--sm-accent-border)] bg-[var(--sm-accent-soft)] px-2 py-0.5 text-[11px] font-bold text-[var(--sm-accent-soft-ink)]">
                          {termBadge}
                        </span>
                        <span className="sm-num font-semibold text-[var(--sm-green-ink)]">
                          Feasible
                        </span>
                      </div>
                      <p className="font-bold text-[var(--sm-ink)]">{label}</p>
                      <p className="sm-num text-[var(--sm-ink-muted)]">
                        Total cost: {formatSenToRM(opt.totalCostSen)}
                      </p>
                    </div>
                    <Button
                      type="button"
                      variant="secondary"
                      compact
                      className="w-full"
                      onClick={() =>
                        onPreviewOption({
                          schedule: opt.schedule,
                          purchase: opt.purchase,
                        })
                      }
                    >
                      Preview
                    </Button>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}
    </Card>
  );
}
