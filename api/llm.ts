import type { IncomingMessage, ServerResponse } from "node:http";
import { handleLlm, type LlmHandlerDeps } from "../apps/api/src/llm";

export type NodeRequest = {
  method?: string | undefined;
  headers: IncomingMessage["headers"];
  body?: unknown;
} & AsyncIterable<unknown>;

export type NodeResponse = {
  statusCode: number;
  setHeader: (name: string, value: string) => unknown;
  end: (chunk?: string) => unknown;
  status?: (code: number) => { json: (body: unknown) => void };
};

function normalizeHeaders(
  headers: IncomingMessage["headers"],
): Record<string, string | undefined> {
  const normalized: Record<string, string | undefined> = {};
  for (const [key, value] of Object.entries(headers)) {
    normalized[key] = Array.isArray(value) ? value[0] : value;
  }
  return normalized;
}

async function readBodyIfMissing(req: NodeRequest): Promise<{
  ok: true;
  body: unknown;
} | { ok: false }> {
  if (req.body !== undefined) {
    return { ok: true, body: req.body };
  }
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

/** Thin Node/Vercel wrapper delegating to framework-agnostic `handleLlm`. */
export async function invokeLlmNodeHandler(
  req: NodeRequest,
  res: NodeResponse,
  deps?: LlmHandlerDeps,
): Promise<void> {
  const parsed = await readBodyIfMissing(req);
  if (!parsed.ok) {
    if (res.status) {
      res.status(400).json({ error: "invalid_json" });
      return;
    }
    res.statusCode = 400;
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ error: "invalid_json" }));
    return;
  }

  const result = await handleLlm(
    {
      method: req.method ?? "GET",
      headers: normalizeHeaders(req.headers),
      body: parsed.body,
    },
    deps,
  );

  if (res.status) {
    res.status(result.status).json(result.body);
    return;
  }
  res.statusCode = result.status;
  res.setHeader("Content-Type", "application/json");
  res.end(JSON.stringify(result.body));
}

export default async function handler(
  req: NodeRequest,
  res: NodeResponse,
): Promise<void> {
  await invokeLlmNodeHandler(req, res);
}
