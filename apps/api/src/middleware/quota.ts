import { Redis } from "@upstash/redis";

const DAILY_TTL_SECONDS = 86_400;
const DEFAULT_DAILY_LIMIT = 60;

export interface QuotaStore {
  get(key: string): Promise<number>;
  incrementWithTtl(key: string, ttlSeconds: number): Promise<number>;
}

export type QuotaCheckResult =
  | { ok: true; remaining: number }
  | { ok: false; status: 429; error: "quota_exceeded" }
  | { ok: false; status: 503; error: "quota_unavailable" };

export interface QuotaChecker {
  check(userId: string): Promise<QuotaCheckResult>;
  increment(userId: string): Promise<void>;
}

function parseDailyLimit(raw: string | undefined): number {
  if (!raw) return DEFAULT_DAILY_LIMIT;
  const parsed = Number.parseInt(raw, 10);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : DEFAULT_DAILY_LIMIT;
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
 * Daily per-user quota enforcer (default 60 calls/day, 24h TTL).
 * Read failures return 503 so live AI fails closed without leaking data.
 */
export function createQuotaChecker(
  store: QuotaStore = createUpstashQuotaStore(),
  options: { limit?: number; now?: () => Date } = {},
): QuotaChecker {
  const limit = options.limit ?? parseDailyLimit(process.env.DAILY_CALL_QUOTA);
  const now = options.now ?? (() => new Date());

  function keyFor(userId: string): string {
    const day = now().toISOString().slice(0, 10);
    return `quota:${userId}:${day}`;
  }

  return {
    async check(userId: string): Promise<QuotaCheckResult> {
      try {
        const count = await store.get(keyFor(userId));
        if (count >= limit) {
          return { ok: false, status: 429, error: "quota_exceeded" };
        }
        return { ok: true, remaining: limit - count };
      } catch {
        return { ok: false, status: 503, error: "quota_unavailable" };
      }
    },

    async increment(userId: string): Promise<void> {
      try {
        await store.incrementWithTtl(keyFor(userId), DAILY_TTL_SECONDS);
      } catch {
        // Post-upstream increment failure should not crash an already-completed 2xx response.
      }
    },
  };
}
