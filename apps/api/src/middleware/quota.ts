import { Redis } from "@upstash/redis";
import type { CascadeTier } from "@safemonth/ai";

const DAILY_TTL_SECONDS = 86_400;
const DEFAULT_DAILY_LIMIT = 60;
const DEFAULT_ESCALATION_LIMIT = 15;

export interface QuotaStore {
  get(key: string): Promise<number>;
  incrementWithTtl(key: string, ttlSeconds: number): Promise<number>;
}

export type QuotaCheckResult =
  | { ok: true; remaining: number }
  | { ok: false; status: 429; error: "quota_exceeded" }
  | { ok: false; status: 503; error: "quota_unavailable" };

export interface QuotaChecker {
  check(userId: string, tier?: CascadeTier): Promise<QuotaCheckResult>;
  increment(userId: string, tier?: CascadeTier): Promise<void>;
}

function parsePositiveInt(raw: string | undefined, fallback: number): number {
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

/** Upstash REST Redis store configured from proxy environment variables. */
export function createUpstashQuotaStore(): QuotaStore {
  return {
    async get(key: string): Promise<number> {
      const redis = Redis.fromEnv();
      const val = await redis.get<number>(key);
      return typeof val === "number" && Number.isFinite(val) ? val : 0;
    },
    async incrementWithTtl(key: string, ttlSeconds: number): Promise<number> {
      const redis = Redis.fromEnv();
      const count = await redis.incr(key);
      if (count === 1) {
        await redis.expire(key, ttlSeconds);
      }
      return count;
    },
  };
}

/**
 * Daily per-user quota enforcer (default 60 calls/day total + smaller 15 calls/day escalation limit).
 * Read failures return 503 so live AI fails closed without leaking data.
 */
export function createQuotaChecker(
  store: QuotaStore = createUpstashQuotaStore(),
  options: { limit?: number; escalationLimit?: number; now?: () => Date } = {},
): QuotaChecker {
  const limit =
    options.limit ??
    parsePositiveInt(process.env.DAILY_CALL_QUOTA, DEFAULT_DAILY_LIMIT);
  const escalationLimit =
    options.escalationLimit ??
    parsePositiveInt(
      process.env.DAILY_ESCALATION_QUOTA,
      DEFAULT_ESCALATION_LIMIT,
    );
  const now = options.now ?? (() => new Date());

  function keyFor(userId: string, tier: CascadeTier = "primary"): string {
    const day = now().toISOString().slice(0, 10);
    return tier === "escalation"
      ? `quota:escalation:${userId}:${day}`
      : `quota:${userId}:${day}`;
  }

  return {
    async check(
      userId: string,
      tier: CascadeTier = "primary",
    ): Promise<QuotaCheckResult> {
      try {
        const totalCount = await store.get(keyFor(userId, "primary"));
        if (totalCount >= limit) {
          return { ok: false, status: 429, error: "quota_exceeded" };
        }
        if (tier === "escalation") {
          const escCount = await store.get(keyFor(userId, "escalation"));
          if (escCount >= escalationLimit) {
            return { ok: false, status: 429, error: "quota_exceeded" };
          }
          return {
            ok: true,
            remaining: Math.min(limit - totalCount, escalationLimit - escCount),
          };
        }
        return { ok: true, remaining: limit - totalCount };
      } catch {
        return { ok: false, status: 503, error: "quota_unavailable" };
      }
    },

    async increment(
      userId: string,
      tier: CascadeTier = "primary",
    ): Promise<void> {
      try {
        await store.incrementWithTtl(
          keyFor(userId, "primary"),
          DAILY_TTL_SECONDS,
        );
        if (tier === "escalation") {
          await store.incrementWithTtl(
            keyFor(userId, "escalation"),
            DAILY_TTL_SECONDS,
          );
        }
      } catch {
        // Post-upstream increment failure should not crash an already-completed 2xx response.
      }
    },
  };
}
