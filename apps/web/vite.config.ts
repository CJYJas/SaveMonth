import path from "node:path";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv, type Plugin } from "vite";
import { createLlmDevMiddleware, type HandleLlmFn } from "./viteLlmMiddleware";

function localLlmProxyPlugin(repoRoot: string): Plugin {
  return {
    name: "safemonth-local-llm-proxy",
    configureServer(server) {
      // Load root .env into Node process.env only (never exposed to browser bundle).
      const loaded = loadEnv("development", repoRoot, "");
      for (const [key, value] of Object.entries(loaded)) {
        if (process.env[key] === undefined) {
          process.env[key] = value;
        }
      }
      const llmMiddleware = createLlmDevMiddleware({
        loadHandleLlm: async () => {
          const mod = (await server.ssrLoadModule("@safemonth/api")) as {
            handleLlm: HandleLlmFn;
          };
          return mod.handleLlm;
        },
      });
      server.middlewares.use("/api/llm", (req, res, next) => {
        void llmMiddleware(req, res, next);
      });
    },
  };
}

export default defineConfig(() => {
  const repoRoot = path.resolve(import.meta.dirname, "../..");
  return {
    envDir: repoRoot,
    plugins: [react(), tailwindcss(), localLlmProxyPlugin(repoRoot)],
  };
});
