import { useState } from "react";
import type { Plan } from "@safemonth/core";
import type {
  CompletionProvenance,
  FieldConfidence,
  PlanDraft,
  ReaderFieldKey,
} from "@safemonth/ai";
import { ProvenanceBadge } from "./ProvenanceBadge";
import { Button, Card, Notice } from "./ui";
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
    <Card tone="soft" radius="xl" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-base font-bold text-[var(--sm-ink)]">
            Confirm Extracted Plan
          </h3>
          <ProvenanceBadge provenance={provenance} />
        </div>
        <span className="text-xs text-[var(--sm-ink-muted)]">
          Every extracted plan requires explicit confirmation before entering
          your schedule.
        </span>
      </div>

      {draft.arithmeticErrors.length > 0 && (
        <Notice tone="error">
          Arithmetic mismatch detected: {draft.arithmeticErrors.join("; ")}.
        </Notice>
      )}

      <div className="grid gap-5 md:grid-cols-2">
        <div className="rounded-2xl border border-[var(--sm-border)] bg-[var(--sm-surface)] p-4">
          <h4 className="text-sm font-bold text-[var(--sm-ink)]">
            Original Input
          </h4>
          {originalImageUrl && (
            <img
              src={originalImageUrl}
              alt="Uploaded plan screenshot"
              className="mt-3 max-h-64 w-full rounded-xl border border-[var(--sm-border)] bg-[var(--sm-surface-soft)] object-contain"
            />
          )}
          {originalText.trim() && (
            <pre className="mt-3 whitespace-pre-wrap rounded-xl border border-[var(--sm-border)] bg-[var(--sm-surface-soft)] p-3 text-xs text-[var(--sm-ink)]">
              {originalText}
            </pre>
          )}
          <div className="mt-3 space-y-1 text-xs text-[var(--sm-ink-muted)]">
            <p className="font-semibold text-[var(--sm-ink)]">
              Source snippets read:
            </p>
            {EDITABLE_FIELD_META.map(({ key, label }) => (
              <div key={key}>
                <span className="font-medium">{label}: </span>
                <span>{draft.sourceTexts[key] || "—"}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="space-y-3">
          <h4 className="text-sm font-bold text-[var(--sm-ink)]">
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
                className={`rounded-2xl border p-3.5 ${
                  isFlagged && !isResolved
                    ? "border-[var(--sm-amber-border)] bg-[var(--sm-amber-bg)]/65"
                    : "border-[var(--sm-border)] bg-[var(--sm-surface)]"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label
                    htmlFor={`confirm-${key}`}
                    className="text-xs font-bold text-[var(--sm-ink)]"
                  >
                    {label}
                  </label>
                  <div className="flex items-center gap-2">
                    <span className="sm-num text-xs text-[var(--sm-ink-muted)]">
                      Confidence: {formatConfidence(confidence)}
                    </span>
                    {isFlagged && (
                      <span className="rounded-full border border-[var(--sm-amber-border)] bg-[var(--sm-amber-bg)] px-2 py-0.5 text-[11px] font-semibold text-[var(--sm-amber-ink)]">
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
                  className="sm-input mt-2 w-full"
                />

                {assumptions && assumptions.length > 0 && (
                  <p className="mt-1.5 text-xs font-medium text-[var(--sm-amber-ink)]">
                    Assumption: {assumptions.join(", ")}
                  </p>
                )}

                {fieldErrors[key] && (
                  <p className="mt-1.5 text-xs font-medium text-[var(--sm-red-ink)]">
                    {fieldErrors[key]}
                  </p>
                )}

                {isFlagged && !state.editedFields.has(key) && (
                  <label className="mt-2.5 flex min-h-[44px] cursor-pointer items-center gap-2.5 rounded-xl bg-[var(--sm-surface)]/80 px-2.5 py-1.5 text-xs font-medium text-[var(--sm-ink)]">
                    <input
                      type="checkbox"
                      className="h-4 w-4 accent-[var(--sm-accent)]"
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
                className={`rounded-2xl border p-3.5 ${
                  !isResolved
                    ? "border-[var(--sm-amber-border)] bg-[var(--sm-amber-bg)]/65"
                    : "border-[var(--sm-border)] bg-[var(--sm-surface)]"
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-bold text-[var(--sm-ink)]">
                    {label}: {value}
                  </span>
                  <span className="rounded-full border border-[var(--sm-amber-border)] bg-[var(--sm-amber-bg)] px-2 py-0.5 text-[11px] font-semibold text-[var(--sm-amber-ink)]">
                    Flagged
                  </span>
                </div>
                <label className="mt-2.5 flex min-h-[44px] cursor-pointer items-center gap-2.5 rounded-xl bg-[var(--sm-surface)]/80 px-2.5 py-1.5 text-xs font-medium text-[var(--sm-ink)]">
                  <input
                    type="checkbox"
                    className="h-4 w-4 accent-[var(--sm-accent)]"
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

      {submitError && <Notice tone="error">{submitError}</Notice>}

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--sm-border)] pt-3">
        <span className="text-xs font-medium text-[var(--sm-ink-muted)]">
          {unresolved.length > 0
            ? `${unresolved.length} flagged field(s) must be edited or accepted before confirming.`
            : "Ready to add to your confirmed plans."}
        </span>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="secondary" compact onClick={onCancelToManual}>
            Enter Manually Instead
          </Button>
          <Button
            type="button"
            variant="primary"
            compact
            disabled={!confirmAllowed}
            onClick={handleConfirm}
          >
            Confirm &amp; Add Plan
          </Button>
        </div>
      </div>
    </Card>
  );
}
