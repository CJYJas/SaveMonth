import type { VercelRequest, VercelResponse } from "@vercel/node";
import type { CascadeTier } from "@safemonth/ai";
import { createQuotaChecker, type QuotaChecker } from "./middleware/quota";
import {
  createClerkVerifier,
  extractBearerToken,
  type TokenVerifier,
} from "./middleware/verifyToken";
import { createLlmUpstream } from "./upstream";

const ALLOWED_ROLES = new Set([
  "reader",
  "agent",
  "constraints",
  "fees",
  "drafter",
  "transcribe",
]);

export interface LlmProxyRequest {
  method: string;
  headers: Readonly<Record<string, string | undefined>>;
  body: unknown;
}

export interface LlmProxyResponse {
  status: number;
  body: unknown;
}

export interface LlmLogEntry {
  userId: string;
  timestamp: string;
  role: string;
  status: number;
  provider?: string;
  model?: string;
  escalated?: boolean;
  fellBack?: boolean;
}

export type UpstreamHandler = (input: {
  userId: string;
  body: unknown;
}) => Promise<LlmProxyResponse>;

export interface LlmHandlerDeps {
  verifyToken?: TokenVerifier;
  quota?: QuotaChecker;
  upstream?: UpstreamHandler;
  log?: (entry: LlmLogEntry) => void;
  now?: () => Date;
}

const defaultUpstream: UpstreamHandler = (input) =>
  createLlmUpstream()(input);

function defaultLog(entry: LlmLogEntry): void {
  // Logs metadata only (userId, timestamp, role, status, optional provenance metadata). Never bodies.
  console.info(JSON.stringify(entry));
}

function extractRoleMetadata(body: unknown): string {
  if (typeof body !== "object" || body === null) return "unknown";
  const role = (body as Record<string, unknown>).role;
  return typeof role === "string" && ALLOWED_ROLES.has(role) ? role : "unknown";
}

function extractRequestedTier(body: unknown): CascadeTier {
  if (typeof body !== "object" || body === null) return "primary";
  const tier = (body as Record<string, unknown>).cascadeTier;
  return tier === "escalation" || tier === "fallback" ? tier : "primary";
}

function extractProvenanceMetadata(body: unknown): {
  provider?: string;
  model?: string;
  escalated?: boolean;
  fellBack?: boolean;
} | null {
  if (typeof body !== "object" || body === null) return null;
  const prov = (body as Record<string, unknown>).provenance;
  if (typeof prov !== "object" || prov === null) return null;
  const rec = prov as Record<string, unknown>;
  const out: {
    provider?: string;
    model?: string;
    escalated?: boolean;
    fellBack?: boolean;
  } = {};
  if (typeof rec.provider === "string") out.provider = rec.provider;
  if (typeof rec.model === "string") out.model = rec.model;
  if (typeof rec.escalated === "boolean") out.escalated = rec.escalated;
  if (typeof rec.fellBack === "boolean") out.fellBack = rec.fellBack;
  return out;
}

/**
 * Framework-agnostic proxy handler.
 * Order: verify token -> quota check -> upstream -> increment on 2xx success only.
 * Any userId/user_id inside req.body is ignored; only verified token userId is used.
 */
export async function handleLlm(
  req: LlmProxyRequest,
  deps: LlmHandlerDeps = {},
): Promise<LlmProxyResponse> {
  const now = deps.now ?? (() => new Date());
  const log = deps.log ?? defaultLog;
  const role = extractRoleMetadata(req.body);

  if (req.method.toUpperCase() !== "POST") {
    const res: LlmProxyResponse = {
      status: 405,
      body: { error: "method_not_allowed" },
    };
    log({
      userId: "anonymous",
      timestamp: now().toISOString(),
      role,
      status: res.status,
    });
    return res;
  }

  const token = extractBearerToken(req.headers);
  const verifier = deps.verifyToken ?? createClerkVerifier();
  const authResult = token
    ? await verifier(token)
    : ({ ok: false, status: 401, error: "unauthorized" } as const);

  if (!authResult.ok) {
    const res: LlmProxyResponse = {
      status: 401,
      body: { error: authResult.error },
    };
    log({
      userId: "anonymous",
      timestamp: now().toISOString(),
      role,
      status: res.status,
    });
    return res;
  }

  const verifiedUserId = authResult.userId;
  const requestedTier = extractRequestedTier(req.body);
  const quota = deps.quota ?? createQuotaChecker(undefined, { now });
  const quotaResult = await quota.check(verifiedUserId, requestedTier);

  if (!quotaResult.ok) {
    const res: LlmProxyResponse = {
      status: quotaResult.status,
      body: { error: quotaResult.error },
    };
    log({
      userId: verifiedUserId,
      timestamp: now().toISOString(),
      role,
      status: res.status,
    });
    return res;
  }

  const upstream = deps.upstream ?? defaultUpstream;
  const upstreamRes = await upstream({
    userId: verifiedUserId,
    body: req.body,
  });

  const provMeta = extractProvenanceMetadata(upstreamRes.body);
  if (upstreamRes.status >= 200 && upstreamRes.status < 300) {
    const usedEscalation =
      requestedTier === "escalation" || provMeta?.escalated === true;
    await quota.increment(
      verifiedUserId,
      usedEscalation ? "escalation" : "primary",
    );
  }

  log({
    userId: verifiedUserId,
    timestamp: now().toISOString(),
    role,
    status: upstreamRes.status,
    ...(provMeta ?? {}),
  });

  return upstreamRes;
}

/** Thin Vercel Functions (Node runtime) wrapper for POST /api/llm. */
export default async function handler(
  req: VercelRequest,
  res: VercelResponse,
): Promise<void> {
  const normalizedHeaders: Record<string, string | undefined> = {};
  for (const [k, v] of Object.entries(req.headers)) {
    normalizedHeaders[k] = Array.isArray(v) ? v[0] : v;
  }

  const result = await handleLlm({
    method: req.method ?? "GET",
    headers: normalizedHeaders,
    body: req.body,
  });

  res.status(result.status).json(result.body);
}
