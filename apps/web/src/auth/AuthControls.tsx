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
}: {
  mode: AppMode;
  liveAvailable: boolean;
  onModeChange: (mode: AppMode) => void;
}) {
  return (
    <div
      className="inline-flex flex-wrap items-center gap-2 rounded-2xl bg-[var(--sm-surface-soft)] p-1.5"
      role="group"
      aria-label="Access mode"
    >
      <Button
        type="button"
        compact
        variant={mode === "sample" ? "primary" : "ghost"}
        onClick={() => onModeChange("sample")}
      >
        Sample mode (no login)
      </Button>
      <Button
        type="button"
        compact
        disabled={!liveAvailable}
        variant={mode === "live" && liveAvailable ? "primary" : "ghost"}
        onClick={() => onModeChange("live")}
      >
        Live mode
      </Button>
    </div>
  );
}

/**
 * Identity-only Clerk auth bar.
 * When VITE_CLERK_PUBLISHABLE_KEY is unset, ClerkProvider is not mounted
 * and Sample mode + local features remain available without login.
 */
export function AuthControls({
  publishableKey,
  mode,
  onModeChange,
  onTokenGetterChange,
}: AuthControlsProps) {
  const key = publishableKey?.trim();
  if (!key) {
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
    </ClerkProvider>
  );
}
