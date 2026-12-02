import { describe, expect, it } from "vitest";
import { READER_TEXT_PRIMARY_MODEL, ROLE_MODEL_CONFIG } from "@safemonth/ai";
import { handleLlm } from "./llm";
import { createQuotaChecker, type QuotaStore } from "./middleware/quota";
import type { TokenVerifier } from "./middleware/verifyToken";
import { createLlmUpstream } from "./upstream";

const memoryStore: QuotaStore = {
  async get() {
    return 0;
  },
  async incrementWithTtl() {
    return 1;
  },
};

const okVerifier: TokenVerifier = async (token) =>
  token === "live-jwt"
    ? { ok: true, userId: "user_live" }
    : { ok: false, status: 401, error: "unauthorized" };

describe("Reader text vs vision model routing", () => {
  it("routes text-only reader requests to ilmu-glm-5.3-flash and screenshot reader requests to ilmu-vision-v1.3", async () => {
    const requestedModels: string[] = [];

    const upstream = createLlmUpstream(
      {
        ILMU_API_KEY: "ilmu-secret",
        ILMU_API_URL: "https://api.ilmu.ai/v1",
      },
      undefined,
      {
        createIlmuModelProvider: ({ model, capabilities }) => ({
          name: `ilmu:${model}`,
          providerId: "ilmu",
          model,
          capabilities,
          async complete() {
            requestedModels.push(model);
            return {
              text: '{"plans":[]}',
              usage: { inputTokens: 10, outputTokens: 10 },
            };
          },
        }),
      },
    );

    const quota = createQuotaChecker(memoryStore, {
      limit: 60,
      escalationLimit: 15,
      now: () => new Date("2026-12-02T10:00:00.000Z"),
    });

    // 1. Text-only reader request -> ilmu-glm-5.3-flash
    const textRes = await handleLlm(
      {
        method: "POST",
        headers: { authorization: "Bearer live-jwt" },
        body: {
          role: "reader",
          system: "Extract plan fields.",
          messages: [
            {
              role: "user",
              content: "4000 ringgit laptop with monthly instalments for 1 year",
            },
          ],
        },
      },
      { verifyToken: okVerifier, quota, upstream },
    );
    expect(textRes.status).toBe(200);
    expect(requestedModels[0]).toBe(READER_TEXT_PRIMARY_MODEL);
    expect(requestedModels[0]).toBe("ilmu-glm-5.3-flash");

    // 2. Reader request with an image_url attachment -> ilmu-vision-v1.3
    const imageRes = await handleLlm(
      {
        method: "POST",
        headers: { authorization: "Bearer live-jwt" },
        body: {
          role: "reader",
          system: "Extract plan fields.",
          messages: [
            {
              role: "user",
              content: [
                { type: "text", text: "Read this BNPL screenshot" },
                {
                  type: "image_url",
                  imageUrl: "data:image/png;base64,AAAA",
                },
              ],
            },
          ],
        },
      },
      { verifyToken: okVerifier, quota, upstream },
    );
    expect(imageRes.status).toBe(200);
    expect(requestedModels[1]).toBe(ROLE_MODEL_CONFIG.reader.primary);
    expect(requestedModels[1]).toBe("ilmu-vision-v1.3");

    // 3. Non-reader role stays on its primary model
    const constraintsRes = await handleLlm(
      {
        method: "POST",
        headers: { authorization: "Bearer live-jwt" },
        body: {
          role: "constraints",
          system: "Extract user constraints.",
          messages: [{ role: "user", content: "I cannot pay above RM500 per month." }],
        },
      },
      { verifyToken: okVerifier, quota, upstream },
    );
    expect(constraintsRes.status).toBe(200);
    expect(requestedModels[2]).toBe(ROLE_MODEL_CONFIG.constraints.primary);
  });
});
