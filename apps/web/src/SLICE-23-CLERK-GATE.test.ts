import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import samplePlans from "../../../data/sample-plans.json";
import { App } from "./App";
import {
  AuthControls,
  canPersistToDevice,
  isClerkGateEnabled,
} from "./auth/AuthControls";
import { SignInLanding } from "./auth/SignInLanding";
import { SettingsView } from "./components/views/SettingsView";
import { createTranslator, I18nProvider } from "./i18n";

describe("SLICE-23 Clerk sign-in landing gate & Sample persistence blocking", () => {
  it("GATE-01: enables sign-in gate only when VITE_CLERK_PUBLISHABLE_KEY is set and dev bypass is false", () => {
    expect(isClerkGateEnabled("pk_test_123", false)).toBe(true);
    expect(isClerkGateEnabled("pk_live_abc", false)).toBe(true);
    expect(isClerkGateEnabled("pk_test_123", true)).toBe(false);
    expect(isClerkGateEnabled(undefined, false)).toBe(false);
    expect(isClerkGateEnabled("   ", false)).toBe(false);
  });

  it("GATE-02: renders SignInLanding when Clerk is enabled and user is signed out, never entering AppShell directly", () => {
    const html = renderToStaticMarkup(
      createElement(App, {
        publishableKeyOverride: "pk_test_example",
        devBypassOverride: false,
        clerkAuthOverride: { isLoaded: true, isSignedIn: false },
        signInCtaSlotOverride: createElement(
          "button",
          { type: "button" },
          "Sign in",
        ),
      }),
    );

    expect(html).toContain("SafeMonth");
    expect(html).toContain("Sign in to SafeMonth");
    expect(html).toContain("Try offline Sample mode");
    expect(html).toContain("Bahasa Melayu");
    expect(html).not.toContain('aria-label="Primary navigation"');
  });

  it("GATE-03: renders loading state calmly while Clerk session status loads", () => {
    const html = renderToStaticMarkup(
      createElement(App, {
        publishableKeyOverride: "pk_test_example",
        devBypassOverride: false,
        clerkAuthOverride: { isLoaded: false, isSignedIn: false },
        signInCtaSlotOverride: createElement(
          "button",
          { type: "button" },
          "Sign in",
        ),
      }),
    );

    expect(html).toContain("Checking sign-in status");
    expect(html).not.toContain("Try offline Sample mode");
    expect(html).not.toContain('aria-label="Primary navigation"');
  });

  it("GATE-04: bypasses sign-in gate automatically when dev bypass is active or Clerk key is unset", () => {
    const devBypassHtml = renderToStaticMarkup(
      createElement(App, {
        publishableKeyOverride: "pk_test_example",
        devBypassOverride: true,
      }),
    );
    expect(devBypassHtml).not.toContain("Sign in to SafeMonth");
    expect(devBypassHtml).toContain('aria-label="Primary navigation"');

    const noClerkHtml = renderToStaticMarkup(
      createElement(App, {
        publishableKeyOverride: "",
        devBypassOverride: false,
      }),
    );
    expect(noClerkHtml).not.toContain("Sign in to SafeMonth");
    expect(noClerkHtml).toContain('aria-label="Primary navigation"');
    expect(noClerkHtml).toContain("Sample mode");
    expect(noClerkHtml).toContain("will not be saved unless you sign in");

    const authBypassHtml = renderToStaticMarkup(
      createElement(AuthControls, {
        publishableKey: "pk_test_example",
        devBypassAuth: true,
        mode: "live",
        onModeChange: () => {},
      }),
    );
    expect(authBypassHtml).toContain("Local dev auth bypass");
  });

  it("GATE-05: renders SignInLanding localized across en/ms/zh/ta and both light/dark themes cleanly for 360px", () => {
    for (const theme of ["light", "dark"] as const) {
      for (const lang of ["en", "ms", "zh", "ta"] as const) {
        const t = createTranslator(lang);
        const html = renderToStaticMarkup(
          createElement(
            I18nProvider,
            { value: t },
            createElement(SignInLanding, {
              theme,
              onToggleTheme: () => {},
              language: lang,
              onLanguageChange: () => {},
              t,
              onEnterSampleMode: () => {},
              signInCtaSlot: createElement(
                "button",
                { type: "button" },
                t("signIn.primaryCta"),
              ),
            }),
          ),
        );

        expect(html).toContain(`data-theme="${theme}"`);
        expect(html).toContain("max-w-md");
        expect(html).toContain(t("common.appName"));
        expect(html).toContain(t("header.tagline"));
        expect(html).toContain(t("signIn.title"));
        expect(html).toContain(t("signIn.primaryCta"));
        expect(html).toContain(t("signIn.trySampleCta"));
      }
    }
  });

  it("GATE-06: once signed in via Clerk, renders full AppShell directly in Live mode", () => {
    const html = renderToStaticMarkup(
      createElement(App, {
        publishableKeyOverride: "pk_test_example",
        devBypassOverride: false,
        clerkAuthOverride: { isLoaded: true, isSignedIn: true },
        headerAuthOverride: createElement("span", null, "Signed in"),
      }),
    );

    expect(html).not.toContain("Sign in to SafeMonth");
    expect(html).toContain('aria-label="Primary navigation"');
    expect(html).toContain("Live ·");
    expect(html).not.toContain("will not be saved unless you sign in");
  });

  it("GATE-07: canPersistToDevice blocks IndexedDB writes in Sample mode and unauthenticated sessions", () => {
    expect(
      canPersistToDevice({
        mode: "sample",
        clerkSignedIn: false,
        devBypassAuth: false,
      }),
    ).toBe(false);
    expect(
      canPersistToDevice({
        mode: "sample",
        clerkSignedIn: true,
        devBypassAuth: false,
      }),
    ).toBe(false);
    expect(
      canPersistToDevice({
        mode: "sample",
        clerkSignedIn: false,
        devBypassAuth: true,
      }),
    ).toBe(false);
    expect(
      canPersistToDevice({
        mode: "live",
        clerkSignedIn: false,
        devBypassAuth: false,
      }),
    ).toBe(false);
    expect(
      canPersistToDevice({
        mode: "live",
        clerkSignedIn: true,
        devBypassAuth: false,
      }),
    ).toBe(true);
    expect(
      canPersistToDevice({
        mode: "live",
        clerkSignedIn: false,
        devBypassAuth: true,
      }),
    ).toBe(true);
  });

  it("GATE-08: SettingsView & App show localized non-persisted indicator and Sign in route CTA when persistenceBlocked is true across en/ms/zh/ta", () => {
    for (const lang of ["en", "ms", "zh", "ta"] as const) {
      const t = createTranslator(lang);
      const html = renderToStaticMarkup(
        createElement(
          I18nProvider,
          { value: t },
          createElement(SettingsView, {
            publishableKey: "pk_test_example",
            devBypassAuth: false,
            mode: "sample",
            proxyStatus: "sample",
            language: lang,
            onLanguageChange: () => {},
            letterLanguage: "en",
            onLetterLanguageChange: () => {},
            t,
            setup: samplePlans.setup,
            onApplySetup: () => {},
            showEvalSlide: false,
            onToggleEvalSlide: () => {},
            onLoadSampleSetup: () => {},
            onLoadSampleFixture: () => {},
            storageStatus: "empty",
            isEncrypted: false,
            storageError: null,
            onUnlock: async () => {},
            onEnableEncryption: async () => {},
            onDisableEncryption: async () => {},
            onClearData: async () => {},
            persistenceBlocked: true,
            onReturnToSignIn: () => {},
          }),
        ),
      );

      expect(html).toContain(t("settings.sampleStorageBlocked"));
      expect(html).toContain(t("header.signIn"));
      expect(html).not.toContain(t("storage.savedAuto"));
      expect(html).not.toContain(t("storage.enableEncBtn"));
    }
  });
});
