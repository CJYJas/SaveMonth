import type { Plan, Setup } from "@safemonth/core";
import type { RoleRouting } from "@safemonth/ai";
import type { AppMode } from "../../auth/AuthControls";
import { FeesAndDrafterPanel } from "../FeesAndDrafterPanel";

interface ToolsViewProps {
  setup: Setup | null;
  plans: readonly Plan[];
  routing: RoleRouting | null;
  mode: AppMode;
}

/** Tools tab: Terms Fee Flag Scanner + Hardship / Restructuring Drafter side-by-side on desktop. */
export function ToolsView({ setup, plans, routing, mode }: ToolsViewProps) {
  return (
    <FeesAndDrafterPanel
      setup={setup}
      plans={plans}
      routing={routing}
      mode={mode}
    />
  );
}
