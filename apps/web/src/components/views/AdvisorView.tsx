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
import { deriveSetupStatus } from "../../setupStatus";
import type { SolverDraftState, WhatIfDraftState } from "../../storage/draftStore";
import { ConstraintSolverPanel } from "../ConstraintSolverPanel";
import { InlineBasicsCard } from "../InlineBasicsCard";
import { PageHelpButton } from "../PageHelpButton";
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
  onApplySetup?: ((setup: Setup) => void) | undefined;
  initialWhatIfDraft?: WhatIfDraftState | undefined;
  onWhatIfDraftChange?: ((draft: WhatIfDraftState) => void) | undefined;
  initialSolverDraft?: SolverDraftState | undefined;
  onSolverDraftChange?: ((draft: SolverDraftState) => void) | undefined;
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
  onApplySetup,
  initialWhatIfDraft,
  onWhatIfDraftChange,
  initialSolverDraft,
  onSolverDraftChange,
  onTranscribeAudio,
}: AdvisorViewProps) {
  const t = useT();
  const setupStatus = deriveSetupStatus(setup);
  const activeSetup = setupStatus === "complete" ? setup : null;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h1 className="text-xl font-extrabold tracking-tight text-[var(--sm-ink)] sm:text-2xl">
            {t("nav.advisor")}
          </h1>
          <p className="mt-0.5 text-xs text-[var(--sm-ink-muted)] sm:text-sm">
            {t("firstRun.advisorEmptyDesc")}
          </p>
        </div>
        <PageHelpButton page="advisor" />
      </div>

      {setupStatus === "missing" && (
        <InlineBasicsCard
          onApplySetup={onApplySetup ?? (() => {})}
          initialStartMonth={setup?.startMonth}
        />
      )}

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
            setup={activeSetup}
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
            initialDraft={initialWhatIfDraft}
            onDraftChange={onWhatIfDraftChange}
            {...(onTranscribeAudio ? { onTranscribeAudio } : {})}
          />
        </div>

        <div className="lg:col-span-6">
          <ConstraintSolverPanel
            setup={activeSetup}
            plans={plans}
            routing={routing}
            mode={mode}
            onPreviewOption={onPreviewOption}
            initialDraft={initialSolverDraft}
            onDraftChange={onSolverDraftChange}
            {...(onTranscribeAudio ? { onTranscribeAudio } : {})}
          />
        </div>
      </div>
    </div>
  );
}
