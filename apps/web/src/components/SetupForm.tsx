import { useEffect, useState } from "react";
import type { Setup } from "@safemonth/core";
import { formatSenInput } from "../format";
import { parseSetupForm, type SetupFormFields } from "../manualForm";

interface SetupFormProps {
  setup: Setup | null;
  onApply: (setup: Setup) => void;
}

const EMPTY_FIELDS: SetupFormFields = {
  income: "",
  fixedCosts: "",
  buffer: "",
  startMonth: "",
};

function setupToFields(setup: Setup | null): SetupFormFields {
  if (!setup) return EMPTY_FIELDS;
  return {
    income: formatSenInput(setup.incomeSen),
    fixedCosts: formatSenInput(setup.fixedCostsSen),
    buffer: formatSenInput(setup.bufferSen),
    startMonth: setup.startMonth,
  };
}

export function SetupForm({ setup, onApply }: SetupFormProps) {
  const [fields, setFields] = useState<SetupFormFields>(() =>
    setupToFields(setup),
  );
  const [errors, setErrors] = useState<
    Partial<Record<keyof SetupFormFields, string>>
  >({});
  const [dateNotice, setDateNotice] = useState<string | null>(null);

  useEffect(() => {
    setFields(setupToFields(setup));
    setErrors({});
    setDateNotice(null);
  }, [setup]);

  function updateField(key: keyof SetupFormFields, value: string) {
    const next = { ...fields, [key]: value };
    setFields(next);
    setErrors((prev) => ({ ...prev, [key]: undefined }));
  }

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const res = parseSetupForm(fields);
    if (!res.ok) {
      setErrors(res.errors);
      setDateNotice(null);
      return;
    }

    setErrors({});
    setDateNotice(
      res.assumptions.startMonth?.length
        ? `Interpreted start month as ${res.value.startMonth} (${res.assumptions.startMonth.join(", ")}).`
        : null,
    );
    onApply(res.value);
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="rounded-lg border border-slate-200 bg-white p-5 shadow-xs"
      noValidate
    >
      <h2 className="text-lg font-semibold text-slate-900">1. Monthly Setup</h2>
      <p className="mt-1 text-sm text-slate-600">
        Enter monthly take-home income, fixed costs, and target safety buffer.
      </p>

      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <div>
          <label
            htmlFor="setup-income"
            className="block text-sm font-medium text-slate-700"
          >
            Monthly Income (RM)
          </label>
          <input
            id="setup-income"
            type="text"
            value={fields.income}
            onChange={(e) => updateField("income", e.target.value)}
            placeholder="e.g. 4000 or RM4,000.00"
            className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
          />
          {errors.income && (
            <p className="mt-1 text-xs text-red-600">{errors.income}</p>
          )}
        </div>

        <div>
          <label
            htmlFor="setup-fixed"
            className="block text-sm font-medium text-slate-700"
          >
            Fixed Costs (RM)
          </label>
          <input
            id="setup-fixed"
            type="text"
            value={fields.fixedCosts}
            onChange={(e) => updateField("fixedCosts", e.target.value)}
            placeholder="e.g. 2500"
            className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
          />
          {errors.fixedCosts && (
            <p className="mt-1 text-xs text-red-600">{errors.fixedCosts}</p>
          )}
        </div>

        <div>
          <label
            htmlFor="setup-buffer"
            className="block text-sm font-medium text-slate-700"
          >
            Safety Buffer (RM)
          </label>
          <input
            id="setup-buffer"
            type="text"
            value={fields.buffer}
            onChange={(e) => updateField("buffer", e.target.value)}
            placeholder="e.g. 300"
            className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
          />
          {errors.buffer && (
            <p className="mt-1 text-xs text-red-600">{errors.buffer}</p>
          )}
        </div>

        <div>
          <label
            htmlFor="setup-start-month"
            className="block text-sm font-medium text-slate-700"
          >
            Start Month
          </label>
          <input
            id="setup-start-month"
            type="text"
            value={fields.startMonth}
            onChange={(e) => updateField("startMonth", e.target.value)}
            placeholder="e.g. 2026-12"
            className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
          />
          {errors.startMonth && (
            <p className="mt-1 text-xs text-red-600">{errors.startMonth}</p>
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
          Apply Setup
        </button>
      </div>
    </form>
  );
}
