import { useState } from "react";
import type { Plan, Setup } from "@safemonth/core";
import type {
  CompletionProvenance,
  PlanDraft,
  RoleRouting,
} from "@safemonth/ai";
import type { AppMode } from "../../auth/AuthControls";
import { useT } from "../../i18n";
import type { PlanImportDraftState } from "../../storage/draftStore";
import { FeeCheckerCard } from "../FeesAndDrafterPanel";
import { PageHelpButton } from "../PageHelpButton";
import { PlanForm, type PlanFormPrefill } from "../PlanForm";
import { PlanImportPanel } from "../PlanImportPanel";
import { Button, Notice } from "../ui";

interface PlansViewProps {
  setup: Setup | null;
  plans: readonly Plan[];
  routing: RoleRouting | null;
  mode: AppMode;
  fallbackEnabled: boolean;
  nextPlanId: string;
  manualNotice: string | null;
  onPlanConfirmed: (plan: Plan) => void;
  onOpenManualForm: (reason: string) => void;
  onAddPlan: (plan: Plan) => void;
  onRemovePlan: (id: string) => void;
  initialDraft?: PlanImportDraftState | undefined;
  onDraftChange?: ((draft: PlanImportDraftState) => void) | undefined;
  onTranscribeAudio?: (audio: Blob) => Promise<{
    text: string;
    provenance?: CompletionProvenance;
  }>;
}

/** Plans tab: side-by-side receipt/text scanner + active instalment list on desktop. */
export function PlansView({
  setup,
  plans,
  routing,
  mode,
  fallbackEnabled,
  nextPlanId,
  manualNotice,
  onPlanConfirmed,
  onOpenManualForm,
  onAddPlan,
  onRemovePlan,
  initialDraft,
  onDraftChange,
  onTranscribeAudio,
}: PlansViewProps) {
  const t = useT();
  const [mobileSection, setMobileSection] = useState<"scan" | "active">(
    "scan",
  );
  const [prefill, setPrefill] = useState<PlanFormPrefill | null>(null);
  const [feePlan, setFeePlan] = useState<Plan | null>(null);

  function handlePrefillManualForm(draft: PlanDraft, notice: string) {
    setPrefill((prev) => ({ seq: (prev?.seq ?? 0) + 1, draft, notice }));
    setMobileSection("active");
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h1 className="text-xl font-extrabold tracking-tight text-[var(--sm-ink)] sm:text-2xl">
            {t("nav.plans")}
          </h1>
          <p className="mt-0.5 text-xs text-[var(--sm-ink-muted)] sm:text-sm">
            {t("firstRun.plansEmptyDesc")}
          </p>
        </div>
        <PageHelpButton page="plans" />
      </div>

      {manualNotice && <Notice tone="warning">{manualNotice}</Notice>}

      <div
        className="grid grid-cols-2 gap-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1.5 lg:hidden"
        role="tablist"
        aria-label={t("plansView.tabAria")}
      >
        <Button
          type="button"
          role="tab"
          aria-selected={mobileSection === "scan"}
          variant={mobileSection === "scan" ? "primary" : "ghost"}
          compact
          className="w-full"
          onClick={() => setMobileSection("scan")}
        >
          {t("plansView.scanOrPaste")}
        </Button>
        <Button
          type="button"
          role="tab"
          aria-selected={mobileSection === "active"}
          variant={mobileSection === "active" ? "primary" : "ghost"}
          compact
          className="w-full"
          onClick={() => setMobileSection("active")}
        >
          {t("plansView.activePlansCount", [plans.length])}
        </Button>
      </div>

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
        <div className={mobileSection === "scan" ? "block" : "hidden lg:block"}>
          <PlanImportPanel
            setup={setup}
            existingPlans={plans}
            routing={routing}
            mode={mode}
            fallbackEnabled={fallbackEnabled}
            nextPlanId={nextPlanId}
            onPlanConfirmed={(plan) => {
              setPrefill(null);
              onPlanConfirmed(plan);
              setMobileSection("active");
            }}
            onOpenManualForm={(reason) => {
              onOpenManualForm(reason);
              setMobileSection("active");
            }}
            onPrefillManualForm={handlePrefillManualForm}
            initialDraft={initialDraft}
            onDraftChange={onDraftChange}
            {...(onTranscribeAudio ? { onTranscribeAudio } : {})}
          />
        </div>

        <div
          className={`space-y-4 ${mobileSection === "active" ? "block" : "hidden lg:block"}`}
        >
          <PlanForm
            plans={plans}
            prefill={prefill}
            onClearPrefill={() => setPrefill(null)}
            onAddPlan={(plan) => {
              setPrefill(null);
              onAddPlan(plan);
            }}
            onRemovePlan={(id) => {
              if (feePlan?.id === id) setFeePlan(null);
              onRemovePlan(id);
            }}
            onCheckFees={(plan) => setFeePlan(plan)}
          />
          {feePlan && (
            <FeeCheckerCard
              routing={routing}
              mode={mode}
              planName={feePlan.name}
              onClose={() => setFeePlan(null)}
            />
          )}
        </div>
      </div>
    </div>
  );
}
