import { useEffect, useId, useRef, useState } from "react";
import { useT } from "../i18n";

export type HelpPageId =
  | "home"
  | "overview"
  | "plans"
  | "advisor"
  | "wishlist"
  | "behind"
  | "settings";

interface PageHelpButtonProps {
  page: HelpPageId;
}

/**
 * Accessible "?" help button and small popover placed in each page header.
 * Explains what the page does and what setup/data is needed first in all 4 languages.
 */
export function PageHelpButton({ page }: PageHelpButtonProps) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const popoverId = useId();
  const wrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open || typeof document === "undefined") return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setOpen(false);
      }
    }
    function onPointerDown(e: MouseEvent) {
      const target = e.target as Node | null;
      if (wrapRef.current && target && !wrapRef.current.contains(target)) {
        setOpen(false);
      }
    }
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("mousedown", onPointerDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("mousedown", onPointerDown);
    };
  }, [open]);

  const title = t(`help.${page}Title` as never);
  const body = t(`help.${page}Body` as never);
  const needed = t(`help.${page}Needed` as never);

  return (
    <div ref={wrapRef} className="relative inline-flex shrink-0">
      <button
        type="button"
        aria-label={t("help.buttonAria", [title])}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-controls={open ? popoverId : undefined}
        onClick={() => setOpen((v) => !v)}
        className="sm-press inline-flex h-10 w-10 items-center justify-center rounded-full border border-[var(--sm-border-strong)] bg-[var(--sm-surface)] text-sm font-extrabold text-[var(--sm-ink)] hover:bg-[var(--sm-surface-soft)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sm-accent)]"
      >
        ?
      </button>

      {open && (
        <div
          id={popoverId}
          role="dialog"
          aria-label={title}
          className="absolute right-0 top-12 z-40 w-72 max-w-[calc(100vw-2rem)] rounded-2xl border border-[var(--sm-border-strong)] bg-[var(--bg-surface)] p-3.5 text-xs shadow-lg"
        >
          <div className="flex items-start justify-between gap-2">
            <h3 className="font-extrabold text-[var(--sm-ink)]">{title}</h3>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label={t("help.closeBtn")}
              className="inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold text-[var(--sm-ink-muted)] hover:bg-[var(--sm-surface-soft)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sm-accent)]"
            >
              ×
            </button>
          </div>
          <p className="mt-1.5 leading-relaxed text-[var(--sm-ink-muted)]">
            {body}
          </p>
          <p className="mt-2 rounded-xl border border-[var(--sm-border)] bg-[var(--sm-surface-soft)] px-2.5 py-1.5 text-[11px] font-medium text-[var(--sm-ink)]">
            <span className="font-bold">{t("help.neededLabel")} </span>
            {needed}
          </p>
        </div>
      )}
    </div>
  );
}
