import { PassThrough } from "node:stream";
import { describe, expect, it } from "vitest";
import llmEntry, { invokeLlmNodeHandler } from "./llmNode";
import { createQuotaChecker, type QuotaStore } from "./middleware/quota";
import type { TokenVerifier } from "./middleware/verifyToken";
import type { LlmLogEntry } from "./llm";

function createMemoryQuotaStore(initial = 0): QuotaStore & {
  counts: Map<string, number>;
} {
  const counts = new Map<string, number>();
  if (initial > 0) {
    counts.set("quota:user_verified:2026-11-30", initial);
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

const verifier: TokenVerifier = async (token) =>
  token === "valid-jwt"
    ? { ok: true, userId: "user_verified" }
    : { ok: false, status: 401, error: "unauthorized" };

const fixedNow = () => new Date("2026-11-30T15:00:00.000Z");

function createMockReqRes(opts: {
  method?: string;
  url?: string;
  headers?: Record<string, string>;
  body?: unknown;
}) {
  const req = new PassThrough() as PassThrough & {
    method?: string;
    url?: string;
    headers: Record<string, string>;
    body?: unknown;
  };
  req.method = opts.method ?? "POST";
  if (opts.url !== undefined) req.url = opts.url;
  req.headers = opts.headers ?? {};
  req.body = opts.body;
  req.end();

  let statusCode = 200;
  let rawBody = "";
  const headers: Record<string, string> = {};
  const res = {
    get statusCode() {
      return statusCode;
    },
    set statusCode(code: number) {
      statusCode = code;
    },
    setHeader(name: string, val: string) {
      headers[name.toLowerCase()] = val;
    },
    end(chunk?: string) {
      if (chunk) rawBody += chunk;
    },
    status(code: number) {
      statusCode = code;
      return {
        json(payload: unknown) {
          rawBody = JSON.stringify(payload);
        },
      };
    },
  };

  return {
    req,
    res,
    readResult: () => ({
      status: statusCode,
      body: rawBody ? (JSON.parse(rawBody) as unknown) : null,
    }),
  };
}

describe("SLICE-15A root api/llm.ts wrapper", () => {
  it("SLICE-15A: exports default Vercel handler and enforces 401/429/501, spoof ignore, and metadata-only logs", async () => {
    expect(typeof llmEntry).toBe("function");

    const store = createMemoryQuotaStore(0);
    const logs: LlmLogEntry[] = [];

    // 1. No token -> 401
    const noTok = createMockReqRes({ body: { role: "reader" } });
    await invokeLlmNodeHandler(noTok.req, noTok.res, {
      verifyToken: verifier,
      quota: createQuotaChecker(store, { limit: 60, now: fixedNow }),
      log: (e) => logs.push(e),
      now: fixedNow,
    });
    expect(noTok.readResult()).toEqual({
      status: 401,
      body: { error: "unauthorized" },
    });

    // 2. Invalid token -> 401
    const badTok = createMockReqRes({
      headers: { authorization: "Bearer bad" },
      body: { role: "reader" },
    });
    await invokeLlmNodeHandler(badTok.req, badTok.res, {
      verifyToken: verifier,
      quota: createQuotaChecker(store, { limit: 60, now: fixedNow }),
      log: (e) => logs.push(e),
      now: fixedNow,
    });
    expect(badTok.readResult()).toEqual({
      status: 401,
      body: { error: "unauthorized" },
    });

    // 3. Unconfigured upstream -> 501 with no quota use
    const unconf = createMockReqRes({
      headers: { authorization: "Bearer valid-jwt" },
      body: { role: "reader", system: "s", messages: [] },
    });
    await invokeLlmNodeHandler(unconf.req, unconf.res, {
      verifyToken: verifier,
      quota: createQuotaChecker(store, { limit: 60, now: fixedNow }),
      log: (e) => logs.push(e),
      now: fixedNow,
    });
    expect(unconf.readResult()).toEqual({
      status: 501,
      body: { error: "provider_not_configured" },
    });
    expect(store.counts.get("quota:user_verified:2026-11-30") ?? 0).toBe(0);

    // 4. Spoofed userId ignored & logger never receives bodies
    let upstreamSeenUser = "";
    const spoofed = createMockReqRes({
      headers: { authorization: "Bearer valid-jwt" },
      body: {
        role: "reader",
        userId: "spoofed_user",
        user_id: "spoofed_user_2",
        messages: [{ role: "user", content: "CONFIDENTIAL_SCREENSHOT_BODY" }],
      },
    });
    await invokeLlmNodeHandler(spoofed.req, spoofed.res, {
      verifyToken: verifier,
      quota: createQuotaChecker(store, { limit: 60, now: fixedNow }),
      upstream: async ({ userId }) => {
        upstreamSeenUser = userId;
        return { status: 200, body: { text: "SECRET_RESPONSE_BODY" } };
      },
      log: (e) => logs.push(e),
      now: fixedNow,
    });
    expect(spoofed.readResult()).toEqual({
      status: 200,
      body: { text: "SECRET_RESPONSE_BODY" },
    });
    expect(upstreamSeenUser).toBe("user_verified");
    expect(store.counts.has("quota:spoofed_user:2026-11-30")).toBe(false);
    expect(store.counts.get("quota:user_verified:2026-11-30")).toBe(1);

    const logText = JSON.stringify(logs);
    expect(logText).not.toContain("CONFIDENTIAL_SCREENSHOT_BODY");
    expect(logText).not.toContain("SECRET_RESPONSE_BODY");
    expect(logText).not.toContain("spoofed_user");

    // 5. Over quota -> 429
    const fullStore = createMemoryQuotaStore(60);
    const over = createMockReqRes({
      headers: { authorization: "Bearer valid-jwt" },
      body: { role: "reader" },
    });
    await invokeLlmNodeHandler(over.req, over.res, {
      verifyToken: verifier,
      quota: createQuotaChecker(fullStore, { limit: 60, now: fixedNow }),
      log: (e) => logs.push(e),
      now: fixedNow,
    });
    expect(over.readResult()).toEqual({
      status: 429,
      body: { error: "quota_exceeded" },
    });
  });

  it("SLICE-15A: bundled api/llm.mjs serves GET ?health=1 as 200 OK and enforces 405/401", async () => {
    const mod = (await import(
      new URL("../../../api/llm.mjs", import.meta.url).href
    )) as { default: typeof llmEntry };
    const bundledLlmEntry = mod.default;
    expect(typeof bundledLlmEntry).toBe("function");

    const health = createMockReqRes({
      method: "GET",
      url: "/api/llm?health=1",
    });
    await bundledLlmEntry(health.req, health.res);
    expect(health.readResult()).toEqual({
      status: 200,
      body: { ok: true, mode: "vercel" },
    });

    const plainGet = createMockReqRes({
      method: "GET",
      url: "/api/llm",
    });
    await bundledLlmEntry(plainGet.req, plainGet.res);
    expect(plainGet.readResult()).toEqual({
      status: 405,
      body: { error: "method_not_allowed" },
    });

    const unauthPost = createMockReqRes({
      method: "POST",
      url: "/api/llm",
      body: { role: "reader" },
    });
    await bundledLlmEntry(unauthPost.req, unauthPost.res);
    expect(unauthPost.readResult()).toEqual({
      status: 401,
      body: { error: "unauthorized" },
    });
  });
});
