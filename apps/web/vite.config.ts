import path from "node:path";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import type {
  LlmHandlerDeps,
  QuotaChecker,
  QuotaStore,
  TokenVerifier,
} from "@safemonth/api";
import { defineConfig, loadEnv, type Plugin } from "vite";
import { createLlmDevMiddleware, type HandleLlmFn } from "./viteLlmMiddleware.ts";

const SERVER_ENV_KEYS = [
  "ILMU_API_KEY",
  "ILMU_API_URL",
  "OPENROUTER_API_KEY",
  "OPENROUTER_MODEL",
  "OPENROUTER_FALLBACK_MODEL",
  "ALLOW_FALLBACK",
  "CLERK_SECRET_KEY",
  "UPSTASH_REDIS_REST_URL",
  "UPSTASH_REDIS_REST_TOKEN",
  "DAILY_CALL_QUOTA",
  "DAILY_ESCALATION_QUOTA",
  "DEV_BYPASS_AUTH",
] as const;

function createInMemoryDevQuotaStore(): QuotaStore {
  const counts = new Map<string, number>();
  return {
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

function localLlmProxyPlugin(repoRoot: string, mode: string): Plugin {
  return {
    name: "safemonth-local-llm-proxy",
    configureServer(server) {
      // Load root .env into Node process.env only (never exposed to browser bundle).
      const loaded = loadEnv(mode, repoRoot, "");
      for (const [key, value] of Object.entries(loaded)) {
        if (process.env[key] === undefined) {
          process.env[key] = value;
        }
      }
      for (const key of SERVER_ENV_KEYS) {
        const val = loaded[key];
        if (val !== undefined && val !== "" && !process.env[key]) {
          process.env[key] = val;
        }
      }

      const devQuotaStore = createInMemoryDevQuotaStore();
      const isProductionEnv = () =>
        mode === "production" ||
        process.env.NODE_ENV === "production" ||
        Boolean(process.env.VERCEL);
      const isDevBypassActive = () =>
        !isProductionEnv() && process.env.DEV_BYPASS_AUTH === "true";

      type ApiModule = {
        handleLlm: HandleLlmFn;
        createClerkVerifier: (secretKey?: string) => TokenVerifier;
        createQuotaChecker: (store?: QuotaStore) => QuotaChecker;
      };

      const loadApi = async (): Promise<ApiModule> =>
        (await server.ssrLoadModule("@safemonth/api")) as ApiModule;

      const llmMiddleware = createLlmDevMiddleware({
        loadHandleLlm: async () => (await loadApi()).handleLlm,
        isDevBypassActive,
        getDeps: async (): Promise<LlmHandlerDeps | undefined> => {
          if (!isDevBypassActive()) return undefined;
          const api = await loadApi();
          const clerkVerifier = api.createClerkVerifier(
            process.env.CLERK_SECRET_KEY,
          );
          const hasUpstash =
            Boolean(process.env.UPSTASH_REDIS_REST_URL?.trim()) &&
            Boolean(process.env.UPSTASH_REDIS_REST_TOKEN?.trim());

          const deps: LlmHandlerDeps = {
            verifyToken: async (token: string) => {
              if (token === "dev-bypass") {
                return { ok: true, userId: "dev_local_user" };
              }
              return clerkVerifier(token);
            },
          };
          if (!hasUpstash) {
            deps.quota = api.createQuotaChecker(devQuotaStore);
          }
          return deps;
        },
      });
      server.middlewares.use("/api/llm", (req, res, next) => {
        void llmMiddleware(req, res, next);
      });
    },
  };
}

export default defineConfig((configEnv) => {
  const repoRoot = path.resolve(import.meta.dirname, "../..");
  return {
    envDir: repoRoot,
    plugins: [
      react(),
      tailwindcss(),
      localLlmProxyPlugin(repoRoot, configEnv.mode),
    ],
  };
});
