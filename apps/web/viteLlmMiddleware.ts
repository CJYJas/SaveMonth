import type { IncomingMessage, ServerResponse } from "node:http";
import type {
  LlmHandlerDeps,
  LlmProxyRequest,
  LlmProxyResponse,
} from "@safemonth/api";

type ConnectNext = (err?: unknown) => void;
type ConnectResponse = Pick<ServerResponse, "statusCode" | "setHeader" | "end">;

export type HandleLlmFn = (
  req: LlmProxyRequest,
  deps?: LlmHandlerDeps,
) => Promise<LlmProxyResponse>;

function normalizeHeaders(
  headers: IncomingMessage["headers"],
): Record<string, string | undefined> {
  const out: Record<string, string | undefined> = {};
  for (const [key, value] of Object.entries(headers)) {
    out[key] = Array.isArray(value) ? value[0] : value;
  }
  return out;
}

async function readJsonBody(
  req: AsyncIterable<unknown>,
): Promise<{ ok: true; body: unknown } | { ok: false }> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(
      typeof chunk === "string"
        ? Buffer.from(chunk)
        : Buffer.isBuffer(chunk)
          ? chunk
          : Buffer.from(String(chunk)),
    );
  }
  const raw = Buffer.concat(chunks).toString("utf8").trim();
  if (!raw) {
    return { ok: true, body: undefined };
  }
  try {
    return { ok: true, body: JSON.parse(raw) as unknown };
  } catch {
    return { ok: false };
  }
}

/**
 * Vite dev middleware for POST /api/llm.
 * Calls `handleLlm` (real Clerk JWT + Upstash quota; no auth bypass).
 */
export function createLlmDevMiddleware(options: {
  loadHandleLlm: () => Promise<HandleLlmFn>;
  deps?: LlmHandlerDeps;
  getDeps?: () => Promise<LlmHandlerDeps | undefined>;
  isDevBypassActive?: () => boolean;
}) {
  return async (
    req: {
      url?: string | undefined;
      method?: string | undefined;
      headers: IncomingMessage["headers"];
    } & AsyncIterable<unknown>,
    res: ConnectResponse,
    next: ConnectNext,
  ): Promise<void> => {
    if (req.url && req.url !== "/" && !req.url.startsWith("/?")) {
      next();
      return;
    }

    if ((req.method ?? "GET").toUpperCase() === "GET" && req.url?.includes("health=1")) {
      res.statusCode = 200;
      res.setHeader("Content-Type", "application/json");
      res.end(
        JSON.stringify({
          ok: true,
          mode: "vite-dev",
          devBypassAuth: Boolean(options.isDevBypassActive?.()),
          upstreamConfigured: Boolean(process.env.ILMU_API_KEY?.trim()),
        }),
      );
      return;
    }

    const parsed = await readJsonBody(req);
    if (!parsed.ok) {
      res.statusCode = 400;
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify({ error: "invalid_json" }));
      return;
    }

    const handleLlm = await options.loadHandleLlm();
    const resolvedDeps = options.getDeps
      ? await options.getDeps()
      : options.deps;
    const result = await handleLlm(
      {
        method: req.method ?? "GET",
        headers: normalizeHeaders(req.headers),
        body: parsed.body,
      },
      resolvedDeps,
    );

    res.statusCode = result.status;
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify(result.body));
  };
}
