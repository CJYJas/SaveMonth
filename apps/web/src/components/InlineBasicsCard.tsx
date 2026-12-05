import { useState } from "react";
import type { Setup } from "@safemonth/core";
import { useT } from "../i18n";
import {
  currentCalendarMonth,
  type InlineBasicsFields,
  parseInlineBasicsForm,
} from "../setupStatus";
import { Button, Card, Notice } from "./ui";

interface InlineBasicsCardProps {
  onApplySetup: (setup: Setup) => void;
  pendingSummary?: string | null | undefined;
  initialStartMonth?: string | undefined;
  idPrefix?: string | undefined;
}

/**
 * Inline 3-field basics card rendered wherever computed results require setup.
 * Never pre-fills guessed monthly income or fixed costs. Safety cushion defaults to 0 sen ("No cushion").
 */
export function InlineBasicsCard({
  onApplySetup,
  pendingSummary,
  initialStartMonth,
  idPrefix = "inline-basics",
}: InlineBasicsCardProps) {
  const t = useT();
  const [fields, setFields] = useState<InlineBasicsFields>(() => ({
    income: "",
    fixedCosts: "",
    buffer: "",
    startMonth: initialStartMonth?.trim() || currentCalendarMonth(),
  }));
  const [errors, setErrors] = useState<
    Partial<Record<keyof InlineBasicsFields, string>>
  >({});

  function updateField(key: keyof InlineBasicsFields, val: string) {
    setFields((prev) => ({ ...prev, [key]: val }));
    setErrors((prev) => ({ ...prev, [key]: undefined }));
  }

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const res = parseInlineBasicsForm(fields, {
      incomeRequired: t("firstRun.errIncomeRequired"),
      fixedRequired: t("firstRun.errFixedRequired"),
      bufferInvalid: t("firstRun.errBufferInvalid"),
      monthInvalid: t("firstRun.errMonthInvalid"),
    });
    if (!res.ok) {
      setErrors(res.errors);
      return;
    }
    setErrors({});
    onApplySetup(res.value);
  }

  return (
    <Card tone="soft" radius="xl" className="space-y-3 border-[var(--sm-accent-border)]">
      <div className="space-y-1">
        <h3 className="text-base font-extrabold text-[var(--sm-ink)] sm:text-lg">
          {t("firstRun.basicsCardTitle")}
        </h3>
        <p className="text-xs text-[var(--sm-ink-muted)] sm:text-sm">
          {t("firstRun.basicsCardSubtitle")}
        </p>
      </div>

      {pendingSummary && (
        <Notice tone="info">
          <span className="font-semibold text-[var(--sm-ink)]">
            {pendingSummary}
          </span>
        </Notice>
      )}

      <form onSubmit={handleSubmit} noValidate className="space-y-3">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div>
            <label
              htmlFor={`${idPrefix}-income`}
              className="block text-xs font-semibold text-[var(--sm-ink)]"
            >
              {t("setupForm.incomeLabel")}
            </label>
            <input
              id={`${idPrefix}-income`}
              type="text"
              value={fields.income}
              onChange={(e) => updateField("income", e.target.value)}
              placeholder={t("firstRun.incomeExamplePlaceholder")}
              className="sm-input mt-1 w-full text-xs"
            />
            <p className="mt-1 text-[11px] text-[var(--sm-ink-muted)]">
              {t("firstRun.incomeHelp")}
            </p>
            {errors.income && (
              <p className="mt-1 text-xs font-medium text-[var(--sm-red-ink)]">
                {errors.income}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor={`${idPrefix}-fixed`}
              className="block text-xs font-semibold text-[var(--sm-ink)]"
            >
              {t("setupForm.fixedLabel")}
            </label>
            <input
              id={`${idPrefix}-fixed`}
              type="text"
              value={fields.fixedCosts}
              onChange={(e) => updateField("fixedCosts", e.target.value)}
              placeholder={t("firstRun.fixedExamplePlaceholder")}
              className="sm-input mt-1 w-full text-xs"
            />
            <p className="mt-1 text-[11px] text-[var(--sm-ink-muted)]">
              {t("firstRun.fixedHelp")}
            </p>
            {errors.fixedCosts && (
              <p className="mt-1 text-xs font-medium text-[var(--sm-red-ink)]">
                {errors.fixedCosts}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor={`${idPrefix}-buffer`}
              className="block text-xs font-semibold text-[var(--sm-ink)]"
            >
              {t("firstRun.bufferOptionalLabel")}
            </label>
            <input
              id={`${idPrefix}-buffer`}
              type="text"
              value={fields.buffer}
              onChange={(e) => updateField("buffer", e.target.value)}
              placeholder={t("firstRun.bufferExamplePlaceholder")}
              className="sm-input mt-1 w-full text-xs"
            />
            <p className="mt-1 text-[11px] text-[var(--sm-ink-muted)]">
              {t("firstRun.bufferHelp")}
            </p>
            {errors.buffer && (
              <p className="mt-1 text-xs font-medium text-[var(--sm-red-ink)]">
                {errors.buffer}
              </p>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div className="flex items-center gap-2 text-xs text-[var(--sm-ink-muted)]">
            <label htmlFor={`${idPrefix}-start`} className="font-semibold">
              {t("setupForm.startMonthLabel")}:
            </label>
            <input
              id={`${idPrefix}-start`}
              type="text"
              value={fields.startMonth}
              onChange={(e) => updateField("startMonth", e.target.value)}
              placeholder={t("setupForm.startMonthPlaceholder")}
              className="sm-input w-28 py-1 text-xs"
            />
          </div>
          <Button type="submit" variant="primary" compact>
            {t("firstRun.saveBasicsBtn")}
          </Button>
        </div>
        {errors.startMonth && (
          <p className="text-xs font-medium text-[var(--sm-red-ink)]">
            {errors.startMonth}
          </p>
        )}
      </form>
    </Card>
  );
}
