import { useEffect, useState } from "react";
import type { Setup } from "@safemonth/core";
import { formatSenInput } from "../format";
import { useT } from "../i18n";
import { parseSetupForm, type SetupFormFields } from "../manualForm";
import { Button, Card, Notice } from "./ui";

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
  const t = useT();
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
        ? t("setupForm.interpretedStartMonth", [
            res.value.startMonth,
            res.assumptions.startMonth.join(", "),
          ])
        : null,
    );
    onApply(res.value);
  }

  return (
    <Card>
      <form onSubmit={handleSubmit} noValidate>
        <h2 className="text-lg font-bold text-[var(--sm-ink)]">
          {t("setupForm.title")}
        </h2>
        <p className="mt-1 text-sm text-[var(--sm-ink-muted)]">
          {t("setupForm.subtitle")}
        </p>

        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="setup-income"
              className="block text-sm font-semibold text-[var(--sm-ink)]"
            >
              {t("setupForm.incomeLabel")}
            </label>
            <input
              id="setup-income"
              type="text"
              value={fields.income}
              onChange={(e) => updateField("income", e.target.value)}
              placeholder={t("setupForm.incomePlaceholder")}
              className="sm-input mt-1.5 w-full"
            />
            {errors.income && (
              <p className="mt-1 text-xs font-medium text-[var(--sm-red-ink)]">
                {errors.income}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="setup-fixed"
              className="block text-sm font-semibold text-[var(--sm-ink)]"
            >
              {t("setupForm.fixedLabel")}
            </label>
            <input
              id="setup-fixed"
              type="text"
              value={fields.fixedCosts}
              onChange={(e) => updateField("fixedCosts", e.target.value)}
              placeholder={t("setupForm.fixedPlaceholder")}
              className="sm-input mt-1.5 w-full"
            />
            {errors.fixedCosts && (
              <p className="mt-1 text-xs font-medium text-[var(--sm-red-ink)]">
                {errors.fixedCosts}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="setup-buffer"
              className="block text-sm font-semibold text-[var(--sm-ink)]"
            >
              {t("setupForm.bufferLabel")}
            </label>
            <input
              id="setup-buffer"
              type="text"
              value={fields.buffer}
              onChange={(e) => updateField("buffer", e.target.value)}
              placeholder={t("setupForm.bufferPlaceholder")}
              className="sm-input mt-1.5 w-full"
            />
            {errors.buffer && (
              <p className="mt-1 text-xs font-medium text-[var(--sm-red-ink)]">
                {errors.buffer}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="setup-start-month"
              className="block text-sm font-semibold text-[var(--sm-ink)]"
            >
              {t("setupForm.startMonthLabel")}
            </label>
            <input
              id="setup-start-month"
              type="text"
              value={fields.startMonth}
              onChange={(e) => updateField("startMonth", e.target.value)}
              placeholder={t("setupForm.startMonthPlaceholder")}
              className="sm-input mt-1.5 w-full"
            />
            {errors.startMonth && (
              <p className="mt-1 text-xs font-medium text-[var(--sm-red-ink)]">
                {errors.startMonth}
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
            {t("setupForm.applyBtn")}
          </Button>
        </div>
      </form>
    </Card>
  );
}
