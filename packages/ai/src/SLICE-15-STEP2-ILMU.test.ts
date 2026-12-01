import { describe, expect, it } from "vitest";
import * as aiBrowserIndex from "./index";
import * as aiServerIndex from "./server";
import { completeWithCascade } from "./provider";

describe("SLICE-15 Step 2: ILMU adapter (chat, vision, ASR)", () => {
  it("SLICE-15-2-01: exports ILMU provider only from @safemonth/ai/server and validates config", async () => {
    expect("createIlmuProvider" in aiBrowserIndex).toBe(false);
    expect("transcribeWithIlmu" in aiBrowserIndex).toBe(false);
    expect(typeof aiServerIndex.createIlmuProvider).toBe("function");

    const missingKey = aiServerIndex.createIlmuProvider({
      apiKey: "",
      baseUrl: "https://api.ilmu.ai/v1",
      model: "ilmu-glm-5.3-flash",
      capabilities: {
        image: false,
        jsonMode: true,
        toolCalling: false,
        temperature: true,
      },
    });

    await expect(
      missingKey.complete({
        role: "agent",
        system: "sys",
        messages: [{ role: "user", content: "hi" }],
      }),
    ).rejects.toThrow("not_configured");
  });

  it("SLICE-15-2-02: sends OpenAI chat/vision payload with Bearer auth, parses usage/reasoningTokens, retries once on 5xx", async () => {
    let calls = 0;
    let seenUrl = "";
    let seenAuth = "";
    let seenBody: Record<string, unknown> = {};

    const provider = aiServerIndex.createIlmuProvider({
      apiKey: "ilmu-top-secret-key",
      baseUrl: "https://api.ilmu.ai/v1/",
      model: "ilmu-vision-v1.3",
      capabilities: {
        image: true,
        jsonMode: true,
        toolCalling: false,
        temperature: true,
      },
      maxRetries: 1,
      fetchImpl: async (url, init) => {
        calls += 1;
        seenUrl = String(url);
        const headers = init?.headers as Record<string, string>;
        seenAuth = headers.Authorization ?? "";
        seenBody = JSON.parse(String(init?.body)) as Record<string, unknown>;

        if (calls === 1) {
          return new Response("bad gateway", { status: 502 });
        }

        return new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: '{"plans":[]}',
                },
              },
            ],
            usage: {
              prompt_tokens: 120,
              completion_tokens: 45,
              total_tokens: 165,
              completion_tokens_details: { reasoning_tokens: 9 },
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      },
    });

    const res = await provider.complete({
      role: "reader",
      system: "Read plan",
      messages: [
        {
          role: "user",
          content: [
            { type: "text", text: "Extract" },
            { type: "image_url", imageUrl: "data:image/png;base64,AA==" },
          ],
        },
      ],
      jsonSchema: { type: "object" },
      temperature: 0.7,
    });

    expect(calls).toBe(2);
    expect(seenUrl).toBe("https://api.ilmu.ai/v1/chat/completions");
    expect(seenAuth).toBe("Bearer ilmu-top-secret-key");
    expect(seenBody.model).toBe("ilmu-vision-v1.3");
    expect(seenBody.temperature).toBe(0.7);
    expect(seenBody.response_format).toBeDefined();
    expect(res).toEqual({
      text: '{"plans":[]}',
      usage: {
        inputTokens: 120,
        outputTokens: 45,
        reasoningTokens: 9,
      },
    });
  });

  it("SLICE-15-2-03: auth errors fail without retry and errors never leak apiKey", async () => {
    let calls = 0;
    const provider = aiServerIndex.createIlmuProvider({
      apiKey: "ilmu-secret-999",
      baseUrl: "https://api.ilmu.ai/v1",
      model: "ilmu-glm-5.3-flash",
      capabilities: {
        image: false,
        jsonMode: true,
        toolCalling: false,
        temperature: true,
      },
      fetchImpl: async () => {
        calls += 1;
        return new Response("invalid api key ilmu-secret-999", { status: 401 });
      },
    });

    let caught: unknown;
    try {
      await provider.complete({
        role: "agent",
        system: "sys",
        messages: [{ role: "user", content: "hi" }],
      });
    } catch (err) {
      caught = err;
    }

    expect(calls).toBe(1);
    expect(caught).toBeInstanceOf(Error);
    expect((caught as Error).message).toContain("ilmu_auth_error");
    expect((caught as Error).message).not.toContain("ilmu-secret-999");
  });

  it("SLICE-15-2-04: timeouts throw ilmu_timeout and respect maxRetries", async () => {
    let calls = 0;
    const provider = aiServerIndex.createIlmuProvider({
      apiKey: "ilmu-secret",
      baseUrl: "https://api.ilmu.ai/v1",
      model: "ilmu-glm-5.3-flash",
      capabilities: {
        image: false,
        jsonMode: true,
        toolCalling: false,
        temperature: true,
      },
      timeoutMs: 10,
      maxRetries: 0,
      fetchImpl: (_url, init) => {
        calls += 1;
        return new Promise((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => {
            const err = new Error("Aborted");
            err.name = "AbortError";
            reject(err);
          });
        });
      },
    });

    await expect(
      provider.complete({
        role: "agent",
        system: "sys",
        messages: [{ role: "user", content: "hi" }],
      }),
    ).rejects.toThrow("ilmu_timeout");
    expect(calls).toBe(1);

    await expect(
      completeWithCascade(
        {
          role: "agent",
          system: "sys",
          messages: [{ role: "user", content: "hi" }],
        },
        {
          reader: { primary: provider },
          agent: { primary: provider },
          constraints: { primary: provider },
          fees: { primary: provider },
          drafter: { primary: provider },
        },
      ),
    ).rejects.toThrow("ilmu_timeout");
    // Direct call did 1 attempt (maxRetries: 0); cascade retried primary once (+2 = 3 total)
    expect(calls).toBe(3);
  });

  it("SLICE-15-2-05: ASR transcribes via multipart/form-data to /audio/transcriptions, maps usage.seconds, and checks size limit", async () => {
    let seenUrl = "";
    let seenAuth = "";
    let seenModel = "";
    let seenFileName = "";

    const res = await aiServerIndex.transcribeWithIlmu({
      apiKey: "ilmu-asr-secret",
      baseUrl: "https://api.ilmu.ai/v1",
      model: "ilmu-asr-v4.2",
      audio: new Uint8Array([1, 2, 3, 4]),
      filename: "voice.wav",
      mimeType: "audio/wav",
      fetchImpl: async (url, init) => {
        seenUrl = String(url);
        const headers = init?.headers as Record<string, string>;
        seenAuth = headers.Authorization ?? "";
        const form = init?.body as FormData;
        seenModel = String(form.get("model") ?? "");
        const fileVal = form.get("file");
        seenFileName = fileVal instanceof File ? fileVal.name : "blob";
        return new Response(
          JSON.stringify({
            text: "Boleh saya beli laptop RM3000?",
            usage: { type: "duration", seconds: 4.2 },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      },
    });

    expect(seenUrl).toBe("https://api.ilmu.ai/v1/audio/transcriptions");
    expect(seenAuth).toBe("Bearer ilmu-asr-secret");
    expect(seenModel).toBe("ilmu-asr-v4.2");
    expect(seenFileName).toBe("voice.wav");
    expect(res).toEqual({
      text: "Boleh saya beli laptop RM3000?",
      usage: {
        inputTokens: 0,
        outputTokens: 0,
        audioSeconds: 4.2,
      },
      provenance: {
        role: "transcribe",
        provider: "ilmu",
        model: "ilmu-asr-v4.2",
        escalated: false,
        fellBack: false,
        inputTokens: 0,
        outputTokens: 0,
        audioSeconds: 4.2,
      },
    });

    // Reject oversized audio before fetch
    let fetchedLarge = false;
    await expect(
      aiServerIndex.transcribeWithIlmu({
        apiKey: "ilmu-asr-secret",
        baseUrl: "https://api.ilmu.ai/v1",
        model: "ilmu-asr-v4.2",
        audio: new Uint8Array(100),
        maxBytes: 32,
        fetchImpl: async () => {
          fetchedLarge = true;
          return new Response("{}");
        },
      }),
    ).rejects.toThrow("ilmu_audio_too_large");
    expect(fetchedLarge).toBe(false);
  });
});
