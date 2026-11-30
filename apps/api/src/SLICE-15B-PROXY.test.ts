import { describe, expect, it } from "vitest";
import { createMockProvider, createProxyProvider } from "@safemonth/ai";
import { handleLlm, type LlmLogEntry } from "./llm";
import { createQuotaChecker, type QuotaStore } from "./middleware/quota";
import type { TokenVerifier } from "./middleware/verifyToken";
import { createLlmUpstream } from "./upstream";

function createMemoryQuotaStore(
  initialTotal = 0,
  initialEscalation = 0,
): QuotaStore & { counts: Map<string, number> } {
  const counts = new Map<string, number>();
  if (initialTotal > 0) {
    counts.set("quota:user_live:2026-11-30", initialTotal);
  }
  if (initialEscalation > 0) {
    counts.set("quota:escalation:user_live:2026-11-30", initialEscalation);
  }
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
  token === "live-jwt"
    ? { ok: true, userId: "user_live" }
    : { ok: false, status: 401, error: "unauthorized" };

const fixedNow = () => new Date("2026-11-30T14:00:00.000Z");

describe("SLICE-15 Step 1b: proxy cascade, escalation quota, and provenance", () => {
  it("SLICE-15-1B-01: server retries primary on transport error without double-counting quota", async () => {
    const store = createMemoryQuotaStore(0, 0);
    const logs: LlmLogEntry[] = [];
    let primaryAttempts = 0;

    const upstream = createLlmUpstream(
      {
        ILMU_API_KEY: "ilmu-secret",
        ILMU_API_URL: "https://api.ilmu.ai/v1",
      },
      undefined,
      {
        createIlmuModelProvider: ({ model }) => ({
          name: `ilmu:${model}`,
          providerId: "ilmu",
          model,
          capabilities: {
            image: true,
            jsonMode: true,
            toolCalling: true,
            temperature: true,
          },
          async complete() {
            primaryAttempts += 1;
            if (primaryAttempts === 1) {
              throw new Error("network_timeout");
            }
            return {
              text: '{"plans":[]}',
              usage: {
                inputTokens: 80,
                outputTokens: 20,
                reasoningTokens: 10,
              },
            };
          },
        }),
      },
    );

    const browserFetch: typeof fetch = async (_url, init) => {
      const res = await handleLlm(
        {
          method: init?.method ?? "POST",
          headers: init?.headers as Record<string, string>,
          body: JSON.parse(String(init?.body)),
        },
        {
          verifyToken: okVerifier,
          quota: createQuotaChecker(store, {
            limit: 60,
            escalationLimit: 15,
            now: fixedNow,
          }),
          upstream,
          log: (e) => logs.push(e),
          now: fixedNow,
        },
      );
      return new Response(JSON.stringify(res.body), {
        status: res.status,
        headers: { "Content-Type": "application/json" },
      });
    };

    const proxy = createProxyProvider({
      getToken: async () => "live-jwt",
      fetchImpl: browserFetch,
    });

    const out = await proxy.complete({
      role: "agent",
      system: "sys",
      messages: [{ role: "user", content: "Check RM3000" }],
    });

    expect(primaryAttempts).toBe(2);
    // Retried once cleanly -> quota counted ONCE (not twice!)
    expect(store.counts.get("quota:user_live:2026-11-30")).toBe(1);
    expect(
      store.counts.get("quota:escalation:user_live:2026-11-30") ?? 0,
    ).toBe(0);
    expect(out.provenance).toMatchObject({
      role: "agent",
      provider: "ilmu",
      model: "ilmu-glm-5.3-flash",
      escalated: false,
      fellBack: false,
      inputTokens: 80,
      outputTokens: 20,
      reasoningTokens: 10,
    });
    expect(JSON.stringify(logs)).not.toContain("RM3000");
    expect(JSON.stringify(logs)).not.toContain("ilmu-secret");
  });

  it("SLICE-15-1B-02: ALLOW_FALLBACK defaults false; enabled fallback only works on allowed roles (never reader)", async () => {
    let openRouterCalls = 0;

    const buildUpstream = (allowFallback?: string) =>
      createLlmUpstream(
        {
          ILMU_API_KEY: "ilmu-secret",
          ILMU_API_URL: "https://api.ilmu.ai/v1",
          OPENROUTER_API_KEY: "or-secret",
          OPENROUTER_MODEL: "fallback/model",
          ...(allowFallback !== undefined ? { ALLOW_FALLBACK: allowFallback } : {}),
        },
        undefined,
        {
          createIlmuModelProvider: ({ model }) => ({
            name: `ilmu:${model}`,
            providerId: "ilmu",
            model,
            capabilities: {
              image: true,
              jsonMode: true,
              toolCalling: true,
              temperature: true,
            },
            async complete() {
              throw new Error("ilmu_503");
            },
          }),
          createOpenRouterModelProvider: ({ model }) => ({
            name: `openrouter:${model}`,
            providerId: "openrouter",
            model,
            capabilities: {
              image: true,
              jsonMode: true,
              toolCalling: true,
              temperature: true,
            },
            async complete() {
              openRouterCalls += 1;
              return {
                text: "fallback-ok",
                usage: { inputTokens: 15, outputTokens: 5 },
              };
            },
          }),
        },
      );

    // Default ALLOW_FALLBACK unset -> OpenRouter is NOT called even for agent
    const defaultRes = await buildUpstream()({
      userId: "u1",
      body: {
        role: "agent",
        system: "sys",
        messages: [{ role: "user", content: "hi" }],
      },
    });
    expect(defaultRes.status).toBe(502);
    expect(openRouterCalls).toBe(0);

    // ALLOW_FALLBACK=true -> reader STILL never falls back
    const readerRes = await buildUpstream("true")({
      userId: "u1",
      body: {
        role: "reader",
        system: "sys",
        messages: [{ role: "user", content: "hi" }],
      },
    });
    expect(readerRes.status).toBe(502);
    expect(openRouterCalls).toBe(0);

    // ALLOW_FALLBACK=true -> agent DOES fall back and marks provenance fellBack: true
    const agentRes = await buildUpstream("true")({
      userId: "u1",
      body: {
        role: "agent",
        system: "sys",
        messages: [{ role: "user", content: "hi" }],
      },
    });
    expect(agentRes.status).toBe(200);
    expect(openRouterCalls).toBe(1);
    expect((agentRes.body as { provenance?: unknown }).provenance).toMatchObject({
      role: "agent",
      provider: "openrouter",
      model: "fallback/model",
      escalated: true,
      fellBack: true,
    });
  });

  it("SLICE-15-1B-03: separate smaller daily escalation quota blocks escalation calls with 429 before upstream", async () => {
    const store = createMemoryQuotaStore(15, 15);
    let upstreamCalled = false;

    const blockedRes = await handleLlm(
      {
        method: "POST",
        headers: { authorization: "Bearer live-jwt" },
        body: {
          role: "agent",
          system: "sys",
          messages: [{ role: "user", content: "hi" }],
          cascadeTier: "escalation",
        },
      },
      {
        verifyToken: okVerifier,
        quota: createQuotaChecker(store, {
          limit: 60,
          escalationLimit: 15,
          now: fixedNow,
        }),
        upstream: async () => {
          upstreamCalled = true;
          return { status: 200, body: { text: "ok" } };
        },
        log: () => {},
        now: fixedNow,
      },
    );

    expect(blockedRes).toEqual({
      status: 429,
      body: { error: "quota_exceeded" },
    });
    expect(upstreamCalled).toBe(false);

    // Primary calls still allowed when escalation quota is full (15/60 total)
    const primaryRes = await handleLlm(
      {
        method: "POST",
        headers: { authorization: "Bearer live-jwt" },
        body: {
          role: "agent",
          system: "sys",
          messages: [{ role: "user", content: "hi" }],
          cascadeTier: "primary",
        },
      },
      {
        verifyToken: okVerifier,
        quota: createQuotaChecker(store, {
          limit: 60,
          escalationLimit: 15,
          now: fixedNow,
        }),
        upstream: async () => ({
          status: 200,
          body: {
            text: "ok",
            provenance: {
              role: "agent",
              provider: "ilmu",
              model: "ilmu-glm-5.3-flash",
              escalated: false,
              fellBack: false,
              inputTokens: 10,
              outputTokens: 5,
            },
          },
        }),
        log: () => {},
        now: fixedNow,
      },
    );
    expect(primaryRes.status).toBe(200);
    expect(store.counts.get("quota:user_live:2026-11-30")).toBe(16);
    expect(store.counts.get("quota:escalation:user_live:2026-11-30")).toBe(15);
  });

  it("SLICE-15-1B-04: unverified capability flags in upstream fail with clear error instead of silent skip", async () => {
    const upstream = createLlmUpstream(
      {
        ILMU_API_KEY: "ilmu-secret",
        ILMU_API_URL: "https://api.ilmu.ai/v1",
      },
      undefined,
      {
        // Use unverified default MODEL_CAPABILITIES (all false)
        createIlmuModelProvider: ({ model }) =>
          createMockProvider({
            name: `ilmu:${model}`,
            capabilities: {
              image: false,
              jsonMode: false,
              toolCalling: false,
              temperature: false,
            },
            responses: [{ text: "{}" }],
          }),
      },
    );

    const res = await upstream({
      userId: "u1",
      body: {
        role: "reader",
        system: "sys",
        messages: [
          {
            role: "user",
            content: [{ type: "image_url", imageUrl: "data:image/png;base64,AA" }],
          },
        ],
      },
    });
    expect(res.status).toBe(501);
    expect(res.body).toEqual({ error: "capability_not_verified" });
  });
});
