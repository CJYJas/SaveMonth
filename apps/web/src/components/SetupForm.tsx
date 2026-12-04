import { useEffect, useMemo, useState } from "react";
import {
  buildWindowMonths,
  normaliseDateToMonth,
  normaliseMoney,
  type Setup,
  type YearMonth,
} from "@safemonth/core";
import { formatMonthYear, formatSenInput } from "../format";
import { useT } from "../i18n";
import {
  type MonthlyOverrideErrors,
  type MonthlyOverrideFields,
  parseSetupForm,
  type SetupFormFields,
} from "../manualForm";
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

const EMPTY_OVERRIDE: MonthlyOverrideFields = {
  monthlyIncome: "",
  fixedExpenses: "",
  safetyBuffer: "",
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

function setupToOverrideDrafts(
  setup: Setup | null,
): Record<YearMonth, MonthlyOverrideFields> {
  if (!setup?.monthlyOverrides) return {};
  const drafts: Record<YearMonth, MonthlyOverrideFields> = {};
  for (const [ym, ov] of Object.entries(setup.monthlyOverrides)) {
    if (!ov) continue;
    const row: MonthlyOverrideFields = {
      monthlyIncome:
        ov.monthlyIncomeSen !== undefined
          ? formatSenInput(ov.monthlyIncomeSen)
          : "",
      fixedExpenses:
        ov.fixedExpensesSen !== undefined
          ? formatSenInput(ov.fixedExpensesSen)
          : "",
      safetyBuffer:
        ov.safetyBufferSen !== undefined
          ? formatSenInput(ov.safetyBufferSen)
          : "",
    };
    if (row.monthlyIncome || row.fixedExpenses || row.safetyBuffer) {
      drafts[ym] = row;
    }
  }
  return drafts;
}

function isRowModified(row: MonthlyOverrideFields | undefined): boolean {
  if (!row) return false;
  return Boolean(
    row.monthlyIncome.trim() ||
      row.fixedExpenses.trim() ||
      row.safetyBuffer.trim(),
  );
}

export function SetupForm({ setup, onApply }: SetupFormProps) {
  const t = useT();
  const intlLocale = t("common.intlLocale");
  const [fields, setFields] = useState<SetupFormFields>(() =>
    setupToFields(setup),
  );
  const [overrideDrafts, setOverrideDrafts] = useState<
    Record<YearMonth, MonthlyOverrideFields>
  >(() => setupToOverrideDrafts(setup));
  const [overridesOpen, setOverridesOpen] = useState(false);
  const [errors, setErrors] = useState<
    Partial<Record<keyof SetupFormFields, string>>
  >({});
  const [overrideErrors, setOverrideErrors] = useState<
    Record<YearMonth, MonthlyOverrideErrors>
  >({});
  const [dateNotice, setDateNotice] = useState<string | null>(null);

  const horizonMonths = useMemo(() => {
    const parsedMonth = normaliseDateToMonth(fields.startMonth);
    const start: YearMonth = parsedMonth.ok
      ? parsedMonth.value
      : (setup?.startMonth ?? "2026-12");
    return buildWindowMonths(start, 12);
  }, [fields.startMonth, setup?.startMonth]);

  const [selectedMonth, setSelectedMonth] = useState<YearMonth>(
    () => horizonMonths[0] ?? "2026-12",
  );
  const activeMonth: YearMonth = horizonMonths.includes(selectedMonth)
    ? selectedMonth
    : (horizonMonths[0] ?? "2026-12");

  useEffect(() => {
    setFields(setupToFields(setup));
    setOverrideDrafts(setupToOverrideDrafts(setup));
    setErrors({});
    setOverrideErrors({});
    setDateNotice(null);
  }, [setup]);

  const baselinePlaceholders = useMemo(() => {
    const inc = normaliseMoney(fields.income);
    const fix = normaliseMoney(fields.fixedCosts);
    const buf = normaliseMoney(fields.buffer);
    return {
      income: inc.ok
        ? formatSenInput(inc.value)
        : setup
          ? formatSenInput(setup.incomeSen)
          : t("setupForm.incomePlaceholder"),
      fixedExpenses: fix.ok
        ? formatSenInput(fix.value)
        : setup
          ? formatSenInput(setup.fixedCostsSen)
          : t("setupForm.fixedPlaceholder"),
      safetyBuffer: buf.ok
        ? formatSenInput(buf.value)
        : setup
          ? formatSenInput(setup.bufferSen)
          : t("setupForm.bufferPlaceholder"),
    };
  }, [fields.income, fields.fixedCosts, fields.buffer, setup, t]);

  const modifiedMonths = useMemo(
    () => horizonMonths.filter((ym) => isRowModified(overrideDrafts[ym])),
    [horizonMonths, overrideDrafts],
  );
  const activeRow = overrideDrafts[activeMonth] ?? EMPTY_OVERRIDE;
  const activeRowErr = overrideErrors[activeMonth];
  const isActiveModified = isRowModified(activeRow);

  function updateField(key: keyof SetupFormFields, value: string) {
    const next = { ...fields, [key]: value };
    setFields(next);
    setErrors((prev) => ({ ...prev, [key]: undefined }));
  }

  function updateOverrideField(
    ym: YearMonth,
    key: keyof MonthlyOverrideFields,
    value: string,
  ) {
    setOverrideDrafts((prev) => {
      const current = prev[ym] ?? EMPTY_OVERRIDE;
      const updated: MonthlyOverrideFields = { ...current, [key]: value };
      if (!isRowModified(updated)) {
        const next = { ...prev };
        delete next[ym];
        return next;
      }
      return { ...prev, [ym]: updated };
    });
    setOverrideErrors((prev) => {
      if (!prev[ym]) return prev;
      const rowErr = { ...prev[ym], [key]: undefined };
      const next = { ...prev };
      if (
        !rowErr.monthlyIncome &&
        !rowErr.fixedExpenses &&
        !rowErr.safetyBuffer
      ) {
        delete next[ym];
      } else {
        next[ym] = rowErr;
      }
      return next;
    });
  }

  function resetRow(ym: YearMonth) {
    setOverrideDrafts((prev) => {
      if (!prev[ym]) return prev;
      const next = { ...prev };
      delete next[ym];
      return next;
    });
    setOverrideErrors((prev) => {
      if (!prev[ym]) return prev;
      const next = { ...prev };
      delete next[ym];
      return next;
    });
  }

  function resetAllOverrides() {
    setOverrideDrafts({});
    setOverrideErrors({});
  }

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const res = parseSetupForm(
      fields,
      overrideDrafts,
      t("setupForm.overridesErrInvalid"),
    );
    if (!res.ok) {
      setErrors(res.errors);
      setOverrideErrors(res.overrideErrors ?? {});
      if (res.overrideErrors) {
        const errMonths = Object.keys(res.overrideErrors);
        if (errMonths.length > 0) {
          setOverridesOpen(true);
          if (!res.overrideErrors[activeMonth]) {
            setSelectedMonth(errMonths[0]!);
          }
        }
      }
      setDateNotice(null);
      return;
    }

    setErrors({});
    setOverrideErrors({});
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

        {/* Collapsible Single-Column Per-Month Adjustments (Optional) */}
        <div className="mt-6 border-t border-[var(--sm-border)] pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              aria-expanded={overridesOpen}
              onClick={() => setOverridesOpen((v) => !v)}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-xl px-2 py-1 text-left text-sm font-bold text-[var(--sm-ink)] hover:bg-[var(--sm-surface-soft)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sm-accent)]"
            >
              <span
                aria-hidden="true"
                className="text-sm font-extrabold text-[var(--sm-accent)]"
              >
                {overridesOpen ? "−" : "+"}
              </span>
              <span>{t("setupForm.overridesToggle")}</span>
              {modifiedMonths.length > 0 && (
                <span className="rounded-full border border-[var(--sm-accent-border)] bg-[var(--sm-accent-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--sm-accent-soft-ink)]">
                  {t("setupForm.overridesModifiedCount", [
                    modifiedMonths.length,
                  ])}
                </span>
              )}
            </button>
          </div>

          {overridesOpen && (
            <div className="mt-3 space-y-3 rounded-2xl border border-[var(--sm-border)] bg-[var(--sm-surface-soft)] p-3.5">
              <p className="text-xs text-[var(--sm-ink-muted)]">
                {t("setupForm.overridesHint")}
              </p>

              {/* Single-column Month dropdown + stacked 3 inputs */}
              <div className="space-y-3">
                <div>
                  <label
                    htmlFor="setup-override-month"
                    className="block text-xs font-semibold text-[var(--sm-ink)]"
                  >
                    {t("setupForm.overridesSelectLabel")}
                  </label>
                  <select
                    id="setup-override-month"
                    value={activeMonth}
                    onChange={(e) =>
                      setSelectedMonth(e.target.value as YearMonth)
                    }
                    className="sm-input mt-1 w-full text-xs font-semibold"
                  >
                    {horizonMonths.map((ym) => {
                      const modified = isRowModified(overrideDrafts[ym]);
                      return (
                        <option key={ym} value={ym}>
                          {ym} — {formatMonthYear(ym, intlLocale)}
                          {modified
                            ? ` • ${t("setupForm.overridesModifiedBadge")}`
                            : ""}
                        </option>
                      );
                    })}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="setup-override-income"
                    className="block text-xs font-semibold text-[var(--sm-ink)]"
                  >
                    {t("setupForm.incomeLabel")}
                  </label>
                  <input
                    id="setup-override-income"
                    type="text"
                    value={activeRow.monthlyIncome}
                    placeholder={baselinePlaceholders.income}
                    onChange={(e) =>
                      updateOverrideField(
                        activeMonth,
                        "monthlyIncome",
                        e.target.value,
                      )
                    }
                    className="sm-input mt-1 w-full text-xs"
                  />
                  {activeRowErr?.monthlyIncome && (
                    <p className="mt-1 text-xs font-medium text-[var(--sm-red-ink)]">
                      {activeRowErr.monthlyIncome}
                    </p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="setup-override-fixed"
                    className="block text-xs font-semibold text-[var(--sm-ink)]"
                  >
                    {t("setupForm.fixedLabel")}
                  </label>
                  <input
                    id="setup-override-fixed"
                    type="text"
                    value={activeRow.fixedExpenses}
                    placeholder={baselinePlaceholders.fixedExpenses}
                    onChange={(e) =>
                      updateOverrideField(
                        activeMonth,
                        "fixedExpenses",
                        e.target.value,
                      )
                    }
                    className="sm-input mt-1 w-full text-xs"
                  />
                  {activeRowErr?.fixedExpenses && (
                    <p className="mt-1 text-xs font-medium text-[var(--sm-red-ink)]">
                      {activeRowErr.fixedExpenses}
                    </p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="setup-override-buffer"
                    className="block text-xs font-semibold text-[var(--sm-ink)]"
                  >
                    {t("setupForm.bufferLabel")}
                  </label>
                  <input
                    id="setup-override-buffer"
                    type="text"
                    value={activeRow.safetyBuffer}
                    placeholder={baselinePlaceholders.safetyBuffer}
                    onChange={(e) =>
                      updateOverrideField(
                        activeMonth,
                        "safetyBuffer",
                        e.target.value,
                      )
                    }
                    className="sm-input mt-1 w-full text-xs"
                  />
                  {activeRowErr?.safetyBuffer && (
                    <p className="mt-1 text-xs font-medium text-[var(--sm-red-ink)]">
                      {activeRowErr.safetyBuffer}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <Button
                    type="button"
                    variant="ghost"
                    compact
                    disabled={!isActiveModified}
                    onClick={() => resetRow(activeMonth)}
                  >
                    {t("setupForm.overridesResetMonth")}
                  </Button>
                  <Button type="submit" variant="primary" compact>
                    {t("setupForm.overridesSaveBtn")}
                  </Button>
                </div>
              </div>

              {/* Compact pills ONLY for months with active overrides */}
              {modifiedMonths.length > 0 && (
                <div className="space-y-2 border-t border-[var(--sm-border)] pt-3">
                  <div className="flex flex-wrap items-center gap-2">
                    {modifiedMonths.map((ym) => {
                      const isCurrent = ym === activeMonth;
                      return (
                        <span
                          key={ym}
                          className={`inline-flex min-h-[34px] items-center gap-1 rounded-full border pl-3 pr-1 text-xs font-semibold ${
                            isCurrent
                              ? "border-[var(--sm-accent)] bg-[var(--sm-accent-soft)] text-[var(--sm-accent-soft-ink)]"
                              : "border-[var(--sm-border-strong)] bg-[var(--sm-surface)] text-[var(--sm-ink)]"
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => setSelectedMonth(ym)}
                            className="sm-num rounded-full py-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sm-accent)]"
                          >
                            {ym} · {t("setupForm.overridesModifiedBadge")}
                          </button>
                          <button
                            type="button"
                            aria-label={t("setupForm.overridesRemoveChipAria", [
                              ym,
                            ])}
                            onClick={() => resetRow(ym)}
                            className="inline-flex h-7 w-7 items-center justify-center rounded-full font-bold hover:bg-[var(--sm-surface-soft)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sm-accent)]"
                          >
                            ×
                          </button>
                        </span>
                      );
                    })}
                  </div>
                  <div className="flex justify-start">
                    <Button
                      type="button"
                      variant="ghost"
                      compact
                      onClick={resetAllOverrides}
                    >
                      {t("setupForm.overridesResetAll")}
                    </Button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </form>
    </Card>
  );
}
