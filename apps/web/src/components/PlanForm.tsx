import { useEffect, useState } from "react";
import type { Plan } from "@safemonth/core";
import type { PlanDraft } from "@safemonth/ai";
import { formatSenInput, formatSenToRM } from "../format";
import { useT } from "../i18n";
import { parsePlanForm, type PlanFormFields } from "../manualForm";
import { Button, Card, Mascot, Notice } from "./ui";

export interface PlanFormPrefill {
  seq: number;
  draft: PlanDraft;
  notice: string;
}

interface PlanFormProps {
  plans: readonly Plan[];
  onAddPlan: (plan: Plan) => void;
  onRemovePlan: (id: string) => void;
  prefill?: PlanFormPrefill | null;
  onClearPrefill?: () => void;
  onCheckFees?: (plan: Plan) => void;
}

const INITIAL_FIELDS: PlanFormFields = {
  name: "",
  monthlyAmount: "",
  remainingInstalments: "",
  firstDueMonth: "",
};

export function nextPlanId(plans: readonly Plan[]): string {
  let maxSeq = 0;
  for (const plan of plans) {
    const match = /^plan-(\d+)$/.exec(plan.id);
    if (match) {
      const seq = Number.parseInt(match[1] ?? "0", 10);
      if (seq > maxSeq) maxSeq = seq;
    }
  }
  return `plan-${maxSeq + 1}`;
}

const PLAN_FIELD_DEFS: ReadonlyArray<{
  key: keyof PlanFormFields;
  id: string;
  labelKey:
    | "planForm.nameLabel"
    | "planForm.monthlyLabel"
    | "planForm.remainingLabel"
    | "planForm.firstDueLabel";
  placeholderKey:
    | "planForm.namePlaceholder"
    | "planForm.monthlyPlaceholder"
    | "planForm.remainingPlaceholder"
    | "planForm.firstDuePlaceholder";
}> = [
  {
    key: "name",
    id: "plan-name",
    labelKey: "planForm.nameLabel",
    placeholderKey: "planForm.namePlaceholder",
  },
  {
    key: "monthlyAmount",
    id: "plan-monthly",
    labelKey: "planForm.monthlyLabel",
    placeholderKey: "planForm.monthlyPlaceholder",
  },
  {
    key: "remainingInstalments",
    id: "plan-instalments",
    labelKey: "planForm.remainingLabel",
    placeholderKey: "planForm.remainingPlaceholder",
  },
  {
    key: "firstDueMonth",
    id: "plan-due",
    labelKey: "planForm.firstDueLabel",
    placeholderKey: "planForm.firstDuePlaceholder",
  },
];

function draftToFormFields(draft: PlanDraft): PlanFormFields {
  const v = draft.values;
  const tenure = v.remainingInstalments ?? v.totalInstalments;
  return {
    name: v.name ?? "",
    monthlyAmount:
      v.monthlyAmountSen !== null ? formatSenInput(v.monthlyAmountSen) : "",
    remainingInstalments: tenure !== null ? String(tenure) : "",
    firstDueMonth: v.firstDueMonth ?? "",
  };
}

function buildPrefillMeta(prefill: PlanFormPrefill) {
  return {
    notice: prefill.notice,
    totalAmountSen: prefill.draft.values.totalAmountSen,
    provider: prefill.draft.values.provider ?? null,
  };
}

export function PlanForm({
  plans,
  onAddPlan,
  onRemovePlan,
  prefill = null,
  onClearPrefill,
  onCheckFees,
}: PlanFormProps) {
  const t = useT();
  const [fields, setFields] = useState<PlanFormFields>(() =>
    prefill ? draftToFormFields(prefill.draft) : INITIAL_FIELDS,
  );
  const [errors, setErrors] = useState<
    Partial<Record<keyof PlanFormFields, string>>
  >({});
  const [dateNotice, setDateNotice] = useState<string | null>(null);
  const [prefillActive, setPrefillActive] = useState(() => prefill !== null);
  const [prefillMeta, setPrefillMeta] = useState<{
    notice: string;
    totalAmountSen: number | null;
    provider: string | null;
  } | null>(() => (prefill ? buildPrefillMeta(prefill) : null));

  useEffect(() => {
    if (!prefill) return;
    setFields(draftToFormFields(prefill.draft));
    setErrors({});
    setDateNotice(null);
    setPrefillActive(true);
    setPrefillMeta(buildPrefillMeta(prefill));
  }, [prefill?.seq]);

  function updateField(key: keyof PlanFormFields, value: string) {
    setFields((prev) => ({ ...prev, [key]: value }));
    setErrors((prev) => ({ ...prev, [key]: undefined }));
  }

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const res = parsePlanForm(fields, nextPlanId(plans));
    if (!res.ok) {
      setErrors(res.errors);
      setDateNotice(null);
      return;
    }

    setErrors({});
    setPrefillActive(false);
    setPrefillMeta(null);
    onClearPrefill?.();
    setDateNotice(
      res.assumptions.firstDueMonth?.length
        ? t("planForm.interpretedDueMonth", [
            res.value.firstDueMonth,
            res.assumptions.firstDueMonth.join(", "),
          ])
        : null,
    );
    setFields(INITIAL_FIELDS);
    onAddPlan(res.value);
  }

  return (
    <Card>
      <h2 className="text-lg font-bold text-[var(--sm-ink)]">
        {t("planForm.title")}
      </h2>
      <p className="mt-1 text-sm text-[var(--sm-ink-muted)]">
        {t("planForm.subtitle")}
      </p>

      {prefillMeta && (
        <Notice tone="info" className="mt-4">
          <span>{prefillMeta.notice}</span>
          {(prefillMeta.totalAmountSen !== null || prefillMeta.provider) && (
            <span className="mt-1 block text-xs opacity-90">
              {[
                prefillMeta.totalAmountSen !== null
                  ? t("planForm.detectedTotal", [
                      formatSenToRM(prefillMeta.totalAmountSen),
                    ])
                  : null,
                prefillMeta.provider
                  ? t("planForm.detectedProvider", [prefillMeta.provider])
                  : null,
              ]
                .filter(Boolean)
                .join(" · ")}
            </span>
          )}
        </Notice>
      )}

      <form onSubmit={handleSubmit} className="mt-4" noValidate>
        <div className="grid gap-4 sm:grid-cols-2">
          {PLAN_FIELD_DEFS.map((def) => {
            const isMissing = prefillActive && fields[def.key].trim() === "";
            return (
              <div key={def.key}>
                <label
                  htmlFor={def.id}
                  className="block text-sm font-semibold text-[var(--sm-ink)]"
                >
                  {t(def.labelKey)}
                  {isMissing && (
                    <span className="ml-2 inline-block rounded-full border border-[var(--sm-amber-border)] bg-[var(--sm-amber-bg)] px-2 py-0.5 text-[11px] font-semibold text-[var(--sm-amber-ink)]">
                      {t("planForm.missingRequired")}
                    </span>
                  )}
                </label>
                <input
                  id={def.id}
                  type="text"
                  value={fields[def.key]}
                  onChange={(e) => updateField(def.key, e.target.value)}
                  placeholder={t(def.placeholderKey)}
                  data-missing-required={isMissing ? "true" : undefined}
                  className={
                    isMissing
                      ? "sm-input mt-1.5 w-full border-[var(--sm-amber-border)] bg-[var(--sm-amber-bg)]/45 ring-2 ring-[var(--sm-amber-border)]/60"
                      : "sm-input mt-1.5 w-full"
                  }
                />
                {errors[def.key] && (
                  <p className="mt-1 text-xs font-medium text-[var(--sm-red-ink)]">
                    {errors[def.key]}
                  </p>
                )}
              </div>
            );
          })}
        </div>

        {dateNotice && (
          <Notice tone="warning" className="mt-4">
            {dateNotice}
          </Notice>
        )}

        <div className="mt-4">
          <Button type="submit" variant="primary">
            {t("planForm.addPlanBtn")}
          </Button>
        </div>
      </form>

      {plans.length === 0 ? (
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-dashed border-[var(--sm-border-strong)] bg-[var(--sm-surface-soft)] px-4 py-3.5">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <Mascot mood="resting" size={42} />
            <div className="space-y-0.5">
              <p className="text-xs font-semibold text-[var(--sm-ink)]">
                {t("firstRun.noActivePlansMsg")}
              </p>
              <p className="text-xs leading-relaxed text-[var(--sm-ink-muted)]">
                {t("planForm.emptyNote")}
              </p>
            </div>
          </div>
          <Button
            type="button"
            variant="secondary"
            compact
            onClick={() => {
              if (typeof document !== "undefined") {
                document.getElementById("plan-name")?.focus();
              }
            }}
          >
            {t("firstRun.noActivePlansCta")}
          </Button>
        </div>
      ) : (
        <ul className="mt-5 space-y-2 border-t border-[var(--sm-border)] pt-4">
          {plans.map((plan) => (
            <li
              key={plan.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--sm-border)] bg-[var(--sm-surface-soft)] px-3.5 py-2.5 text-sm"
            >
              <div className="min-w-0">
                <span className="font-semibold text-[var(--sm-ink)]">
                  {plan.name}
                </span>
                <span className="sm-num ml-2 text-xs text-[var(--sm-ink-muted)]">
                  {t("planForm.planSummaryFrom", [
                    formatSenToRM(plan.monthlyAmountSen),
                    plan.remainingInstalments,
                    plan.firstDueMonth,
                  ])}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {onCheckFees && (
                  <Button
                    type="button"
                    variant="secondary"
                    compact
                    onClick={() => onCheckFees(plan)}
                  >
                    {t("planForm.checkPlanFeesBtn")}
                  </Button>
                )}
                <Button
                  type="button"
                  variant="danger"
                  compact
                  onClick={() => onRemovePlan(plan.id)}
                >
                  {t("common.remove")}
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
