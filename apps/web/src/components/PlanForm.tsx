import { useEffect, useState } from "react";
import type { Plan } from "@safemonth/core";
import type { PlanDraft } from "@safemonth/ai";
import { formatSenInput, formatSenToRM } from "../format";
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
  label: string;
  placeholder: string;
}> = [
  {
    key: "name",
    id: "plan-name",
    label: "Plan Name",
    placeholder: "e.g. Sample phone plan",
  },
  {
    key: "monthlyAmount",
    id: "plan-monthly",
    label: "Monthly Amount (RM)",
    placeholder: "e.g. 600 or RM600",
  },
  {
    key: "remainingInstalments",
    id: "plan-instalments",
    label: "Remaining Instalments",
    placeholder: "e.g. 4",
  },
  {
    key: "firstDueMonth",
    id: "plan-due",
    label: "First Due Month",
    placeholder: "e.g. 2026-12",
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
        ? `Interpreted due month as ${res.value.firstDueMonth} (${res.assumptions.firstDueMonth.join(", ")}).`
        : null,
    );
    setFields(INITIAL_FIELDS);
    onAddPlan(res.value);
  }

  return (
    <Card>
      <h2 className="text-lg font-bold text-[var(--sm-ink)]">
        2. Instalment & BNPL Plans
      </h2>
      <p className="mt-1 text-sm text-[var(--sm-ink-muted)]">
        Add each active instalment or BNPL plan.
      </p>

      {prefillMeta && (
        <Notice tone="info" className="mt-4">
          <span>{prefillMeta.notice}</span>
          {(prefillMeta.totalAmountSen !== null || prefillMeta.provider) && (
            <span className="mt-1 block text-xs opacity-90">
              {[
                prefillMeta.totalAmountSen !== null
                  ? `Detected total amount: ${formatSenToRM(prefillMeta.totalAmountSen)}`
                  : null,
                prefillMeta.provider
                  ? `Detected provider: ${prefillMeta.provider}`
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
                  {def.label}
                  {isMissing && (
                    <span className="ml-2 inline-block rounded-full border border-[var(--sm-amber-border)] bg-[var(--sm-amber-bg)] px-2 py-0.5 text-[11px] font-semibold text-[var(--sm-amber-ink)]">
                      Missing — required
                    </span>
                  )}
                </label>
                <input
                  id={def.id}
                  type="text"
                  value={fields[def.key]}
                  onChange={(e) => updateField(def.key, e.target.value)}
                  placeholder={def.placeholder}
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
            Add Plan
          </Button>
        </div>
      </form>

      {plans.length === 0 ? (
        <div className="mt-5 flex items-center gap-3 rounded-2xl border border-dashed border-[var(--sm-border-strong)] bg-[var(--sm-surface-soft)] px-4 py-3.5">
          <Mascot mood="resting" size={42} />
          <p className="text-xs leading-relaxed text-[var(--sm-ink-muted)]">
            No instalment plans added yet. Add one above or import a screenshot
            to factor it into your 12-month cushion.
          </p>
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
                  {formatSenToRM(plan.monthlyAmountSen)} ×{" "}
                  {plan.remainingInstalments} from {plan.firstDueMonth}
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
                    Check this plan's fees
                  </Button>
                )}
                <Button
                  type="button"
                  variant="danger"
                  compact
                  onClick={() => onRemovePlan(plan.id)}
                >
                  Remove
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
