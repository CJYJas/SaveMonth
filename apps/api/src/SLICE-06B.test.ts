import { describe, expect, it } from "vitest";
import { createProxyProvider } from "@safemonth/ai";
import { handleLlm, type LlmLogEntry } from "./llm";
import { createQuotaChecker, type QuotaStore } from "./middleware/quota";
import type { TokenVerifier } from "./middleware/verifyToken";
import { createOpenRouterUpstream } from "./upstream";

function createMemoryQuotaStore(): QuotaStore & { counts: Map<string, number> } {
  const counts = new Map<string, number>();
  return {
    counts,
    async get(key) {
      return counts.get(key) ?? 0;
    },
    async incrementWithTtl(key) {
      const next = (counts.get(key) ?? 0) + 1;
      counts.set(key, next);
      return next;
    },
  };
}

const okVerifier: TokenVerifier = async (token) =>
  token === "live-user-token"
    ? { ok: true, userId: "user_live_1" }
    : { ok: false, status: 401, error: "unauthorized" };

const fixedNow = () => new Date("2026-11-30T12:00:00.000Z");

describe("SLICE-06B end-to-end ProxyProvider -> handleLlm -> OpenRouter adapter", () => {
  it("SLICE-06B: browser ProxyProvider completes end-to-end through handleLlm and OpenRouter adapter against fake upstream", async () => {
    const quotaStore = createMemoryQuotaStore();
    const logs: LlmLogEntry[] = [];
    let openRouterAuth = "";
    let openRouterModel = "";

    const fakeOpenRouterFetch: typeof fetch = async (_url, init) => {
      const headers = init?.headers as Record<string, string>;
      openRouterAuth = headers.Authorization ?? "";
      const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
      openRouterModel = String(body.model ?? "");

      return new Response(
        JSON.stringify({
          choices: [{ message: { content: "verified-reply" } }],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    };

    const upstream = createOpenRouterUpstream(
      {
        OPENROUTER_API_KEY: "or-secret-key",
        OPENROUTER_MODEL: "test/primary-model",
        OPENROUTER_MODEL_READER: "test/reader-model",
      },
      fakeOpenRouterFetch,
    );

    const browserProxyFetch: typeof fetch = async (_url, init) => {
      const headers = init?.headers as Record<string, string>;
      const proxyRes = await handleLlm(
        {
          method: init?.method ?? "POST",
          headers,
          body: JSON.parse(String(init?.body)),
        },
        {
          verifyToken: okVerifier,
          quota: createQuotaChecker(quotaStore, { limit: 60, now: fixedNow }),
          upstream,
          log: (entry) => logs.push(entry),
          now: fixedNow,
        },
      );

      return new Response(JSON.stringify(proxyRes.body), {
        status: proxyRes.status,
        headers: { "Content-Type": "application/json" },
      });
    };

    const proxyProvider = createProxyProvider({
      endpoint: "/api/llm",
      getToken: async () => "live-user-token",
      fetchImpl: browserProxyFetch,
    });

    const result = await proxyProvider.complete({
      role: "reader",
      system: "Extract plan",
      messages: [{ role: "user", content: "Phone RM100/bulan" }],
      temperature: 0.7,
    });

    expect(result).toEqual({ text: "verified-reply" });
    expect(openRouterAuth).toBe("Bearer or-secret-key");
    expect(openRouterModel).toBe("test/reader-model");
    expect(quotaStore.counts.get("quota:user_live_1:2026-11-30")).toBe(1);
    expect(logs).toEqual([
      {
        userId: "user_live_1",
        timestamp: "2026-11-30T12:00:00.000Z",
        role: "reader",
        status: 200,
      },
    ]);
  });

  it("SLICE-06B: unconfigured OpenRouter env returns 501 provider_not_configured without incrementing quota", async () => {
    const quotaStore = createMemoryQuotaStore();
    const res = await handleLlm(
      {
        method: "POST",
        headers: { authorization: "Bearer live-user-token" },
        body: {
          role: "agent",
          system: "sys",
          messages: [{ role: "user", content: "hi" }],
        },
      },
      {
        verifyToken: okVerifier,
        quota: createQuotaChecker(quotaStore, { limit: 60, now: fixedNow }),
        upstream: createOpenRouterUpstream({}),
        log: () => {},
        now: fixedNow,
      },
    );

    expect(res).toEqual({
      status: 501,
      body: { error: "provider_not_configured" },
    });
    expect(quotaStore.counts.size).toBe(0);
  });

  it("SLICE-06B: falls back to secondary OpenRouter model when primary model fails", async () => {
    const seenModels: string[] = [];
    const fakeOpenRouterFetch: typeof fetch = async (_url, init) => {
      const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
      const model = String(body.model ?? "");
      seenModels.push(model);

      if (model === "test/primary-model") {
        return new Response("upstream error", { status: 502 });
      }
      return new Response(
        JSON.stringify({
          choices: [{ message: { content: "from-fallback-model" } }],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    };

    const quotaStore = createMemoryQuotaStore();
    const res = await handleLlm(
      {
        method: "POST",
        headers: { authorization: "Bearer live-user-token" },
        body: {
          role: "agent",
          system: "sys",
          messages: [{ role: "user", content: "hi" }],
        },
      },
      {
        verifyToken: okVerifier,
        quota: createQuotaChecker(quotaStore, { limit: 60, now: fixedNow }),
        upstream: createOpenRouterUpstream(
          {
            OPENROUTER_API_KEY: "or-secret-key",
            OPENROUTER_MODEL: "test/primary-model",
            OPENROUTER_FALLBACK_MODEL: "test/fallback-model",
          },
          fakeOpenRouterFetch,
        ),
        log: () => {},
        now: fixedNow,
      },
    );

    expect(seenModels).toEqual([
      "test/primary-model",
      "test/primary-model",
      "test/fallback-model",
    ]);
    expect(res).toEqual({
      status: 200,
      body: { text: "from-fallback-model" },
    });
    expect(quotaStore.counts.get("quota:user_live_1:2026-11-30")).toBe(1);
  });
});
