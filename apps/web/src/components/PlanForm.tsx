import { useState } from "react";
import type { Plan } from "@safemonth/core";
import { formatSenToRM } from "../format";
import { parsePlanForm, type PlanFormFields } from "../manualForm";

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
    <div className="rounded-lg border border-slate-200 bg-white p-5 shadow-xs">
      <h2 className="text-lg font-semibold text-slate-900">
        2. Instalment & BNPL Plans
      </h2>
      <p className="mt-1 text-sm text-slate-600">
        Add each active instalment or BNPL plan.
      </p>

      <form onSubmit={handleSubmit} className="mt-4" noValidate>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="plan-name"
              className="block text-sm font-medium text-slate-700"
            >
              Plan Name
            </label>
            <input
              id="plan-name"
              type="text"
              value={fields.name}
              onChange={(e) => updateField("name", e.target.value)}
              placeholder="e.g. Sample phone plan"
              className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
            />
            {errors.name && (
              <p className="mt-1 text-xs text-red-600">{errors.name}</p>
            )}
          </div>

          <div>
            <label
              htmlFor="plan-monthly"
              className="block text-sm font-medium text-slate-700"
            >
              Monthly Amount (RM)
            </label>
            <input
              id="plan-monthly"
              type="text"
              value={fields.monthlyAmount}
              onChange={(e) => updateField("monthlyAmount", e.target.value)}
              placeholder="e.g. 600 or RM600"
              className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
            />
            {errors.monthlyAmount && (
              <p className="mt-1 text-xs text-red-600">
                {errors.monthlyAmount}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="plan-instalments"
              className="block text-sm font-medium text-slate-700"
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
              className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
            />
            {errors.remainingInstalments && (
              <p className="mt-1 text-xs text-red-600">
                {errors.remainingInstalments}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="plan-due"
              className="block text-sm font-medium text-slate-700"
            >
              First Due Month
            </label>
            <input
              id="plan-due"
              type="text"
              value={fields.firstDueMonth}
              onChange={(e) => updateField("firstDueMonth", e.target.value)}
              placeholder="e.g. 2026-12"
              className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
            />
            {errors.firstDueMonth && (
              <p className="mt-1 text-xs text-red-600">
                {errors.firstDueMonth}
              </p>
            )}
          </div>
        </div>

        {dateNotice && (
          <p className="mt-3 rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-800">
            {dateNotice}
          </p>
        )}

        <div className="mt-4">
          <button
            type="submit"
            className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
          >
            Add Plan
          </button>
        </div>
      </form>

      {plans.length > 0 && (
        <ul className="mt-5 divide-y divide-slate-200 border-t border-slate-200 pt-2">
          {plans.map((plan) => (
            <li
              key={plan.id}
              className="flex items-center justify-between py-2.5 text-sm"
            >
              <div>
                <span className="font-medium text-slate-900">{plan.name}</span>
                <span className="ml-2 text-slate-600">
                  {formatSenToRM(plan.monthlyAmountSen)} ×{" "}
                  {plan.remainingInstalments} from {plan.firstDueMonth}
                </span>
              </div>
              <button
                type="button"
                onClick={() => onRemovePlan(plan.id)}
                className="text-xs font-medium text-red-600 hover:text-red-800"
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
