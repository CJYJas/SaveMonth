import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Analytics } from "@vercel/analytics/react";
import { sanitizeAnalyticsEvent } from "./analytics";

describe("SLICE-29 Vercel Web Analytics integration", () => {
  it("ANALYTICS-01: strips query parameters and hash fragments from analytics event URLs", () => {
    const cleaned = sanitizeAnalyticsEvent({
      type: "pageview",
      url: "https://savemonth.vercel.app/app/overview?token=secret_123&income=4000#draft",
    });
    expect(cleaned).toEqual({
      type: "pageview",
      url: "https://savemonth.vercel.app/app/overview",
    });

    const relativeCleaned = sanitizeAnalyticsEvent({
      type: "event",
      url: "/app/plans?foo=bar#hash",
    });
    expect(relativeCleaned).toEqual({
      type: "event",
      url: "/app/plans",
    });
  });

  it("ANALYTICS-02: Analytics component renders safely in SSR without throwing", () => {
    const html = renderToStaticMarkup(
      createElement(Analytics, { beforeSend: sanitizeAnalyticsEvent }),
    );
    expect(html).toBe("");
  });

  it("ANALYTICS-03: vercel.json excludes /_vercel/ and /api/ from SPA index.html rewrites", () => {
    const raw = readFileSync(
      resolve(__dirname, "../../../vercel.json"),
      "utf8",
    );
    const config = JSON.parse(raw) as {
      rewrites?: Array<{ source: string; destination: string }>;
    };
    const spaRewrite = config.rewrites?.[0];
    expect(spaRewrite).toBeDefined();
    const re = new RegExp(`^${spaRewrite!.source}$`);
    expect(re.test("/app/overview")).toBe(true);
    expect(re.test("/api/llm")).toBe(false);
    expect(re.test("/_vercel/insights/script.js")).toBe(false);
  });
});
