import { createContext, useContext, useEffect } from "react";
import {
  ClerkProvider,
  SignedIn,
  SignedOut,
  SignInButton,
  useAuth,
  UserButton,
} from "@clerk/clerk-react";
import { Button, Card, Notice } from "../components/ui";
import { useT } from "../i18n";

export type AppMode = "sample" | "live";
export type TokenGetter = () => Promise<string | null>;

/**
 * Tracks whether a parent `<ClerkProvider>` is already mounted at the app entry point
 * so `<AuthControls>` inside `<AppShell>` does not mount a nested `<ClerkProvider>`.
 */
export const ClerkMountedContext = createContext(false);

/**
 * Clerk authentication gate is active whenever `VITE_CLERK_PUBLISHABLE_KEY` is set
 * and local dev auth bypass (`VITE_DEV_BYPASS_AUTH=true` in Vite dev) is off.
 */
export function isClerkGateEnabled(
  publishableKey: string | undefined,
  devBypassAuth: boolean,
): boolean {
  return Boolean(publishableKey?.trim()) && !devBypassAuth;
}

/**
 * Local dev auth bypass is permitted ONLY during Vite dev mode (`DEV === true`, `PROD !== true`).
 * Production builds compile `import.meta.env.DEV` to `false` so Vite/Rollup strips bypass code.
 */
export function isDevBypassEnabled(
  env: {
    DEV?: boolean;
    PROD?: boolean;
    MODE?: string;
    VITE_DEV_BYPASS_AUTH?: string;
  } = import.meta.env,
): boolean {
  return (
    env.DEV === true &&
    env.PROD !== true &&
    env.MODE !== "production" &&
    env.VITE_DEV_BYPASS_AUTH === "true"
  );
}

export function canPersistToDevice(params: {
  mode: AppMode;
  clerkSignedIn: boolean;
  devBypassAuth: boolean;
}): boolean {
  if (params.mode !== "live") return false;
  return params.clerkSignedIn || params.devBypassAuth;
}

interface AuthControlsProps {
  publishableKey: string | undefined;
  mode: AppMode;
  onModeChange: (mode: AppMode) => void;
  onTokenGetterChange?: (getter: TokenGetter | null) => void;
  onReturnToSignIn?: (() => void) | undefined;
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
  const t = useT();
  return (
    <div
      className="inline-flex flex-wrap items-center gap-1 rounded-2xl bg-[var(--sm-surface-soft)] p-1"
      role="group"
      aria-label={t("header.accessModeAria")}
    >
      <Button
        type="button"
        compact
        variant={mode === "sample" ? "primary" : "ghost"}
        onClick={() => onModeChange("sample")}
      >
        {compactLabels
          ? t("header.sampleToggleCompact")
          : t("header.sampleToggleFull")}
      </Button>
      <Button
        type="button"
        compact
        disabled={!liveAvailable}
        variant={mode === "live" && liveAvailable ? "primary" : "ghost"}
        onClick={() => onModeChange("live")}
      >
        {compactLabels
          ? t("header.liveToggleCompact")
          : t("header.liveToggleFull")}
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
  onReturnToSignIn,
  devBypassAuth = isDevBypassEnabled(),
  variant = "panel",
}: AuthControlsProps) {
  const t = useT();
  const insideClerkProvider = useContext(ClerkMountedContext);
  const key = publishableKey?.trim();
  // Hard compile-time guard: import.meta.env.DEV is false in `vite build`,
  // ensuring production bundles strip dev bypass code even if VITE_DEV_BYPASS_AUTH=true.
  const bypassAllowed =
    import.meta.env.DEV && !import.meta.env.PROD && import.meta.env.MODE !== "production";
  const bypassActive = bypassAllowed && devBypassAuth;

  useEffect(() => {
    if (!onTokenGetterChange) return;
    if (bypassActive && mode === "live") {
      const devTokenGetter: TokenGetter = async () => "dev-bypass";
      onTokenGetterChange(devTokenGetter);
      return () => onTokenGetterChange(null);
    }
    if (!key || bypassActive) {
      onTokenGetterChange(null);
    }
    return undefined;
  }, [bypassActive, key, mode, onTokenGetterChange]);

  if (!key || bypassActive) {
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
              {t("header.devAuthBadge")}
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
                {t("auth.accessModeLabel")}{" "}
              </span>
              Sample mode works without login. Local dev auth bypass is enabled
              so Live mode routes to /api/llm.
            </div>
            <ModeToggle
              mode={mode}
              liveAvailable={true}
              onModeChange={onModeChange}
            />
          </div>
          <Notice tone="warning">
            Live AI sign-in is not configured (
            <code>VITE_CLERK_PUBLISHABLE_KEY</code> unset). Local dev auth
            bypass active (<code>DEV_BYPASS_AUTH</code>); production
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
              {t("auth.accessModeLabel")}{" "}
            </span>
            {t("auth.sampleWorksNoLogin")}
          </div>
          <ModeToggle
            mode="sample"
            liveAvailable={false}
            onModeChange={onModeChange}
          />
        </div>
        <Notice tone="info">{t("auth.liveNotConfiguredPrefix")}</Notice>
      </Card>
    );
  }

  const clerkInner = (
    <>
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
            {onReturnToSignIn ? (
              <Button
                type="button"
                variant="secondary"
                compact
                onClick={onReturnToSignIn}
              >
                {t("header.signIn")}
              </Button>
            ) : (
              <SignInButton mode="modal">
                <Button type="button" variant="secondary" compact>
                  {t("header.signIn")}
                </Button>
              </SignInButton>
            )}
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
                  ? t("auth.sampleFooterText")
                  : t("auth.liveFooterText")}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <SignedOut>
                {onReturnToSignIn ? (
                  <Button
                    type="button"
                    variant="secondary"
                    compact
                    onClick={onReturnToSignIn}
                  >
                    {t("header.signIn")}
                  </Button>
                ) : (
                  <SignInButton mode="modal">
                    <Button type="button" variant="secondary" compact>
                      {t("header.signIn")}
                    </Button>
                  </SignInButton>
                )}
              </SignedOut>
              <SignedIn>
                <UserButton />
              </SignedIn>
            </div>
          </div>
        </Card>
      )}
    </>
  );

  if (insideClerkProvider) {
    return clerkInner;
  }

  return (
    <ClerkProvider publishableKey={key}>
      <ClerkMountedContext.Provider value={true}>
        {clerkInner}
      </ClerkMountedContext.Provider>
    </ClerkProvider>
  );
}
