import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AuthControls } from "./auth/AuthControls";

describe("SLICE-05 web auth", () => {
  it("SLICE-05: when VITE_CLERK_PUBLISHABLE_KEY is unset, shows designed notice and keeps Sample mode available", () => {
    const html = renderToStaticMarkup(
      createElement(AuthControls, {
        publishableKey: undefined,
        mode: "sample",
        onModeChange: () => {},
      }),
    );

    expect(html).toContain("Sample mode");
    expect(html).toContain("without login");
    expect(html).toContain("Live AI sign-in is not configured");
  });
});
