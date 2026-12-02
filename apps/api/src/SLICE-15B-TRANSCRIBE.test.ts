import { describe, expect, it } from "vitest";
import { transcribeAudioViaProxy } from "@safemonth/ai";
import { handleLlm, type LlmLogEntry } from "./llm";
import { createQuotaChecker, type QuotaStore } from "./middleware/quota";
import type { TokenVerifier } from "./middleware/verifyToken";
import { createLlmUpstream } from "./upstream";

function createMemoryQuotaStore(initial = 0): QuotaStore & {
  counts: Map<string, number>;
} {
  const counts = new Map<string, number>();
  if (initial > 0) counts.set("quota:user_voice:2026-11-30", initial);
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
  token === "voice-jwt"
    ? { ok: true, userId: "user_voice" }
    : { ok: false, status: 401, error: "unauthorized" };

const fixedNow = () => new Date("2026-11-30T16:00:00.000Z");

describe("SLICE-15b transcribe proxy plumbing (ilmu-asr-v4.2)", () => {
  it("VOICE-03: handles POST /api/llm role='transcribe' via ILMU ASR, enforces auth/quota, logs metadata only, and never falls back", async () => {
    const store = createMemoryQuotaStore(0);
    const logs: LlmLogEntry[] = [];
    let asrModelSeen = "";

    const upstream = createLlmUpstream(
      {
        ILMU_API_KEY: "ilmu-secret-key",
        ILMU_API_URL: "https://api.ilmu.ai/v1",
        ALLOW_FALLBACK: "true",
        OPENROUTER_API_KEY: "or-secret",
        OPENROUTER_MODEL: "openrouter/free",
      },
      undefined,
      {
        transcribeAudio: async (req) => {
          asrModelSeen = req.model;
          return {
            text: "Boleh saya beli laptop RM3,000 bulan Mac?",
            usage: { inputTokens: 0, outputTokens: 0, audioSeconds: 3.1 },
            provenance: {
              role: "transcribe",
              provider: "ilmu",
              model: req.model,
              escalated: false,
              fellBack: false,
              inputTokens: 0,
              outputTokens: 0,
              audioSeconds: 3.1,
            },
          };
        },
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
          quota: createQuotaChecker(store, { limit: 60, now: fixedNow }),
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

    const result = await transcribeAudioViaProxy(
      { getToken: async () => "voice-jwt", fetchImpl: browserFetch },
      {
        audioBase64: Buffer.from("RIFF_FAKE_WAV").toString("base64"),
        mimeType: "audio/wav",
        filename: "clip.wav",
        language: "ms",
      },
    );

    expect(asrModelSeen).toBe("ilmu-asr-v4.2");
    expect(result.text).toBe("Boleh saya beli laptop RM3,000 bulan Mac?");
    expect(result.provenance).toMatchObject({
      role: "transcribe",
      provider: "ilmu",
      model: "ilmu-asr-v4.2",
      fellBack: false,
      audioSeconds: 3.1,
    });
    expect(store.counts.get("quota:user_voice:2026-11-30")).toBe(1);
    expect(logs[0]?.role).toBe("transcribe");
    const logSerialized = JSON.stringify(logs);
    expect(logSerialized).not.toContain("RIFF_FAKE_WAV");
    expect(logSerialized).not.toContain("Boleh saya beli");
    expect(logSerialized).not.toContain("ilmu-secret-key");

    // Failing ILMU ASR never falls back to OpenRouter even with ALLOW_FALLBACK=true
    let openRouterCalled = false;
    const failingUpstream = createLlmUpstream(
      {
        ILMU_API_KEY: "ilmu-secret-key",
        ILMU_API_URL: "https://api.ilmu.ai/v1",
        ALLOW_FALLBACK: "true",
        OPENROUTER_API_KEY: "or-secret",
        OPENROUTER_MODEL: "openrouter/free",
      },
      undefined,
      {
        transcribeAudio: async () => {
          throw new Error("ilmu_http_502");
        },
        createOpenRouterModelProvider: () => ({
          name: "openrouter",
          capabilities: {
            image: false,
            jsonMode: true,
            toolCalling: true,
            temperature: true,
          },
          async complete() {
            openRouterCalled = true;
            return { text: "should never happen" };
          },
        }),
      },
    );

    const errRes = await failingUpstream({
      userId: "user_voice",
      body: {
        role: "transcribe",
        audioBase64: Buffer.from("WAV").toString("base64"),
      },
    });
    expect(errRes.status).toBe(502);
    expect(openRouterCalled).toBe(false);
  });
});
