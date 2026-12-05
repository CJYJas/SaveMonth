import type { AppMode } from "../auth/AuthControls";
import { useT } from "../i18n";
import { Button, Notice } from "./ui";

interface FirstVisitBannerProps {
  mode: AppMode;
  onTrySample?: (() => void) | undefined;
  onDismiss: () => void;
}

/**
 * Compact 3-line non-blocking first-visit welcome banner with Sample mode link and local dismissal.
 */
export function FirstVisitBanner({
  mode,
  onTrySample,
  onDismiss,
}: FirstVisitBannerProps) {
  const t = useT();
  return (
    <Notice tone="privacy" className="mb-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1 space-y-1">
          <p className="text-xs font-extrabold text-[var(--sm-ink)] sm:text-sm">
            {t("firstRun.welcomeTitle")}
          </p>
          <p className="text-xs leading-relaxed text-[var(--sm-ink-muted)]">
            {t("firstRun.welcomeLine1")}
          </p>
          <p className="text-xs leading-relaxed text-[var(--sm-ink-muted)]">
            {t("firstRun.welcomeLine2")}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {onTrySample && (
            <Button
              type="button"
              variant="secondary"
              compact
              onClick={onTrySample}
            >
              {mode === "sample"
                ? t("firstRun.welcomeLoadSampleBtn")
                : t("firstRun.welcomeTrySampleBtn")}
            </Button>
          )}
          <Button type="button" variant="ghost" compact onClick={onDismiss}>
            {t("firstRun.welcomeDismissBtn")}
          </Button>
        </div>
      </div>
    </Notice>
  );
}
