import { useT } from "../i18n";
import { Button, Notice } from "./ui";

export interface RestoredWorkBannerProps {
  onDiscard: () => void;
}

/**
 * Calm banner shown when unfinished drafts were restored from local storage.
 * Provides an explicit Discard action that clears unsaved drafts without touching committed plans.
 */
export function RestoredWorkBanner({ onDiscard }: RestoredWorkBannerProps) {
  const t = useT();
  return (
    <Notice tone="info" className="mb-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="min-w-0 text-xs font-semibold text-[var(--sm-ink)] sm:text-sm">
          {t("draft.restoredBanner")}
        </span>
        <Button type="button" variant="secondary" compact onClick={onDiscard}>
          {t("draft.discard")}
        </Button>
      </div>
    </Notice>
  );
}
