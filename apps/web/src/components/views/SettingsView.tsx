import type { Setup } from "@safemonth/core";
import type { AppMode } from "../../auth/AuthControls";
import { SAMPLE_EVAL_REPORT } from "../../sample/sampleEvalReport";
import type { ProxyReachability } from "../layout/AppShell";
import { EvalSummarySlide } from "../EvalSummarySlide";
import { SetupForm } from "../SetupForm";
import { StorageControls } from "../StorageControls";
import { Button, Card, Notice } from "../ui";

interface SettingsViewProps {
  publishableKey: string | undefined;
  devBypassAuth: boolean;
  mode: AppMode;
  proxyStatus: ProxyReachability;
  setup: Setup | null;
  onApplySetup: (setup: Setup) => void;
  showEvalSlide: boolean;
  onToggleEvalSlide: () => void;
  onLoadSampleSetup: () => void;
  onLoadSampleFixture: () => void;
  storageStatus: "loading" | "empty" | "locked" | "ready" | "error";
  isEncrypted: boolean;
  storageError: string | null;
  onUnlock: (passphrase: string) => Promise<void>;
  onEnableEncryption: (passphrase: string) => Promise<void>;
  onDisableEncryption: () => Promise<void>;
  onClearData: () => Promise<void>;
}

/** Settings tab: Monthly Budget Setup, Access / Proxy status, Demo Rehearsal, and Device Storage. */
export function SettingsView({
  publishableKey,
  devBypassAuth,
  mode,
  proxyStatus,
  setup,
  onApplySetup,
  showEvalSlide,
  onToggleEvalSlide,
  onLoadSampleSetup,
  onLoadSampleFixture,
  storageStatus,
  isEncrypted,
  storageError,
  onUnlock,
  onEnableEncryption,
  onDisableEncryption,
  onClearData,
}: SettingsViewProps) {
  const hasClerk = Boolean(publishableKey?.trim());

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
        <SetupForm setup={setup} onApply={onApplySetup} />

        <div className="space-y-6">
          <Card radius="xl" className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-bold text-[var(--sm-ink)]">
                AI Proxy &amp; Access Status
              </h2>
              <span className="rounded-full border border-[var(--sm-border)] bg-[var(--sm-surface-soft)] px-2.5 py-0.5 text-xs font-semibold text-[var(--sm-ink)]">
                {mode === "live" ? "Live mode" : "Sample mode"}
              </span>
            </div>

            {mode === "sample" ? (
              <Notice tone="info">
                Offline Sample mode runs deterministic local demos with zero
                network calls or API keys.
              </Notice>
            ) : (
              <Notice
                tone={proxyStatus === "connected" ? "success" : "warning"}
              >
                {proxyStatus === "connected"
                  ? "Connected to /api/llm proxy. Live requests route server-side to ILMU."
                  : proxyStatus === "checking"
                    ? "Checking /api/llm proxy reachability..."
                    : "Could not reach /api/llm right now. Ensure `pnpm dev` is running."}
              </Notice>
            )}

            {!hasClerk && devBypassAuth && (
              <Notice tone="warning">
                Local dev auth bypass is active (<code>DEV_BYPASS_AUTH</code>).
                Clerk JWT remains mandatory in production deployments.
              </Notice>
            )}

            {!hasClerk && !devBypassAuth && (
              <Notice tone="info">
                Clerk sign-in is not configured (<code>VITE_CLERK_PUBLISHABLE_KEY</code>{" "}
                unset). Switch <code>VITE_DEV_BYPASS_AUTH=true</code> and{" "}
                <code>DEV_BYPASS_AUTH=true</code> in <code>.env</code> for local
                live ILMU testing without Clerk.
              </Notice>
            )}
          </Card>

          {mode === "sample" && (
            <Card tone="accent" radius="xl" className="space-y-3">
              <div>
                <h2 className="text-base font-bold text-[var(--sm-accent-soft-ink)]">
                  Demo Rehearsal (Offline Sample Mode)
                </h2>
                <p className="mt-1 text-xs text-[var(--sm-ink-muted)]">
                  Runs the full flow without login or network calls.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="primary"
                  compact
                  onClick={onLoadSampleFixture}
                >
                  Load Full Fixture F
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  compact
                  onClick={onLoadSampleSetup}
                >
                  Load Sample Setup
                </Button>
                <Button
                  type="button"
                  variant="soft"
                  compact
                  onClick={onToggleEvalSlide}
                >
                  {showEvalSlide ? "Hide Eval Slide" : "Show Eval Slide"}
                </Button>
              </div>
            </Card>
          )}

          <StorageControls
            storageStatus={storageStatus}
            isEncrypted={isEncrypted}
            errorMessage={storageError}
            onUnlock={onUnlock}
            onEnableEncryption={onEnableEncryption}
            onDisableEncryption={onDisableEncryption}
            onClearData={onClearData}
          />
        </div>
      </div>

      {showEvalSlide && <EvalSummarySlide report={SAMPLE_EVAL_REPORT} />}
    </div>
  );
}
