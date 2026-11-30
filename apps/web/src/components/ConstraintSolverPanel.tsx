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
    <section className="rounded-lg border border-slate-200 bg-white p-5 shadow-xs">
      <h2 className="text-lg font-semibold text-slate-900">
        Constrained Option Search
      </h2>
      <p className="mt-1 text-sm text-slate-600">
        Confirm parsed constraint chips before searching cash and 3/6/12-month
        instalment options across the 12-month window.
      </p>

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <div>
          <label
            htmlFor="solve-name"
            className="block text-xs font-medium text-slate-700"
          >
            Purchase Name
          </label>
          <input
            id="solve-name"
            type="text"
            value={purchaseName}
            onChange={(e) => setPurchaseName(e.target.value)}
            className="mt-1 w-full rounded border border-slate-300 px-3 py-1.5 text-sm text-slate-900"
          />
        </div>
        <div>
          <label
            htmlFor="solve-amount"
            className="block text-xs font-medium text-slate-700"
          >
            Purchase Amount (RM)
          </label>
          <input
            id="solve-amount"
            type="text"
            value={purchaseAmount}
            onChange={(e) => setPurchaseAmount(e.target.value)}
            className="mt-1 w-full rounded border border-slate-300 px-3 py-1.5 text-sm text-slate-900"
          />
        </div>
      </div>

      <div className="mt-3 grid gap-3 sm:grid-cols-3">
        <div>
          <label
            htmlFor="solve-int-3"
            className="block text-xs text-slate-600"
          >
            3-mo Total Interest (RM, optional)
          </label>
          <input
            id="solve-int-3"
            type="text"
            value={interest3}
            onChange={(e) => setInterest3(e.target.value)}
            placeholder="0"
            className="mt-1 w-full rounded border border-slate-300 px-2.5 py-1 text-xs text-slate-900"
          />
        </div>
        <div>
          <label
            htmlFor="solve-int-6"
            className="block text-xs text-slate-600"
          >
            6-mo Total Interest (RM, optional)
          </label>
          <input
            id="solve-int-6"
            type="text"
            value={interest6}
            onChange={(e) => setInterest6(e.target.value)}
            placeholder="0"
            className="mt-1 w-full rounded border border-slate-300 px-2.5 py-1 text-xs text-slate-900"
          />
        </div>
        <div>
          <label
            htmlFor="solve-int-12"
            className="block text-xs text-slate-600"
          >
            12-mo Total Interest (RM, optional)
          </label>
          <input
            id="solve-int-12"
            type="text"
            value={interest12}
            onChange={(e) => setInterest12(e.target.value)}
            placeholder="0"
            className="mt-1 w-full rounded border border-slate-300 px-2.5 py-1 text-xs text-slate-900"
          />
        </div>
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        <input
          type="text"
          aria-label="Natural language constraints"
          value={constraintInput}
          onChange={(e) => setConstraintInput(e.target.value)}
          placeholder="e.g. no new instalments, keep RM200 spare, keep March under RM3,400"
          className="min-w-64 flex-1 rounded border border-slate-300 px-3 py-1.5 text-sm text-slate-900"
        />
        <button
          type="button"
          disabled={busy}
          onClick={handleParseConstraints}
          className="rounded border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-50"
        >
          {busy ? "Parsing..." : "Parse Constraints"}
        </button>
        <button
          type="button"
          onClick={handleSolve}
          className="rounded bg-slate-900 px-4 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
        >
          Confirm &amp; Solve
        </button>
      </div>

      {parseProvenance && (
        <div className="mt-2">
          <ProvenanceBadge provenance={parseProvenance} />
        </div>
      )}

      {constraints.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-2">
          {constraints.map((c, idx) => (
            <span
              key={`${c.type}-${idx}`}
              className="inline-flex items-center gap-1.5 rounded-full border border-slate-300 bg-slate-100 px-3 py-1 text-xs text-slate-800"
            >
              <span>{formatConstraintChip(c, bufferSen)}</span>
              <button
                type="button"
                aria-label="Remove constraint"
                onClick={() =>
                  setConstraints((prev) => prev.filter((_, i) => i !== idx))
                }
                className="font-bold text-slate-500 hover:text-slate-900"
              >
                ×
              </button>
            </span>
          ))}
        </div>
      )}

      {notUnderstood.length > 0 && (
        <div className="mt-3 rounded border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">
          <span className="font-semibold">Not understood (not applied): </span>
          <span>{notUnderstood.join("; ")}</span>
        </div>
      )}

      {errorBanner && (
        <p className="mt-3 rounded bg-red-50 px-3 py-2 text-xs text-red-700">
          {errorBanner}
        </p>
      )}

      {result && (
        <div className="mt-4 space-y-2 border-t border-slate-200 pt-3">
          {result.assumesZeroInterest && (
            <p className="text-xs text-slate-500">
              Assumes 0% interest (no instalment interest provided).
            </p>
          )}
          {result.baselineRedMonths.length > 0 && (
            <p className="rounded bg-amber-50 px-3 py-2 text-xs text-amber-900">
              Existing schedule already has red month(s) outside this purchase:{" "}
              {result.baselineRedMonths.join(", ")}.
            </p>
          )}
          {result.options.length === 0 ? (
            <p className="rounded bg-slate-100 px-3 py-2 text-xs text-slate-800">
              No feasible option satisfies all confirmed constraints without a
              red affected month.
            </p>
          ) : (
            <ul className="space-y-2">
              {result.options.slice(0, 5).map((opt) => {
                const label =
                  opt.purchase.method === "cash"
                    ? `Cash in ${opt.purchase.month}`
                    : `${opt.purchase.n} months from ${opt.purchase.month}`;
                return (
                  <li
                    key={`${opt.purchase.method}-${opt.term}-${opt.purchase.month}`}
                    className="flex flex-wrap items-center justify-between gap-2 rounded border border-slate-200 px-3 py-2 text-xs"
                  >
                    <div>
                      <span className="font-semibold text-slate-900">
                        {label}
                      </span>
                      <span className="ml-2 text-slate-600">
                        Total cost: {formatSenToRM(opt.totalCostSen)}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        onPreviewOption({
                          schedule: opt.schedule,
                          purchase: opt.purchase,
                        })
                      }
                      className="rounded border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-800 hover:bg-slate-50"
                    >
                      Preview
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
