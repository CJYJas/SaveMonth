import type { Plan, Purchase, Schedule, Setup, YearMonth } from "@safemonth/core";
import type {
  CompletionProvenance,
  FixRedMonthResult,
  RoleRouting,
  VerifiedFix,
  WhatIfResult,
} from "@safemonth/ai";
import type { AppMode } from "../../auth/AuthControls";
import type { CommitPlansResult } from "../../fixApply";
import { useT } from "../../i18n";
import { ConstraintSolverPanel } from "../ConstraintSolverPanel";
import { WhatIfPanel } from "../WhatIfPanel";
import { Button, Notice } from "../ui";

interface AdvisorViewProps {
  setup: Setup | null;
  plans: readonly Plan[];
  routing: RoleRouting | null;
  mode: AppMode;
  activeResult: WhatIfResult | null;
  activeSchedule: Schedule | null;
  fixResult: FixRedMonthResult | null;
  pendingAutoFix: boolean;
  targetFixMonth?: YearMonth | null;
  hasPreviewApplied: boolean;
  onAutoFixConsumed: () => void;
  onResult: (result: WhatIfResult) => void;
  onFixResult: (result: FixRedMonthResult) => void;
  onApplyFix: (fix: VerifiedFix) => void;
  onCommitPlans?: ((nextPlans: Plan[]) => Promise<CommitPlansResult> | CommitPlansResult) | undefined;
  onUndoFixApplied?: (() => void) | undefined;
  onClearResult: () => void;
  onPreviewOption: (option: { schedule: Schedule; purchase: Purchase }) => void;
  onOpenOverview: () => void;
  onTranscribeAudio?: (audio: Blob) => Promise<{
    text: string;
    provenance?: CompletionProvenance;
  }>;
}

/** Advisor tab: 12-column desktop split for What-If voice/text agent + Constrained Option Solver. */
export function AdvisorView({
  setup,
  plans,
  routing,
  mode,
  activeResult,
  activeSchedule,
  fixResult,
  pendingAutoFix,
  targetFixMonth = null,
  hasPreviewApplied,
  onAutoFixConsumed,
  onResult,
  onFixResult,
  onApplyFix,
  onCommitPlans,
  onUndoFixApplied,
  onClearResult,
  onPreviewOption,
  onOpenOverview,
  onTranscribeAudio,
}: AdvisorViewProps) {
  const t = useT();
  return (
    <div className="space-y-4">
      {hasPreviewApplied && (
        <Notice tone="success">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold">
              {t("advisor.previewUpdated")}
            </span>
            <Button
              type="button"
              variant="secondary"
              compact
              onClick={onOpenOverview}
            >
              {t("advisor.viewOutlookBtn")}
            </Button>
          </div>
        </Notice>
      )}

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        <div className="lg:col-span-6">
          <WhatIfPanel
            setup={setup}
            plans={plans}
            routing={routing}
            mode={mode}
            activeResult={activeResult}
            activeSchedule={activeSchedule}
            fixResult={fixResult}
            pendingAutoFix={pendingAutoFix}
            targetFixMonth={targetFixMonth}
            onAutoFixConsumed={onAutoFixConsumed}
            onResult={onResult}
            onFixResult={onFixResult}
            onApplyFix={onApplyFix}
            {...(onCommitPlans ? { onCommitPlans } : {})}
            {...(onUndoFixApplied ? { onUndoFixApplied } : {})}
            onClearResult={onClearResult}
            {...(onTranscribeAudio ? { onTranscribeAudio } : {})}
          />
        </div>

        <div className="lg:col-span-6">
          <ConstraintSolverPanel
            setup={setup}
            plans={plans}
            routing={routing}
            mode={mode}
            onPreviewOption={onPreviewOption}
            {...(onTranscribeAudio ? { onTranscribeAudio } : {})}
          />
        </div>
      </div>
    </div>
  );
}
