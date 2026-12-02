import type { Plan, Setup } from "@safemonth/core";
import type { CompletionProvenance, RoleRouting } from "@safemonth/ai";
import type { AppMode } from "../../auth/AuthControls";
import { PlanForm } from "../PlanForm";
import { PlanImportPanel } from "../PlanImportPanel";
import { Notice } from "../ui";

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
  onTranscribeAudio,
}: PlansViewProps) {
  return (
    <div className="space-y-4">
      {manualNotice && <Notice tone="warning">{manualNotice}</Notice>}

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
        <PlanImportPanel
          setup={setup}
          existingPlans={plans}
          routing={routing}
          mode={mode}
          fallbackEnabled={fallbackEnabled}
          nextPlanId={nextPlanId}
          onPlanConfirmed={onPlanConfirmed}
          onOpenManualForm={onOpenManualForm}
          {...(onTranscribeAudio ? { onTranscribeAudio } : {})}
        />

        <PlanForm
          plans={plans}
          onAddPlan={onAddPlan}
          onRemovePlan={onRemovePlan}
        />
      </div>
    </div>
  );
}
