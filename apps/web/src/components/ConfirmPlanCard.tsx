import { useState } from "react";
import type { Plan } from "@safemonth/core";
import type {
  CompletionProvenance,
  FieldConfidence,
  PlanDraft,
  ReaderFieldKey,
} from "@safemonth/ai";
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
import { useT, type Translator } from "../i18n";
import { ProvenanceBadge } from "./ProvenanceBadge";
import { Button, Card, Notice } from "./ui";

interface ConfirmPlanCardProps {
  draft: PlanDraft;
  provenance?: CompletionProvenance;
  originalText: string;
  originalImageUrl: string | null;
  nextId: string;
  onConfirm: (plan: Plan) => void;
  onCancelToManual: () => void;
  t?: Translator | undefined;
}

const EDITABLE_FIELD_KEYS: ReadonlyArray<{
  key: EditablePlanField;
  labelKey: string;
  placeholderKey: string;
}> = [
  {
    key: "name",
    labelKey: "planForm.nameLabel",
    placeholderKey: "confirmCard.placeName",
  },
  {
    key: "monthlyAmount",
    labelKey: "planForm.monthlyLabel",
    placeholderKey: "confirmCard.placeMonthly",
  },
  {
    key: "remainingInstalments",
    labelKey: "planForm.remainingLabel",
    placeholderKey: "confirmCard.placeRemaining",
  },
  {
    key: "firstDueMonth",
    labelKey: "planForm.firstDueLabel",
    placeholderKey: "confirmCard.placeFirstDue",
  },
];

function formatConfidence(conf: FieldConfidence, uncalibratedText: string): string {
  if (conf === "uncalibrated") return uncalibratedText;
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
  t: tProp,
}: ConfirmPlanCardProps) {
  const t = useT(tProp);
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
      label: t("confirmCard.totalAmountLabel"),
      value:
        draft.values.totalAmountSen !== null
          ? formatSenToRM(draft.values.totalAmountSen)
          : t("confirmCard.notDetected"),
    });
  }
  if (draft.flaggedFields.includes("totalInstalments")) {
    optionalFlagged.push({
      key: "totalInstalments",
      label: t("confirmCard.totalInstalmentsLabel"),
      value:
        draft.values.totalInstalments !== null
          ? String(draft.values.totalInstalments)
          : t("confirmCard.notDetected"),
    });
  }
  if (draft.flaggedFields.includes("outstandingAmount")) {
    optionalFlagged.push({
      key: "outstandingAmount",
      label: t("confirmCard.outstandingLabel"),
      value:
        draft.values.outstandingAmountSen !== null
          ? formatSenToRM(draft.values.outstandingAmountSen)
          : t("confirmCard.notDetected"),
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
            {t("confirmCard.title")}
          </h3>
          <ProvenanceBadge provenance={provenance} />
        </div>
      </div>

      <Notice tone="warning">{t("sensitive.confirmCardWarning")}</Notice>

      {draft.arithmeticErrors.length > 0 && (
        <Notice tone="error">
          {t("confirmCard.arithmeticMismatch", [
            draft.arithmeticErrors.join("; "),
          ])}
        </Notice>
      )}

      <div className="grid gap-5 md:grid-cols-2">
        <div className="rounded-2xl border border-[var(--sm-border)] bg-[var(--sm-surface)] p-4">
          <h4 className="text-sm font-bold text-[var(--sm-ink)]">
            {t("confirmCard.originalInput")}
          </h4>
          {originalImageUrl && (
            <img
              src={originalImageUrl}
              alt={t("confirmCard.screenshotAlt")}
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
              {t("confirmCard.sourceSnippets")}
            </p>
            {EDITABLE_FIELD_KEYS.map(({ key, labelKey }) => (
              <div key={key}>
                <span className="font-medium">{t(labelKey)}: </span>
                <span>{draft.sourceTexts[key] || "—"}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="space-y-3">
          <h4 className="text-sm font-bold text-[var(--sm-ink)]">
            {t("confirmCard.extractedValues")}
          </h4>

          {EDITABLE_FIELD_KEYS.map(({ key, labelKey, placeholderKey }) => {
            const label = t(labelKey);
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
                      {t("confirmCard.confidenceLabel", [
                        formatConfidence(
                          confidence,
                          t("confirmCard.uncalibrated"),
                        ),
                      ])}
                    </span>
                    {isFlagged && (
                      <span className="rounded-full border border-[var(--sm-amber-border)] bg-[var(--sm-amber-bg)] px-2 py-0.5 text-[11px] font-semibold text-[var(--sm-amber-ink)]">
                        {t("confirmCard.flaggedBadge")}
                      </span>
                    )}
                  </div>
                </div>

                <input
                  id={`confirm-${key}`}
                  type="text"
                  value={state.fields[key]}
                  placeholder={t(placeholderKey)}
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
                    {t("confirmCard.assumptionLabel", [assumptions.join(", ")])}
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
                    {t("confirmCard.acceptFlagged")}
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
                    {t("confirmCard.flaggedBadge")}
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
                  {t("confirmCard.acknowledgeCheck", [label])}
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
            ? t("confirmCard.unresolvedWarning", [unresolved.length])
            : t("confirmCard.readyToAdd")}
        </span>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="secondary" compact onClick={onCancelToManual}>
            {t("confirmCard.enterManuallyInstead")}
          </Button>
          <Button
            type="button"
            variant="primary"
            compact
            disabled={!confirmAllowed}
            onClick={handleConfirm}
          >
            {t("confirmCard.confirmAndAdd")}
          </Button>
        </div>
      </div>
    </Card>
  );
}
