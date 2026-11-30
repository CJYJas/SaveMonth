import { PassThrough } from "node:stream";
import { describe, expect, it } from "vitest";
import { createQuotaChecker, handleLlm, type QuotaStore } from "@safemonth/api";
import { createLlmDevMiddleware } from "./viteLlmMiddleware";

function createMemoryStore(initial = 0): QuotaStore & {
  counts: Map<string, number>;
} {
  const counts = new Map<string, number>();
  if (initial > 0) counts.set("quota:user_dev:2026-11-30", initial);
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

function runMiddleware(
  mw: ReturnType<typeof createLlmDevMiddleware>,
  opts: {
    url: string;
    method: string;
    headers?: Record<string, string>;
    rawBody?: string;
  },
): Promise<{ nextCalled: boolean; status: number; body: unknown }> {
  return new Promise((resolve) => {
    const req = new PassThrough() as PassThrough & {
      url?: string;
      method?: string;
      headers: Record<string, string>;
    };
    req.url = opts.url;
    req.method = opts.method;
    req.headers = opts.headers ?? {};

    let status = 200;
    let bodyText = "";
    const res = {
      get statusCode() {
        return status;
      },
      set statusCode(code: number) {
        status = code;
      },
      setHeader() {},
      end(chunk?: string) {
        if (chunk) bodyText += chunk;
        resolve({
          nextCalled: false,
          status,
          body: bodyText ? (JSON.parse(bodyText) as unknown) : null,
        });
      },
    };

    void mw(req, res, () =>
      resolve({ nextCalled: true, status, body: null }),
    );
    if (opts.rawBody) req.write(opts.rawBody);
    req.end();
  });
}

describe("SLICE-15A Vite dev middleware", () => {
  it("SLICE-15A: enforces real handleLlm checks on POST /api/llm with no auth bypass", async () => {
    const store = createMemoryStore(0);
    const fixedNow = () => new Date("2026-11-30T15:00:00.000Z");

    const mw = createLlmDevMiddleware({
      loadHandleLlm: async () => handleLlm,
      deps: {
        verifyToken: async (tok) =>
          tok === "dev-valid"
            ? { ok: true, userId: "user_dev" }
            : { ok: false, status: 401, error: "unauthorized" },
        quota: createQuotaChecker(store, { limit: 60, now: fixedNow }),
        log: () => {},
        now: fixedNow,
      },
    });

    const unauth = await runMiddleware(mw, {
      url: "/",
      method: "POST",
      rawBody: JSON.stringify({ role: "reader" }),
    });
    expect(unauth).toEqual({
      nextCalled: false,
      status: 401,
      body: { error: "unauthorized" },
    });

    const unconfigured = await runMiddleware(mw, {
      url: "/",
      method: "POST",
      headers: { authorization: "Bearer dev-valid" },
      rawBody: JSON.stringify({ role: "reader", system: "s", messages: [] }),
    });
    expect(unconfigured).toEqual({
      nextCalled: false,
      status: 501,
      body: { error: "provider_not_configured" },
    });
    expect(store.counts.size).toBe(0);
  });
});
