import { useState } from "react";
import type { Plan } from "@safemonth/core";
import { formatSenToRM } from "../format";
import { parsePlanForm, type PlanFormFields } from "../manualForm";
import { Button, Card, Mascot, Notice } from "./ui";

interface PlanFormProps {
  plans: readonly Plan[];
  onAddPlan: (plan: Plan) => void;
  onRemovePlan: (id: string) => void;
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

export function PlanForm({ plans, onAddPlan, onRemovePlan }: PlanFormProps) {
  const [fields, setFields] = useState<PlanFormFields>(INITIAL_FIELDS);
  const [errors, setErrors] = useState<
    Partial<Record<keyof PlanFormFields, string>>
  >({});
  const [dateNotice, setDateNotice] = useState<string | null>(null);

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

      <form onSubmit={handleSubmit} className="mt-4" noValidate>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="plan-name"
              className="block text-sm font-semibold text-[var(--sm-ink)]"
            >
              Plan Name
            </label>
            <input
              id="plan-name"
              type="text"
              value={fields.name}
              onChange={(e) => updateField("name", e.target.value)}
              placeholder="e.g. Sample phone plan"
              className="sm-input mt-1.5 w-full"
            />
            {errors.name && (
              <p className="mt-1 text-xs font-medium text-[var(--sm-red-ink)]">
                {errors.name}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="plan-monthly"
              className="block text-sm font-semibold text-[var(--sm-ink)]"
            >
              Monthly Amount (RM)
            </label>
            <input
              id="plan-monthly"
              type="text"
              value={fields.monthlyAmount}
              onChange={(e) => updateField("monthlyAmount", e.target.value)}
              placeholder="e.g. 600 or RM600"
              className="sm-input mt-1.5 w-full"
            />
            {errors.monthlyAmount && (
              <p className="mt-1 text-xs font-medium text-[var(--sm-red-ink)]">
                {errors.monthlyAmount}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="plan-instalments"
              className="block text-sm font-semibold text-[var(--sm-ink)]"
            >
              Remaining Instalments
            </label>
            <input
              id="plan-instalments"
              type="text"
              value={fields.remainingInstalments}
              onChange={(e) =>
                updateField("remainingInstalments", e.target.value)
              }
              placeholder="e.g. 4"
              className="sm-input mt-1.5 w-full"
            />
            {errors.remainingInstalments && (
              <p className="mt-1 text-xs font-medium text-[var(--sm-red-ink)]">
                {errors.remainingInstalments}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="plan-due"
              className="block text-sm font-semibold text-[var(--sm-ink)]"
            >
              First Due Month
            </label>
            <input
              id="plan-due"
              type="text"
              value={fields.firstDueMonth}
              onChange={(e) => updateField("firstDueMonth", e.target.value)}
              placeholder="e.g. 2026-12"
              className="sm-input mt-1.5 w-full"
            />
            {errors.firstDueMonth && (
              <p className="mt-1 text-xs font-medium text-[var(--sm-red-ink)]">
                {errors.firstDueMonth}
              </p>
            )}
          </div>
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
              <Button
                type="button"
                variant="danger"
                compact
                onClick={() => onRemovePlan(plan.id)}
              >
                Remove
              </Button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
