import { useState } from "react";
import type { Plan } from "@safemonth/core";
import type {
  CompletionProvenance,
  FieldConfidence,
  PlanDraft,
  ReaderFieldKey,
} from "@safemonth/ai";
import { ProvenanceBadge } from "./ProvenanceBadge";
import {
  acceptFlaggedField,
  canConfirmPlan,
  confirmPlanDraft,
  createConfirmState,
  type EditablePlanField,
  getUnresolvedFlaggedFields,
  updateConfirmField,
} from "../confirmState";
import { formatSenToRM } from "../format";

interface ConfirmPlanCardProps {
  draft: PlanDraft;
  provenance?: CompletionProvenance;
  originalText: string;
  originalImageUrl: string | null;
  nextId: string;
  onConfirm: (plan: Plan) => void;
  onCancelToManual: () => void;
}

const EDITABLE_FIELD_META: ReadonlyArray<{
  key: EditablePlanField;
  label: string;
  placeholder: string;
}> = [
  { key: "name", label: "Plan Name", placeholder: "e.g. Phone BNPL" },
  {
    key: "monthlyAmount",
    label: "Monthly Amount (RM)",
    placeholder: "e.g. 500.00",
  },
  {
    key: "remainingInstalments",
    label: "Remaining Instalments",
    placeholder: "e.g. 6",
  },
  {
    key: "firstDueMonth",
    label: "First Due Month",
    placeholder: "e.g. 2026-12",
  },
];

function formatConfidence(conf: FieldConfidence): string {
  if (conf === "uncalibrated") return "uncalibrated";
  return `${Math.round(conf * 100)}%`;
}

export function ConfirmPlanCard({
  draft,
  provenance,
  originalText,
  originalImageUrl,
  nextId,
  onConfirm,
  onCancelToManual,
}: ConfirmPlanCardProps) {
  const [state, setState] = useState(() => createConfirmState(draft));
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<
    Partial<Record<EditablePlanField, string>>
  >({});

  const unresolved = getUnresolvedFlaggedFields(state);
  const confirmAllowed = canConfirmPlan(state);

  const optionalFlagged: Array<{ key: ReaderFieldKey; label: string; value: string }> =
    [];
  if (draft.flaggedFields.includes("totalAmount")) {
    optionalFlagged.push({
      key: "totalAmount",
      label: "Total Amount",
      value:
        draft.values.totalAmountSen !== null
          ? formatSenToRM(draft.values.totalAmountSen)
          : "Not detected",
    });
  }
  if (draft.flaggedFields.includes("totalInstalments")) {
    optionalFlagged.push({
      key: "totalInstalments",
      label: "Total Instalments",
      value:
        draft.values.totalInstalments !== null
          ? String(draft.values.totalInstalments)
          : "Not detected",
    });
  }
  if (draft.flaggedFields.includes("outstandingAmount")) {
    optionalFlagged.push({
      key: "outstandingAmount",
      label: "Outstanding Amount",
      value:
        draft.values.outstandingAmountSen !== null
          ? formatSenToRM(draft.values.outstandingAmountSen)
          : "Not detected",
    });
  }

  function handleConfirm() {
    const res = confirmPlanDraft(state, nextId);
    if (!res.ok) {
      setSubmitError(res.reason);
      setFieldErrors(res.fieldErrors ?? {});
      return;
    }
    setSubmitError(null);
    setFieldErrors({});
    onConfirm(res.plan);
  }

  return (
    <div className="rounded-lg border border-slate-300 bg-white p-5 shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-base font-semibold text-slate-900">
            Confirm Extracted Plan
          </h3>
          <ProvenanceBadge provenance={provenance} />
        </div>
        <span className="text-xs text-slate-600">
          Every extracted plan requires explicit confirmation before entering
          your schedule.
        </span>
      </div>

      {draft.arithmeticErrors.length > 0 && (
        <div className="mt-3 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
          Arithmetic mismatch detected: {draft.arithmeticErrors.join("; ")}.
        </div>
      )}

      <div className="mt-4 grid gap-6 md:grid-cols-2">
        <div className="rounded-md border border-slate-200 bg-slate-50 p-4">
          <h4 className="text-sm font-semibold text-slate-800">
            Original Input
          </h4>
          {originalImageUrl && (
            <img
              src={originalImageUrl}
              alt="Uploaded plan screenshot"
              className="mt-3 max-h-64 w-full rounded border border-slate-200 object-contain bg-white"
            />
          )}
          {originalText.trim() && (
            <pre className="mt-3 whitespace-pre-wrap rounded border border-slate-200 bg-white p-3 text-xs text-slate-700">
              {originalText}
            </pre>
          )}
          <div className="mt-3 space-y-1 text-xs text-slate-600">
            <p className="font-medium text-slate-700">Source snippets read:</p>
            {EDITABLE_FIELD_META.map(({ key, label }) => (
              <div key={key}>
                <span className="font-medium">{label}: </span>
                <span>{draft.sourceTexts[key] || "—"}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="space-y-3">
          <h4 className="text-sm font-semibold text-slate-800">
            Extracted Values
          </h4>

          {EDITABLE_FIELD_META.map(({ key, label, placeholder }) => {
            const isFlagged = state.flaggedFields.has(key);
            const isResolved =
              state.editedFields.has(key) || state.acceptedFields.has(key);
            const assumptions = draft.assumptions[key];
            const confidence = draft.confidence[key];

            return (
              <div
                key={key}
                className={`rounded-md border p-3 ${
                  isFlagged && !isResolved
                    ? "border-amber-400 bg-amber-50/70"
                    : "border-slate-200 bg-white"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor={`confirm-${key}`}
                    className="text-xs font-semibold text-slate-800"
                  >
                    {label}
                  </label>
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-slate-500">
                      Confidence: {formatConfidence(confidence)}
                    </span>
                    {isFlagged && (
                      <span className="rounded bg-amber-200 px-1.5 py-0.5 text-[11px] font-medium text-amber-900">
                        Flagged
                      </span>
                    )}
                  </div>
                </div>

                <input
                  id={`confirm-${key}`}
                  type="text"
                  value={state.fields[key]}
                  placeholder={placeholder}
                  onChange={(e) => {
                    setState((prev) =>
                      updateConfirmField(prev, key, e.target.value),
                    );
                    setFieldErrors((prev) => ({ ...prev, [key]: undefined }));
                  }}
                  className="mt-1.5 w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
                />

                {assumptions && assumptions.length > 0 && (
                  <p className="mt-1 text-xs text-amber-800">
                    Assumption: {assumptions.join(", ")}
                  </p>
                )}

                {fieldErrors[key] && (
                  <p className="mt-1 text-xs text-red-600">
                    {fieldErrors[key]}
                  </p>
                )}

                {isFlagged && !state.editedFields.has(key) && (
                  <label className="mt-2 flex items-center gap-2 text-xs text-slate-700">
                    <input
                      type="checkbox"
                      checked={state.acceptedFields.has(key)}
                      onChange={(e) =>
                        setState((prev) =>
                          acceptFlaggedField(prev, key, e.target.checked),
                        )
                      }
                    />
                    Accept flagged value as shown
                  </label>
                )}
              </div>
            );
          })}

          {optionalFlagged.map(({ key, label, value }) => {
            const isResolved = state.acceptedFields.has(key);
            return (
              <div
                key={key}
                className={`rounded-md border p-3 ${
                  !isResolved
                    ? "border-amber-400 bg-amber-50/70"
                    : "border-slate-200 bg-white"
                }`}
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-800">
                    {label}: {value}
                  </span>
                  <span className="rounded bg-amber-200 px-1.5 py-0.5 text-[11px] font-medium text-amber-900">
                    Flagged
                  </span>
                </div>
                <label className="mt-2 flex items-center gap-2 text-xs text-slate-700">
                  <input
                    type="checkbox"
                    checked={isResolved}
                    onChange={(e) =>
                      setState((prev) =>
                        acceptFlaggedField(prev, key, e.target.checked),
                      )
                    }
                  />
                  Acknowledge flagged {label} check
                </label>
              </div>
            );
          })}
        </div>
      </div>

      {submitError && (
        <p className="mt-3 rounded-md bg-red-50 px-3 py-2 text-xs text-red-700">
          {submitError}
        </p>
      )}

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-3">
        <span className="text-xs text-slate-600">
          {unresolved.length > 0
            ? `${unresolved.length} flagged field(s) must be edited or accepted before confirming.`
            : "Ready to add to your confirmed plans."}
        </span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onCancelToManual}
            className="rounded-md border border-slate-300 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            Enter Manually Instead
          </button>
          <button
            type="button"
            disabled={!confirmAllowed}
            onClick={handleConfirm}
            className="rounded-md bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Confirm &amp; Add Plan
          </button>
        </div>
      </div>
    </div>
  );
}
