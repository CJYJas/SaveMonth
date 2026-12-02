import { useEffect } from "react";
import {
  ClerkProvider,
  SignedIn,
  SignedOut,
  SignInButton,
  useAuth,
  UserButton,
} from "@clerk/clerk-react";
import { Button, Card, Notice } from "../components/ui";

export type AppMode = "sample" | "live";
export type TokenGetter = () => Promise<string | null>;

interface AuthControlsProps {
  publishableKey: string | undefined;
  mode: AppMode;
  onModeChange: (mode: AppMode) => void;
  onTokenGetterChange?: (getter: TokenGetter | null) => void;
  devBypassAuth?: boolean;
  variant?: "panel" | "header";
}

function ClerkTokenBridge({
  onTokenGetterChange,
}: {
  onTokenGetterChange?: (getter: TokenGetter | null) => void;
}) {
  const { getToken, isSignedIn } = useAuth();

  useEffect(() => {
    if (!onTokenGetterChange) return;
    if (isSignedIn) {
      onTokenGetterChange(() => getToken());
    } else {
      onTokenGetterChange(null);
    }
    return () => onTokenGetterChange(null);
  }, [getToken, isSignedIn, onTokenGetterChange]);

  return null;
}

function ModeToggle({
  mode,
  liveAvailable,
  onModeChange,
  compactLabels = false,
}: {
  mode: AppMode;
  liveAvailable: boolean;
  onModeChange: (mode: AppMode) => void;
  compactLabels?: boolean;
}) {
  return (
    <div
      className="inline-flex flex-wrap items-center gap-1 rounded-2xl bg-[var(--sm-surface-soft)] p-1"
      role="group"
      aria-label="Access mode"
    >
      <Button
        type="button"
        compact
        variant={mode === "sample" ? "primary" : "ghost"}
        onClick={() => onModeChange("sample")}
      >
        {compactLabels ? "Sample" : "Sample mode (no login)"}
      </Button>
      <Button
        type="button"
        compact
        disabled={!liveAvailable}
        variant={mode === "live" && liveAvailable ? "primary" : "ghost"}
        onClick={() => onModeChange("live")}
      >
        {compactLabels ? "Live" : "Live mode"}
      </Button>
    </div>
  );
}

/**
 * Identity-only Clerk auth bar (with optional local-dev-only auth bypass).
 * When VITE_CLERK_PUBLISHABLE_KEY is unset and dev bypass is off, ClerkProvider is not
 * mounted and Sample mode + local features remain available without login.
 */
export function AuthControls({
  publishableKey,
  mode,
  onModeChange,
  onTokenGetterChange,
  devBypassAuth = import.meta.env.DEV &&
    import.meta.env.VITE_DEV_BYPASS_AUTH === "true",
  variant = "panel",
}: AuthControlsProps) {
  const key = publishableKey?.trim();
  const bypassActive = !key && devBypassAuth;

  useEffect(() => {
    if (!onTokenGetterChange) return;
    if (bypassActive && mode === "live") {
      const devTokenGetter: TokenGetter = async () => "dev-bypass";
      onTokenGetterChange(devTokenGetter);
      return () => onTokenGetterChange(null);
    }
    if (!key) {
      onTokenGetterChange(null);
    }
    return undefined;
  }, [bypassActive, key, mode, onTokenGetterChange]);

  if (!key) {
    if (variant === "header") {
      return (
        <div className="flex flex-wrap items-center gap-2">
          <ModeToggle
            mode={bypassActive ? mode : "sample"}
            liveAvailable={bypassActive}
            onModeChange={onModeChange}
            compactLabels
          />
          {bypassActive && mode === "live" && (
            <span className="hidden rounded-full border border-[var(--sm-amber-border)] bg-[var(--sm-amber-bg)] px-2.5 py-1 text-[11px] font-semibold text-[var(--sm-amber-ink)] sm:inline-flex">
              Dev auth
            </span>
          )}
        </div>
      );
    }

    if (bypassActive) {
      return (
        <Card padding="sm" className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="text-sm text-[var(--sm-ink-muted)]">
              <span className="font-semibold text-[var(--sm-ink)]">
                Access Mode:{" "}
              </span>
              Local dev auth bypass is enabled so Live mode routes to{" "}
              <code>/api/llm</code> without Clerk.
            </div>
            <ModeToggle
              mode={mode}
              liveAvailable={true}
              onModeChange={onModeChange}
            />
          </div>
          <Notice tone="warning">
            Local development only (<code>DEV_BYPASS_AUTH</code>). Production
            deployments always require Clerk JWT verification.
          </Notice>
        </Card>
      );
    }

    return (
      <Card padding="sm" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="text-sm text-[var(--sm-ink-muted)]">
            <span className="font-semibold text-[var(--sm-ink)]">
              Access Mode:{" "}
            </span>
            Sample mode and all local features work without login.
          </div>
          <ModeToggle
            mode="sample"
            liveAvailable={false}
            onModeChange={onModeChange}
          />
        </div>
        <Notice tone="info">
          Live AI sign-in is not configured (<code>VITE_CLERK_PUBLISHABLE_KEY</code>{" "}
          unset). Local planning and IndexedDB storage continue without login.
        </Notice>
      </Card>
    );
  }

  return (
    <ClerkProvider publishableKey={key}>
      <ClerkTokenBridge
        {...(onTokenGetterChange ? { onTokenGetterChange } : {})}
      />
      {variant === "header" ? (
        <div className="flex flex-wrap items-center gap-2">
          <ModeToggle
            mode={mode}
            liveAvailable={true}
            onModeChange={onModeChange}
            compactLabels
          />
          <SignedOut>
            <SignInButton mode="modal">
              <Button type="button" variant="secondary" compact>
                Sign in
              </Button>
            </SignInButton>
          </SignedOut>
          <SignedIn>
            <UserButton />
          </SignedIn>
        </div>
      ) : (
        <Card padding="sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <ModeToggle
                mode={mode}
                liveAvailable={true}
                onModeChange={onModeChange}
              />
              <span className="text-xs font-medium text-[var(--sm-ink-muted)]">
                {mode === "sample"
                  ? "Sample mode works without login."
                  : "Sign in with Clerk for live AI quota."}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <SignedOut>
                <SignInButton mode="modal">
                  <Button type="button" variant="secondary" compact>
                    Sign in
                  </Button>
                </SignInButton>
              </SignedOut>
              <SignedIn>
                <UserButton />
              </SignedIn>
            </div>
          </div>
        </Card>
      )}
    </ClerkProvider>
  );
}
