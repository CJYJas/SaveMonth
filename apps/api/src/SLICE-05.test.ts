import { describe, expect, it } from "vitest";
import { handleLlm, type LlmLogEntry } from "./llm";
import { createQuotaChecker, type QuotaStore } from "./middleware/quota";
import type { TokenVerifier } from "./middleware/verifyToken";

function createMemoryQuotaStore(initialCount = 0): QuotaStore & {
  counts: Map<string, number>;
  ttls: Map<string, number>;
} {
  const counts = new Map<string, number>();
  const ttls = new Map<string, number>();
  if (initialCount > 0) {
    counts.set("quota:user_verified:2026-11-30", initialCount);
  }
  return {
    counts,
    ttls,
    async get(key) {
      return counts.get(key) ?? 0;
    },
    async incrementWithTtl(key, ttlSeconds) {
      const next = (counts.get(key) ?? 0) + 1;
      counts.set(key, next);
      ttls.set(key, ttlSeconds);
      return next;
    },
  };
}

const okVerifier: TokenVerifier = async (token) =>
  token === "valid-token"
    ? { ok: true, userId: "user_verified" }
    : { ok: false, status: 401, error: "unauthorized" };

const fixedNow = () => new Date("2026-11-30T10:00:00.000Z");

describe("SLICE-05 proxy protection", () => {
  it("SLICE-05: unauthenticated call returns 401 and does not touch quota or upstream", async () => {
    const store = createMemoryQuotaStore();
    const logs: LlmLogEntry[] = [];
    let upstreamCalled = false;

    const missingAuth = await handleLlm(
      { method: "POST", headers: {}, body: { role: "reader" } },
      {
        verifyToken: okVerifier,
        quota: createQuotaChecker(store, { limit: 60, now: fixedNow }),
        upstream: async () => {
          upstreamCalled = true;
          return { status: 200, body: { ok: true } };
        },
        log: (entry) => logs.push(entry),
        now: fixedNow,
      },
    );

    expect(missingAuth).toEqual({
      status: 401,
      body: { error: "unauthorized" },
    });
    expect(upstreamCalled).toBe(false);
    expect(store.counts.size).toBe(0);
    expect(logs).toEqual([
      {
        userId: "anonymous",
        timestamp: "2026-11-30T10:00:00.000Z",
        role: "reader",
        status: 401,
      },
    ]);

    const badToken = await handleLlm(
      {
        method: "POST",
        headers: { authorization: "Bearer bad-token" },
        body: { role: "agent" },
      },
      {
        verifyToken: okVerifier,
        quota: createQuotaChecker(store, { limit: 60, now: fixedNow }),
        log: (entry) => logs.push(entry),
        now: fixedNow,
      },
    );
    expect(badToken).toEqual({ status: 401, body: { error: "unauthorized" } });
  });

  it("SLICE-05: over-quota call returns 429 and does not call upstream or increment", async () => {
    const store = createMemoryQuotaStore(60);
    const logs: LlmLogEntry[] = [];
    let upstreamCalled = false;

    const res = await handleLlm(
      {
        method: "POST",
        headers: { authorization: "Bearer valid-token" },
        body: { role: "agent" },
      },
      {
        verifyToken: okVerifier,
        quota: createQuotaChecker(store, { limit: 60, now: fixedNow }),
        upstream: async () => {
          upstreamCalled = true;
          return { status: 200, body: { ok: true } };
        },
        log: (entry) => logs.push(entry),
        now: fixedNow,
      },
    );

    expect(res).toEqual({ status: 429, body: { error: "quota_exceeded" } });
    expect(upstreamCalled).toBe(false);
    expect(store.counts.get("quota:user_verified:2026-11-30")).toBe(60);
    expect(logs[0]?.status).toBe(429);
  });

  it("SLICE-05: spoofed userId in body is ignored; verified token userId is used everywhere", async () => {
    const store = createMemoryQuotaStore(0);
    const logs: LlmLogEntry[] = [];
    let seenUserId = "";

    const res = await handleLlm(
      {
        method: "POST",
        headers: { authorization: "Bearer valid-token" },
        body: {
          userId: "attacker_spoofed_id",
          user_id: "attacker_spoofed_id_2",
          role: "reader",
          prompt: "secret user salary RM4000",
        },
      },
      {
        verifyToken: okVerifier,
        quota: createQuotaChecker(store, { limit: 60, now: fixedNow }),
        upstream: async ({ userId }) => {
          seenUserId = userId;
          return { status: 200, body: { reply: "sensitive model output" } };
        },
        log: (entry) => logs.push(entry),
        now: fixedNow,
      },
    );

    expect(res.status).toBe(200);
    expect(seenUserId).toBe("user_verified");
    expect(store.counts.get("quota:user_verified:2026-11-30")).toBe(1);
    expect(store.counts.has("quota:attacker_spoofed_id:2026-11-30")).toBe(
      false,
    );
    expect(store.ttls.get("quota:user_verified:2026-11-30")).toBe(86400);

    // Logs contain metadata only — no request or response bodies.
    expect(logs).toEqual([
      {
        userId: "user_verified",
        timestamp: "2026-11-30T10:00:00.000Z",
        role: "reader",
        status: 200,
      },
    ]);
    const serializedLog = JSON.stringify(logs);
    expect(serializedLog).not.toContain("secret user salary");
    expect(serializedLog).not.toContain("sensitive model output");
    expect(serializedLog).not.toContain("attacker_spoofed");
  });

  it("SLICE-05: default upstream returns 501 provider_not_configured and does not increment quota", async () => {
    const store = createMemoryQuotaStore(5);
    const res = await handleLlm(
      {
        method: "POST",
        headers: { authorization: "Bearer valid-token" },
        body: { role: "reader" },
      },
      {
        verifyToken: okVerifier,
        quota: createQuotaChecker(store, { limit: 60, now: fixedNow }),
        log: () => {},
        now: fixedNow,
      },
    );

    expect(res).toEqual({
      status: 501,
      body: { error: "provider_not_configured" },
    });
    expect(store.counts.get("quota:user_verified:2026-11-30")).toBe(5);
  });

  it("SLICE-05: Redis failure returns 503 for live AI without calling upstream", async () => {
    let upstreamCalled = false;
    const failingStore: QuotaStore = {
      async get() {
        throw new Error("Upstash timeout");
      },
      async incrementWithTtl() {
        throw new Error("Upstash timeout");
      },
    };

    const res = await handleLlm(
      {
        method: "POST",
        headers: { authorization: "Bearer valid-token" },
        body: { role: "constraints" },
      },
      {
        verifyToken: okVerifier,
        quota: createQuotaChecker(failingStore, { limit: 60, now: fixedNow }),
        upstream: async () => {
          upstreamCalled = true;
          return { status: 200, body: { ok: true } };
        },
        log: () => {},
        now: fixedNow,
      },
    );

    expect(res).toEqual({
      status: 503,
      body: { error: "quota_unavailable" },
    });
    expect(upstreamCalled).toBe(false);
  });

  it("SLICE-05: deployed handleLlm path ignores DEV_BYPASS_AUTH / VITE_DEV_BYPASS_AUTH and rejects dev-bypass tokens with 401", async () => {
    const prevDev = process.env.DEV_BYPASS_AUTH;
    const prevVite = process.env.VITE_DEV_BYPASS_AUTH;
    process.env.DEV_BYPASS_AUTH = "true";
    process.env.VITE_DEV_BYPASS_AUTH = "true";
    try {
      const res = await handleLlm({
        method: "POST",
        headers: { authorization: "Bearer dev-bypass" },
        body: { role: "agent" },
      });
      expect(res).toEqual({ status: 401, body: { error: "unauthorized" } });
    } finally {
      if (prevDev === undefined) delete process.env.DEV_BYPASS_AUTH;
      else process.env.DEV_BYPASS_AUTH = prevDev;
      if (prevVite === undefined) delete process.env.VITE_DEV_BYPASS_AUTH;
      else process.env.VITE_DEV_BYPASS_AUTH = prevVite;
    }
  });
});
