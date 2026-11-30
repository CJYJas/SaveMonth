import { useEffect } from "react";
import {
  ClerkProvider,
  SignedIn,
  SignedOut,
  SignInButton,
  useAuth,
  UserButton,
} from "@clerk/clerk-react";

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
    <div className="flex flex-wrap items-center gap-2">
      <button
        type="button"
        onClick={() => onModeChange("sample")}
        className={`rounded-md px-3 py-1.5 text-xs font-medium ${
          mode === "sample"
            ? "bg-slate-900 text-white"
            : "border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
        }`}
      >
        Sample mode (no login)
      </button>
      <button
        type="button"
        disabled={!liveAvailable}
        onClick={() => onModeChange("live")}
        className={`rounded-md px-3 py-1.5 text-xs font-medium disabled:cursor-not-allowed disabled:opacity-50 ${
          mode === "live" && liveAvailable
            ? "bg-slate-900 text-white"
            : "border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
        }`}
      >
        Live mode
      </button>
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
      <section className="rounded-lg border border-slate-200 bg-white p-4 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="text-sm text-slate-700">
            <span className="font-medium text-slate-900">Access Mode: </span>
            Sample mode and all local features work without login.
          </div>
          <ModeToggle
            mode="sample"
            liveAvailable={false}
            onModeChange={onModeChange}
          />
        </div>
        <p className="mt-2 rounded-md bg-slate-100 px-3 py-2 text-xs text-slate-700">
          Live AI sign-in is not configured (<code>VITE_CLERK_PUBLISHABLE_KEY</code>{" "}
          unset). Local planning and IndexedDB storage continue without login.
        </p>
      </section>
    );
  }

  return (
    <ClerkProvider publishableKey={key}>
      <ClerkTokenBridge
        {...(onTokenGetterChange ? { onTokenGetterChange } : {})}
      />
      <section className="rounded-lg border border-slate-200 bg-white p-4 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <ModeToggle
              mode={mode}
              liveAvailable={true}
              onModeChange={onModeChange}
            />
            <span className="text-xs text-slate-600">
              {mode === "sample"
                ? "Sample mode works without login."
                : "Sign in with Clerk for live AI quota."}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <SignedOut>
              <SignInButton mode="modal">
                <button
                  type="button"
                  className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50"
                >
                  Sign in
                </button>
              </SignInButton>
            </SignedOut>
            <SignedIn>
              <UserButton />
            </SignedIn>
          </div>
        </div>
      </section>
    </ClerkProvider>
  );
}
